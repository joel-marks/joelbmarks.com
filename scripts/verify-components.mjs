/**
 * Browser checks for layouts and components, on the dev-only styleguide.
 *
 * `--screens <folder>` also saves the styleguide in every preset and mode.
 */
import { existsSync, globSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { dev } from 'astro';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { presetIds, presetModes } from '../src/theming/presets.ts';
import { withoutAccepted } from './axe.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const flag = process.argv.indexOf('--screens');
const screens = flag > 0 && process.argv[flag + 1];

let failed = 0;
const report = (ok, name, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
};

const server = await dev({ root, logLevel: 'error', devToolbar: { enabled: false } });
const origin = `http://localhost:${server.address.port}`;
const browser = await chromium.launch();

/** Blocks the form service unless a check is about it. */
async function open(path, { stored = {}, live = false, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  await context.addInitScript((values) => Object.assign(localStorage, values), stored);
  const page = await context.newPage();
  if (!live) await page.route(/opensendform|cloudflare/, (route) => route.abort());
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  page.response = await page.goto(origin + path, { waitUntil: 'networkidle' });
  return page;
}
/** Four at a time, so timing-sensitive checks still get a fair share of the CPU. */
async function inBatches(items, run) {
  for (let i = 0; i < items.length; i += 4) await Promise.all(items.slice(i, i + 4).map(run));
}
const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el.getAttribute('aria-label') ?? el.textContent.trim();
  });
const tabTo = async (page, name, limit = 40) => {
  for (let i = 0; i < limit; i++) {
    if ((await focused(page)) === name) return true;
    await page.keyboard.press('Tab');
  }
  return false;
};

// 1. The styleguide exists in dev and not in a build.
{
  const page = await open('/styleguide/');
  const paper = await open('/styleguide/paper/');
  report(page.response.status() === 200 && paper.response.status() === 200, '/styleguide/ works in dev');
  report(!page.errors.length && !paper.errors.length, 'no script errors', page.errors.join('; '));
  const built = existsSync(join(root, 'dist'));
  const hits = globSync('dist/**/*.{html,css,js,xml}', { cwd: root }).filter((file) =>
    /styleguide|swatches/i.test(file + readFileSync(join(root, file), 'utf8')),
  );
  report(built && !hits.length, '/styleguide/ is absent from dist/', built ? hits.join() : 'run npm run build first');
  await page.context().close();
  await paper.context().close();
}

