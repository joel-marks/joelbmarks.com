/**
 * Browser checks for the theming module. Run `npm run build` first.
 *
 * Serves dist/, drives Chromium, and builds a second, fully locked copy of the
 * site in a temporary folder to prove it ships no theming code. Code colours are
 * checked on the styleguide, which only the dev server has.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { compile } from '@tailwindcss/node';
import { dev } from 'astro';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { presetIds, presetModes } from '../src/theming/presets.ts';
import { readTokens } from '../src/theming/tokens.ts';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

let failed = 0;
const report = (ok, name, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
};

const tokens = (id, mode) =>
  readTokens(readFileSync(join(root, `src/theming/presets/${id}.css`), 'utf8'), mode);
const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const cssRgb = (hex) => `rgb(${toRgb(hex).join(', ')})`;

/**
 * `?slow` holds back the end of the page, as a slow connection would, so the
 * browser paints before it arrives. `?late` also moves the head script there:
 * the control for the flash test.
 */
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const path = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
  try {
    let body = readFileSync(join(dist, path));
    if (url.searchParams.has('late')) {
      const script = /<script data-config=[\s\S]*?<\/script>/;
      const html = body.toString();
      body = html.replace(script, '').replace('</body>', () => `${html.match(script)[0]}</body>`);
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
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

const open = async (options = {}, stored = {}) => {
  const context = await browser.newContext({ viewport: { width: 900, height: 700 }, ...options });
  await context.addInitScript((values) => {
    for (const [key, value] of Object.entries(values)) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
  }, stored);
  return { context, page: await context.newPage() };
};
const background = (page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

/** Reloads on a slow connection and CPU, and returns every page colour that was painted. */
async function paintedColours(id, mode, query = '?slow') {
  // The system setting is the opposite of the stored mode, so a flash would show.
  const { context, page } = await open(
    { colorScheme: mode === 'light' ? 'dark' : 'light' },
    { 'theme-preset': id, 'theme-mode': mode },
  );
  await page.goto(`${origin}/${query}`, { waitUntil: 'networkidle' });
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
const near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) <= 3);

// 1. No flash on reload, in every preset and mode.
const combinations = presetIds.flatMap((id) => presetModes(id).map((mode) => [id, mode]));
for (let i = 0; i < combinations.length; i += 3) {
  await Promise.all(
    combinations.slice(i, i + 3).map(async ([id, mode]) => {
      const expected = toRgb(tokens(id, mode).bg);
      const painted = await paintedColours(id, mode);
      const wrong = painted.filter((pixel) => !near(pixel, expected));
      report(painted.length > 0 && !wrong.length, `no flash, ${id} ${mode}`,
        `${painted.length} frames painted, ${wrong.length} in the wrong colour`);
    }),
  );
}
{
  const expected = toRgb(tokens('monokai', 'dark').bg);
  const wrong = (await paintedColours('monokai', 'dark', '?slow&late')).filter((p) => !near(p, expected));
  report(wrong.length > 0, 'flash test control', `late script gives ${wrong.length} wrong frames, so a flash is detectable`);
}

await Promise.all([
  // 2. JavaScript off: system mode follows the operating system.
  ...['light', 'dark'].map(async (colorScheme) => {
    const { context, page } = await open({ javaScriptEnabled: false, colorScheme });
    await page.goto(origin);
    const actual = await background(page);
    const hidden = !(await page.locator('theme-settings').isVisible());
    report(actual === cssRgb(tokens('paper', colorScheme).bg) && hidden,
      `JavaScript off, system ${colorScheme}`, `background ${actual}, settings hidden: ${hidden}`);
    await context.close();
  }),

  // 3. Invalid stored values are ignored.
  (async () => {
    const { context, page } = await open({ colorScheme: 'light' }, { 'theme-preset': '"><x', 'theme-mode': 'sepia' });
    await page.goto(origin);
    const attributes = await page.evaluate(() => ({ ...document.documentElement.dataset }));
    report(attributes.theme === 'paper' && !('mode' in attributes), 'invalid stored values ignored', JSON.stringify(attributes));
    await context.close();
  })(),

  // 4. No third-party requests.
  (async () => {
    const { context, page } = await open();
    const hosts = new Set();
    let count = 0;
    page.on('request', (request) => { count++; hosts.add(new URL(request.url()).host); });
    await page.goto(origin, { waitUntil: 'networkidle' });
    report(hosts.size === 1, 'no third-party requests', `${count} requests, hosts: ${[...hosts]}`);
    const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family));
    report(new Set(fonts).size >= 3, 'self-hosted fonts load', `${new Set(fonts).size} families`);
    await context.close();
  })(),

  // 5. The settings panel, by keyboard.
  (async () => {
    const { context, page } = await open({ colorScheme: 'light' });
    await page.goto(origin);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const trigger = page.getByRole('button', { name: 'Display settings' });
    const panel = page.getByRole('dialog', { name: 'Display settings' });
    const modes = page.getByRole('group', { name: 'Mode' });
    const theme = page.getByRole('group', { name: 'Theme' });
    const state = () => page.evaluate(() => {
      const { theme, mode } = document.documentElement.dataset;
      return { theme, mode, ...localStorage };
    });

    await trigger.focus();
    await page.keyboard.press('Enter');
    report(await panel.isVisible(), 'panel opens with Enter');

    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowDown');
    report((await state()).theme === 'github', 'arrow keys change preset', JSON.stringify(await state()));

    await modes.getByLabel('Light').check();
    await theme.getByLabel('Monokai', { exact: true }).check();
    const inMonokai = {
      disabled: await modes.getByLabel('Light').isDisabled(),
      shown: await modes.getByLabel('Dark').isChecked(),
      note: await panel.getByRole('status').textContent(),
      background: await background(page),
      colour: await page.locator('meta[name="theme-color"]').first().getAttribute('content'),
    };
    const canvas = tokens('monokai', 'dark').bg;
    report(inMonokai.disabled && inMonokai.shown && inMonokai.note === 'Monokai is dark only.' &&
      inMonokai.background === cssRgb(canvas) && inMonokai.colour === canvas, 'Monokai is dark only', JSON.stringify(inMonokai));

    await theme.getByLabel('Monokai Dimmed').check();
    const dimmed = {
      disabled: await modes.getByLabel('Light').isDisabled(),
      note: await panel.getByRole('status').textContent(),
      background: await background(page),
    };
    report(dimmed.disabled && dimmed.note === 'Monokai Dimmed is dark only.' &&
      dimmed.background === cssRgb(tokens('monokai-dimmed', 'dark').bg), 'Monokai Dimmed is dark only', JSON.stringify(dimmed));

    await theme.getByLabel('GitHub', { exact: true }).check();
    report((await modes.getByLabel('Light').isChecked()) && (await modes.getByLabel('Light').isEnabled()),
      'saved mode returns after Monokai');

    await panel.getByRole('button', { name: 'Reset and clear' }).click();
    const cleared = await state();
    report(JSON.stringify(cleared) === '{"theme":"paper"}', 'reset clears storage', JSON.stringify(cleared));

    await page.keyboard.press('Escape');
    const closed = !(await panel.isVisible());
    report(closed && (await trigger.evaluate((el) => el === document.activeElement)), 'Escape closes and returns focus');
    report(!errors.length, 'no script errors', errors.join('; '));
    await context.close();
  })(),

  // 6. The mode button, and that it and the panel agree both ways.
  (async () => {
    const { context, page } = await open({ colorScheme: 'light' });
    await page.goto(origin);
    const button = page.getByRole('button', { name: /^Colour mode/ });
    const trigger = page.getByRole('button', { name: 'Display settings' });
    const radio = (name) => page.locator(`[name="theme-mode"][value="${name}"]`);
    const presetRadio = (name) => page.locator(`[name="theme-preset"][value="${name}"]`);
    const status = page.locator('mode-button [role="status"]');
    const look = () => page.evaluate(() => ({
      name: document.querySelector('mode-button button').getAttribute('aria-label'),
      icon: [...document.querySelectorAll('mode-button svg')].filter((el) => el.checkVisibility()).map((el) => el.classList[0]).join(),
      radio: document.querySelector('[name="theme-mode"]:checked').value,
      attribute: document.documentElement.dataset.mode ?? 'system',
      stored: localStorage.getItem('theme-mode'),
      disabled: document.querySelector('mode-button button').getAttribute('aria-disabled'),
    }));
    const is = (state, mode, next, stored = mode) =>
      state.name === `Colour mode: ${mode}. Switch to ${next}.` && state.icon === mode && state.radio === mode &&
      state.attribute === mode && state.stored === stored && state.disabled === 'false';

    const first = await look();
    await button.focus();
    const steps = [];
    for (const key of ['Enter', 'Space', 'Enter']) {
      await page.keyboard.press(key);
      steps.push({ ...(await look()), said: await status.textContent() });
    }
    report(is(first, 'system', 'light', null) && is(steps[0], 'light', 'dark') && is(steps[1], 'dark', 'system') && is(steps[2], 'system', 'light'),
      'mode button steps light, dark, system, and the panel follows', JSON.stringify([first, ...steps]));
    report(steps.map(({ said }) => said).join() === 'Colour mode: light,Colour mode: dark,Colour mode: system' &&
      (await status.getAttribute('role')) === 'status', 'mode button announces each change');

    await trigger.click();
    const followed = [];
    for (const [mode, next] of [['dark', 'system'], ['light', 'dark'], ['system', 'light'], ['dark', 'system']]) {
      await radio(mode).check();
      followed.push(is(await look(), mode, next));
    }
    report(followed.every(Boolean) && (await status.textContent()) === '', 'mode button follows the panel, without speaking over it');

    await page.keyboard.press('Escape');
    await page.reload();
    report(is(await look(), 'dark', 'system'), 'mode button and panel agree after a reload');

    await button.click(); // To system.
    await button.click(); // To light, which must come back after a dark-only preset.
    for (const [id, label] of [['monokai', 'Monokai'], ['monokai-dimmed', 'Monokai Dimmed']]) {
      await trigger.click();
      await presetRadio(id).check();
      await page.keyboard.press('Escape');
      const before = await look();
      await button.focus();
      await page.keyboard.press('Enter');
      const note = page.locator('mode-button [popover]');
      const reason = `${label} is dark only.`;
      const shown = (await note.isVisible()) && (await note.textContent()) === reason && (await status.textContent()) === reason;
      await page.keyboard.press('Escape');
      const after = await look();
      report(before.name === `Colour mode: dark. ${reason}` && before.icon === 'dark' && before.disabled === 'true' && before.radio === 'dark' &&
        shown && !(await note.isVisible()) && JSON.stringify(before) === JSON.stringify(after) && after.stored === 'light',
        `mode button under ${label}: dark, disabled, says why`, JSON.stringify(after));
    }
    await trigger.click();
    await presetRadio('paper').check();
    report(is(await look(), 'light', 'dark'), 'mode button returns to the saved mode');
    await page.locator('[data-reset]').click();
    report(is(await look(), 'system', 'light', null), 'reset returns the mode button to the default');
    await context.close();
  })(),

  // 7. Code colours follow the preset.
  (async () => {
    const devServer = await dev({ root, logLevel: 'error', devToolbar: { enabled: false } });
    const seen = {};
    for (const [id, mode] of combinations) {
      const { context, page } = await open({}, { 'theme-preset': id, 'theme-mode': mode });
      await page.route(/opensendform/, (route) => route.abort());
      await page.goto(`http://localhost:${devServer.address.port}/styleguide/`);
      seen[`${id} ${mode}`] = await page.locator('.astro-code span span').nth(1).evaluate((el) => getComputedStyle(el).color);
      await context.close();
    }
    await devServer.stop();
    // GitHub Dimmed light is GitHub Light, so 10 combinations give 9 themes.
    report(new Set(Object.values(seen)).size >= 8 && seen['github light'] === seen['github-dimmed light'],
      'code colours follow the preset', JSON.stringify(seen));
  })(),

  // 8. Reduced motion.
  (async () => {
    const { context, page } = await open({ reducedMotion: 'reduce' });
    await page.goto(origin);
    const duration = await page.locator('[data-reset]').evaluate((el) => getComputedStyle(el).transitionDuration);
    report(duration === '0s', 'reduced motion removes transitions', duration);
    await context.close();
  })(),
]);

