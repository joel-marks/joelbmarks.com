/**
 * Browser checks for the theming module. Run `npm run build` first.
 *
 * Serves dist/ and drives Chromium. Code colours are checked on the styleguide,
 * which only the dev server has. verify-tint.mjs checks the tint, and
 * verify-config.mjs the settings a site can be built with.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from '@tailwindcss/node';
import { dev } from 'astro';
import { presetIds, presetModes } from '../src/theming/presets.ts';
import { browser, cssRgb, finish, near, open, paintedColours, report, root, serve, tokens, toRgb } from './browser.mjs';

const { origin, close } = await serve(join(root, 'dist'));
const background = (page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
const reload = (id, mode, query = '?slow') =>
  paintedColours(`${origin}/${query}`, { 'theme-preset': id, 'theme-mode': mode });

// 1. No flash on reload, in every preset and mode.
const combinations = presetIds.flatMap((id) => presetModes(id).map((mode) => [id, mode]));
for (let i = 0; i < combinations.length; i += 3) {
  await Promise.all(
    combinations.slice(i, i + 3).map(async ([id, mode]) => {
      const expected = toRgb(tokens(id, mode).bg);
      const painted = await reload(id, mode);
      const wrong = painted.filter((pixel) => !near(pixel, expected));
      report(painted.length > 0 && !wrong.length, `no flash, ${id} ${mode}`,
        `${painted.length} frames painted, ${wrong.length} in the wrong colour`);
    }),
  );
}
{
  const expected = toRgb(tokens('monokai', 'dark').bg);
  const wrong = (await reload('monokai', 'dark', '?slow&late')).filter((p) => !near(p, expected));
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
    report((await state()).theme === 'default', 'arrow keys change preset', JSON.stringify(await state()));

    await modes.getByLabel('Light').check();
    await theme.getByLabel('Monokai', { exact: true }).check();
    const inMonokai = {
      disabled: await modes.getByLabel('Light').isDisabled(),
      shown: await modes.getByLabel('Dark').isChecked(),
      note: await panel.locator('[data-mode-note]').textContent(),
      background: await background(page),
      colour: await page.locator('meta[name="theme-color"]').first().getAttribute('content'),
    };
    const canvas = tokens('monokai', 'dark').bg;
    report(inMonokai.disabled && inMonokai.shown && inMonokai.note === 'Monokai is dark only.' &&
      inMonokai.background === cssRgb(canvas) && inMonokai.colour === canvas, 'Monokai is dark only', JSON.stringify(inMonokai));

    for (const [id, label] of [['monokai-dimmed', 'Monokai Dimmed'], ['github-dimmed', 'GitHub Dimmed']]) {
      await theme.getByLabel(label).check();
      const dimmed = {
        disabled: await modes.getByLabel('Light').isDisabled(),
        shown: await modes.getByLabel('Dark').isChecked(),
        note: await panel.locator('[data-mode-note]').textContent(),
        background: await background(page),
      };
      report(dimmed.disabled && dimmed.shown && dimmed.note === `${label} is dark only.` &&
        dimmed.background === cssRgb(tokens(id, 'dark').bg), `${label} is dark only`, JSON.stringify(dimmed));
    }

    await theme.getByLabel('GitHub', { exact: true }).check();
    report((await modes.getByLabel('Light').isChecked()) && (await modes.getByLabel('Light').isEnabled()),
      'saved mode returns after a dark-only preset');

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
    for (const [id, label] of [['monokai', 'Monokai'], ['monokai-dimmed', 'Monokai Dimmed'], ['github-dimmed', 'GitHub Dimmed']]) {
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
    // Two presets may share a colour for one token, but not many.
    report(new Set(Object.values(seen)).size >= combinations.length - 2,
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

// 10. No preset offers a light mode it does not have, and GitHub Light is white.
{
  const { context, page } = await open({ colorScheme: 'light' });
  await page.goto(origin);
  const shown = {};
  for (const id of presetIds) {
    const modes = await page.evaluate((preset) => {
      window.siteTheme.set('preset', preset);
      return ['light', 'dark'].filter((mode) => {
        window.siteTheme.set('mode', mode);
        return getComputedStyle(document.documentElement).colorScheme === mode;
      });
    }, id);
    shown[id] = modes.join('+');
  }
  report(presetIds.every((id) => shown[id] === presetModes(id).join('+')), 'each preset shows only the modes it has', JSON.stringify(shown));
  await page.evaluate(() => { window.siteTheme.set('preset', 'github'); window.siteTheme.set('mode', 'light'); });
  const canvas = await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor].join(' / '));
  report(canvas === 'rgb(255, 255, 255) / rgba(0, 0, 0, 0)', 'GitHub Light page is white', canvas);
  await context.close();
}

await browser.close();
close();
finish('theming');
