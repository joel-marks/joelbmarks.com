/** What the browser checks and render-assets.mjs share: the built site, a browser, and a flash detector. */
import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { MOVED_TOKENS } from '../src/theming/tint.ts';
import { readTokens } from '../src/theming/tokens.ts';

export const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.pdf': 'application/pdf', '.woff2': 'font/woff2' };

let failed = 0;
export const report = (ok, name, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
};
export const finish = (what) => {
  console.log(failed ? `\n${failed} check(s) failed.` : `\nAll ${what} checks passed.`);
  process.exit(failed ? 1 : 0);
};

export const tokens = (id, mode) =>
  readTokens(readFileSync(join(root, `src/theming/presets/${id}.css`), 'utf8'), mode);
export const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const cssRgb = (hex) => `rgb(${toRgb(hex).join(', ')})`;
export const near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) <= 3);

/**
 * Serves a built site. `?slow` holds back the end of the page, as a slow
 * connection would, so the browser paints before it arrives. `?late` also moves
 * the head scripts there: the control for the flash test. `?swatch` puts a patch
 * of the accent in the corner that the flash test looks at.
 */
export async function serve(folder) {
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
    try {
      let body = readFileSync(join(folder, path));
      if (url.searchParams.has('late')) {
        const script = /<script data-config=[\s\S]*?<\/script>/g;
        const html = body.toString();
        body = html.replace(script, '').replace('</body>', () => `${html.match(script).join('')}</body>`);
      }
      if (url.searchParams.has('swatch')) {
        const swatch = '<i style="position: fixed; inset: 0 auto auto 0; z-index: 99; width: 1rem; height: 1rem; background: var(--accent)"></i>';
        body = body.toString().replace(/<body[^>]*>/, (tag) => tag + swatch);
      }
      response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
      if (url.searchParams.has('slow')) {
        const html = body.toString();
        const end = html.indexOf('</main>');
        response.write(html.slice(0, end));
        // Longer than the fonts and stylesheet take, or a late script would still beat first paint.
        setTimeout(() => response.end(html.slice(end)), 4000);
      } else {
        response.end(body);
      }
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

// On Linux, hinting rounds the width of each letter, which spaces text unevenly in PDFs.
export const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });

export const open = async (options = {}, stored = {}) => {
  const context = await browser.newContext({ viewport: { width: 900, height: 700 }, ...options });
  await context.addInitScript((values) => {
    for (const [key, value] of Object.entries(values)) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
  }, stored);
  return { context, page: await context.newPage() };
};

/** Reloads on a slow connection and CPU, and returns every colour painted in the top left corner. */
export async function paintedColours(url, stored) {
  // The system setting is the opposite of the stored mode, so a flash would show.
  const { context, page } = await open({ colorScheme: stored['theme-mode'] === 'light' ? 'dark' : 'light' }, stored);
  await page.goto(url, { waitUntil: 'networkidle' });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 60_000, uploadThroughput: 60_000,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
    frames.push(Buffer.from(data, 'base64'));
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(200);
  await cdp.send('Page.stopScreencast');
  await context.close();
  const pixels = await Promise.all(
    frames.map((frame) =>
      sharp(frame).extract({ left: 4, top: 4, width: 1, height: 1 }).removeAlpha().raw().toBuffer(),
    ),
  );
  return pixels.map((pixel) => [...pixel]);
}

/** Every token a tint may change: the ones it sets, and the two that point at a control border. */
export const mayMove = [...MOVED_TOKENS, 'button-border', 'panel-border'];

const block = /export const themeSettings = defineThemeSettings\(\{[\s\S]*?\n\}\);\n/;

/** The settings block of src/data/site.ts, with some settings locked and some defaults changed. */
export function settings({ locked = [], ...defaults } = {}) {
  let text = block.exec(readFileSync(join(root, 'src/data/site.ts'), 'utf8'))[0];
  for (const [name, value] of Object.entries(defaults)) {
    text = text.replace(new RegExp(`(\\b${name}: \\{ default: )('[^']*'|-?\\d+)`), (_, start) => start + (typeof value === 'string' ? `'${value}'` : value));
  }
  for (const name of ['preset', 'mode', 'tint']) {
    text = text.replace(new RegExp(`(\\b${name}: .*policy: )'\\w+'`), `$1'${locked.includes(name) ? 'locked' : 'adjustable'}'`);
  }
  return text;
}

/**
 * Pastes a settings block into a temporary copy of the site, builds it, hands
 * the built folder to `use`, then deletes the copy. The copy has its own cache.
 */
export async function withSettings(text, use) {
  const copy = mkdtempSync(join(tmpdir(), 'site-'));
  try {
    for (const name of ['src', 'public', 'astro.config.mjs', 'package.json', 'tsconfig.json']) {
      cpSync(join(root, name), join(copy, name), { recursive: true });
    }
    mkdirSync(join(copy, 'node_modules/.astro'), { recursive: true });
    for (const name of readdirSync(join(root, 'node_modules')).filter((entry) => !entry.startsWith('.'))) {
      symlinkSync(join(root, 'node_modules', name), join(copy, 'node_modules', name));
    }
    const fonts = join(root, 'node_modules/.astro/fonts');
    if (existsSync(fonts)) cpSync(fonts, join(copy, 'node_modules/.astro/fonts'), { recursive: true });

    const file = join(copy, 'src/data/site.ts');
    const source = readFileSync(file, 'utf8');
    if (!block.test(source)) throw new Error('No settings block in src/data/site.ts');
    writeFileSync(file, source.replace(block, () => text));
    await promisify(execFile)(process.execPath, [join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], { cwd: copy });
    return await use(join(copy, 'dist'));
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** Every built file that contains one of these terms. */
export const filesWith = (folder, terms) =>
  readdirSync(folder, { recursive: true })
    .filter((file) => /\.(html|js|css)$/.test(file))
    .flatMap((file) => {
      const text = readFileSync(join(folder, file), 'utf8');
      return terms.filter((term) => text.includes(term)).map((term) => `${file}: ${term}`);
    });

/** Every semantic and component token, as computed on an element that uses it. */
export const tokenNames = [
  ...Object.keys(tokens('paper', 'light')),
  // From theming/index.css.
  ...['title', 'header-rule', 'nav-fg', 'nav-marker', 'toc-marker', 'quote-rule', 'card-border-hover', 'control-icon'],
  ...['button-bg', 'button-fg', 'button-border', 'button-border-hover', 'panel-bg', 'panel-fg', 'panel-border'],
];
export const computedTokens = (page) =>
  page.evaluate((list) => {
    const probe = document.body.appendChild(document.createElement('i'));
    const values = list.map((name) => {
      probe.style.backgroundColor = `var(--${name})`;
      return [name, getComputedStyle(probe).backgroundColor];
    });
    probe.remove();
    return Object.fromEntries(values);
  }, tokenNames);
export const differences = (a, b) => tokenNames.filter((name) => a[name] !== b[name]);

/** Text only found in the tint's own code. */
export const tintTerms = ['tint-slider', 'theme-tint', 'data-tint', '--tint', 'dataset.tint', 'oklch(from'];