// 9. Tailwind's default palette is gone, and semantic utilities work.
{
  const css = readFileSync(join(root, 'src/styles/global.css'), 'utf8');
  const compiler = await compile(css, { base: join(root, 'src/styles'), onDependency() {} });
  const resolves = (name) => compiler.build([name]).includes(`.${name}`);
  const gone = ['bg-red-500', 'text-white', 'bg-black', 'border-slate-200', 'text-blue-600'].filter(resolves);
  report(!gone.length && resolves('text-accent-text'), 'default palette removed', gone.length ? `still resolve: ${gone}` : 'semantic utilities resolve');
}

// 10. A fully locked build ships no theming script, panel or storage code. With
// only the mode locked, the settings stay and the mode button goes.
const buildLocked = (names) => {
  const out = mkdtempSync(join(tmpdir(), 'locked-'));
  execFileSync('npx', ['astro', 'build', '--outDir', out], { cwd: root, env: { ...process.env, THEME_LOCKED: names }, stdio: 'pipe' });
  const files = readdirSync(out, { recursive: true })
    .filter((file) => /\.(html|js|css)$/.test(file))
    .map((file) => [file, readFileSync(join(out, file), 'utf8')]);
  rmSync(out, { recursive: true });
  return (terms) =>
    files.flatMap(([file, text]) => terms.filter((term) => text.includes(term)).map((term) => `${file}: ${term}`));
};
{
  const hits = buildLocked('preset,mode')(['data-config', 'theme-settings', 'mode-button', 'localStorage', 'siteTheme', 'theme-panel']);
  report(!hits.length, 'locked build ships no theming code', hits.join(', '));
  const find = buildLocked('mode');
  const left = find(['<mode-button', '<fieldset data-setting="mode"']);
  report(!left.length && find(['<fieldset data-setting="preset"']).length > 0, 'mode locked: no mode button or mode group, presets stay', left.join(', '));
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll theming checks passed.');
process.exit(failed ? 1 : 0);