// 2. Every preset and mode: axe, and optional screenshots.
const combinations = presetIds.flatMap((id) => presetModes(id).map((mode) => [id, mode]));
await inBatches(combinations, async ([id, mode]) => {
    const page = await open('/styleguide/', { stored: { 'theme-preset': id, 'theme-mode': mode } });
    // Code colours must pass in Paper and Default. Other presets use code themes as published,
    // so theirs are counted, not enforced.
    const builder = new AxeBuilder({ page });
    const enforced = ['paper', 'default'].includes(id);
    if (!enforced) builder.exclude('.astro-code span');
    const violations = withoutAccepted((await builder.analyze()).violations);
    const code = await new AxeBuilder({ page }).include('.astro-code').withRules(['color-contrast']).analyze();
    const low = code.violations.flatMap((v) => v.nodes).length;
    if (low && !enforced) console.log(`info  axe, ${id} ${mode}: ${low} syntax tokens under 4.5:1 (not enforced)`);
    report(!violations.length, `axe, ${id} ${mode}`,
      violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].html.slice(0, 120)} ${v.nodes[0].any[0]?.message ?? ''}`).join(' | '));
    if (screens) {
      mkdirSync(screens, { recursive: true });
      const image = await page.screenshot({ fullPage: true });
      await sharp(image).webp({ quality: 82 }).toFile(join(screens, `styleguide-${id}-${mode}.webp`));
    }
    await page.context().close();
});

// 3. No sideways scrolling.
{
  const cases = [320, 390, 768, 1440, 1600].flatMap((width) =>
    ['/styleguide/', '/styleguide/paper/', '/'].map((path) => [width, path]));
  let wide = 0;
  await inBatches(cases, async ([width, path]) => {
    const page = await open(path, { viewport: { width, height: 900 } });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) {
      wide++;
      console.log(`info  ${path} at ${width}px scrolls sideways by ${over}px`);
    }
    await page.context().close();
  });
  report(!wide, 'no sideways scrolling', `${cases.length} page and width pairs`);
}

// The rest are independent, so they run together.
const jobs = [
// 4. Keyboard, desktop.
async () => {
  const page = await open('/styleguide/');
  await page.keyboard.press('Tab');
  const skip = page.locator('.skip-link');
  const first = await focused(page);
  await page.waitForTimeout(50);
  const shown = (await skip.boundingBox()).y >= 0;
  await page.keyboard.press('Enter');
  const inMain = await page.evaluate(() => document.activeElement.id === 'main');
  report(first === 'Skip to content' && shown && inMain, 'skip link is first, shows, and moves to main');

  await page.reload({ waitUntil: 'networkidle' });
  const order = [];
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    order.push(await focused(page));
  }
  const expected = ['Skip to content', 'Joel B. Marks', 'About', 'Papers', 'AI Use Demos', 'Contact', 'LinkedIn', 'GitHub', 'Display settings', 'Colour mode: system. Switch to light.'];
  report(order.join() === expected.join(), 'header tab order', order.join(' > '));

  const settings = page.getByRole('dialog', { name: 'Display settings' });
  await page.getByRole('button', { name: 'Display settings' }).focus();
  await page.keyboard.press('Enter');
  const opened = await settings.isVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowDown');
  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.keyboard.press('Escape');
  report(opened && theme === 'default' && !(await settings.isVisible()) && (await focused(page)) === 'Display settings',
    'display settings by keyboard');
  await page.context().close();
},

// 5. Keyboard, mobile menu.
async () => {
  const page = await open('/styleguide/', { viewport: { width: 390, height: 844 } });
  const menu = page.locator('#mobile-menu');
  const reached = await tabTo(page, 'Menu');
  await page.keyboard.press('Enter');
  const opened = await menu.isVisible();
  await page.keyboard.press('Tab');
  const inside = await focused(page);
  await page.keyboard.press('Escape');
  const closed = !(await menu.isVisible());
  report(reached && opened && inside === 'About' && closed && (await focused(page)) === 'Menu',
    'mobile menu opens, Escape closes, focus returns', `first link: ${inside}`);
  await page.context().close();
},

// 6. Contents drawer and scroll-spy.
...[390, 1440].map((width) => async () => {
  const page = await open('/styleguide/paper/', { viewport: { width, height: 844 } });
  const drawer = page.locator('#paper-contents');
  const reached = await tabTo(page, 'Contents');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  const opened = await drawer.isVisible();
  const inside = await focused(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  report(reached && opened && inside === 'Close' && !(await drawer.isVisible()) && (await focused(page)) === 'Contents',
    `contents drawer at ${width}px: Escape closes, focus returns`);

  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  const byButton = !(await drawer.isVisible());
  await page.getByRole('button', { name: 'Contents' }).click();
  await page.waitForTimeout(350);
  await page.mouse.click(10, 400);
  await page.waitForTimeout(350);
  report(byButton && !(await drawer.isVisible()), `contents drawer at ${width}px: close button and backdrop close it`);

  await page.getByRole('button', { name: 'Contents' }).click();
  await drawer.getByRole('link', { name: 'Table' }).click();
  await page.waitForTimeout(1200);
  const current = await page.locator('#paper-contents [aria-current]').textContent();
  const top = await page.locator('#table').evaluate((el) => el.getBoundingClientRect().top / innerHeight);
  report(!(await drawer.isVisible()) && current === 'Table' && Math.abs(top - 0.2) < 0.02,
    `contents link at ${width}px closes the drawer, scrolls and is marked`, `${current} at ${(top * 100).toFixed()}%`);
  await page.context().close();
}),

// 7. The contents rail.
async () => {
  const page = await open('/styleguide/paper/', { viewport: { width: 1536, height: 900 } });
  const rail = await page.locator('#paper-contents').boundingBox();
  const sheet = await page.locator('.sheet').boundingBox();
  const toggle = await page.getByRole('button', { name: 'Contents' }).isVisible();
  report(!toggle && rail.x >= sheet.x + sheet.width && rail.x + rail.width <= 1536, 'contents rail from 1536px');
  await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
  await page.waitForTimeout(100);
  const inner = await page.locator('#paper-contents .inner').boundingBox();
  report(inner.y > 60 && inner.y < 120, 'contents rail stays in view', `${inner.y}px from the top`);
  await page.context().close();
},

// 8. Back to top.
async () => {
  const page = await open('/styleguide/', { reducedMotion: 'reduce' });
  const button = page.getByRole('button', { name: 'Back to top' });
  const hiddenFirst = !(await button.isVisible());
  await page.evaluate(() => window.scrollTo(0, 2500));
  await button.waitFor({ state: 'visible' });
  await button.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  const y = await page.evaluate(() => window.scrollY);
  report(hiddenFirst && y === 0 && (await focused(page)) === 'Joel B. Marks' && !(await button.isVisible()),
    'back to top by keyboard, instant under reduced motion', `scrollY ${y} after 50ms`);
  const moving = await page.evaluate(() =>
    [...document.querySelectorAll('*')].filter((el) => getComputedStyle(el).transitionDuration.split(', ').some((d) => d !== '0s')).length);
  report(moving === 0, 'reduced motion removes every transition', `${moving} elements`);
  await page.context().close();
},

// 9. Copy code.
async () => {
  const page = await open('/styleguide/', { permissions: ['clipboard-read', 'clipboard-write'] });
  const button = page.getByRole('button', { name: 'Copy code' }).first();
  await button.focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-copied]');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  report(text.startsWith('// Greets') && text.trimEnd().endsWith('}'), 'copy code by keyboard', `${text.length} characters`);
  await page.context().close();
},

// 10. Third parties: none on load, and only the form service once someone enters the form.
async () => {
  const hosts = async (path, enter) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const seen = new Set();
    page.on('request', (request) => {
      const { protocol, host } = new URL(request.url());
      if (protocol.startsWith('http') && host !== new URL(origin).host) seen.add(host);
    });
    await page.goto(origin + path, { waitUntil: 'load' });
    if (enter) await page.locator('#field-name').focus();
    await page.waitForTimeout(3000);
    await context.close();
    return [...seen];
  };
  const onLoad = (await Promise.all(['/', '/styleguide/', '/styleguide/paper/', '/privacy/'].map((path) => hosts(path)))).flat();
  const entered = await hosts('/', true);
  const allowed = ['app.opensendform.com', 'challenges.cloudflare.com'];
  report(!onLoad.length, 'no third-party requests on load', onLoad.join());
  report(entered.includes(allowed[0]) && entered.every((host) => allowed.includes(host)),
    'only the form service once a field has focus', entered.join(', '));
},

// 11. Names from the old site.
async () => {
  const old = /[Hh]ugo|[Pp]aper[Mm]od|shortcode|\bpartials?\b|post-entry|post-content|md-content|entry-(?:header|footer|link)|paper-inner|osf-contact|btn--|callout--|toc-open/;
  const hits = globSync('src/**/*', { cwd: root, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .flatMap((file) => readFileSync(file, 'utf8').split('\n').flatMap((line, i) => (old.test(line) ? [`${file.slice(root.length)}:${i + 1}`] : [])));
  report(!hits.length, 'no names from the old site in src/', hits.join(', '));
},

// 12. An image with two versions shows the one for the mode, and only that one.
async () => {
  const wrong = [];
  let count = 0;
  const check = async (page, name, expected) => {
    count++;
    const shown = await page.locator('[data-guide="image"] img').evaluateAll((images) =>
      images.filter((image) => image.checkVisibility()).map((image) => /-(light|dark)\b/.exec(image.currentSrc)?.[1]));
    if (shown.join() !== expected) wrong.push(`${name}: ${shown.join(' and ') || 'nothing'}`);
  };
  for (const colorScheme of ['light', 'dark']) {
    const page = await open('/styleguide/', { colorScheme });
    for (const id of presetIds) {
      for (const mode of ['light', 'dark', 'system']) {
        await page.evaluate(([preset, value]) => {
          window.siteTheme.set('preset', preset);
          window.siteTheme.set('mode', value);
        }, [id, mode]);
        const wanted = mode === 'system' ? colorScheme : mode;
        await check(page, `${id}, ${mode}, system ${colorScheme}`, presetModes(id).includes(wanted) ? wanted : presetModes(id)[0]);
      }
    }
    await page.emulateMedia({ media: 'print' });
    await check(page, `print, system ${colorScheme}`, 'light');
    await page.context().close();

    const plain = await open('/styleguide/', { colorScheme, javaScriptEnabled: false });
    await check(plain, `no JavaScript, system ${colorScheme}`, colorScheme);
    await plain.context().close();
  }
  report(!wrong.length, 'an image with two versions follows the mode', wrong.join('; ') || `${count} cases`);
},
];
await inBatches(jobs, (job) => job());

await browser.close();
await server.stop();
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll component checks passed.');
process.exit(failed ? 1 : 0);
