/**
 * Browser checks for the tint slider. Run `npm run build` first.
 *
 * The heart of it: at 0, every colour equals that of a build without the slider,
 * and at every other angle only the listed tokens move, to the colours the
 * contrast gate predicted, with neutrals as light as they were. Presets with too short a range must offer no tint.
 */
import { join } from 'node:path';
import { dev } from 'astro';
import { inSrgb, screens, toOklch } from '../src/theming/colour.ts';
import { presetIds, presetModes, presets, presetTintChroma } from '../src/theming/presets.ts';
import { formatTint } from '../src/theming/tint-format.ts';
import { LIGHTNESS_TOLERANCE, MOVED_TOKENS, NEUTRAL_TOKENS, TINT_STEP, tintedPalette, usableRange } from '../src/theming/tint.ts';
import {
  browser, computedTokens, differences, filesWith, finish, mayMove, near, open, paintedColours, report, root, serve, settings,
  tintTerms, tokenNames, tokens, withSettings,
} from './browser.mjs';

const { origin, close } = await serve(join(root, 'dist'));
const combinations = presetIds.flatMap((id) => presetModes(id).map((mode) => [id, mode]));
const choose = (page, id, mode) =>
  page.evaluate(([preset, value]) => {
    window.siteTheme.set('preset', preset);
    window.siteTheme.set('mode', value);
  }, [id, mode]);
const angles = (id) => {
  const [from, to] = usableRange(presets[id].tint);
  return Array.from({ length: (to - from) / TINT_STEP + 1 }, (_, i) => from + i * TINT_STEP);
};
const hasTint = (id) => angles(id).length > 1;
/** Any angle the preset allows, or one it must ignore. */
const someAngle = (id) => angles(id).find(Boolean) ?? 120;
const predicted = (id, mode, angle) => tintedPalette(tokens(id, mode), angle, presetTintChroma(id));
const eightBit = (colour) => screens.srgb(colour).rgb.map((value) => Math.round(value * 255));

await Promise.all([
  // 1. Zero, against a build with the tint locked. And what that build ships.
  withSettings(settings({ locked: ['tint'] }), async (folder) => {
    const hits = filesWith(folder, tintTerms);
    const here = filesWith(join(root, 'dist'), tintTerms);
    const missing = tintTerms.filter((term) => !here.some((hit) => hit.endsWith(`: ${term}`)));
    report(!hits.length && !missing.length, 'tint locked: no slider and no tint code ships',
      [...hits, ...missing.map((term) => `"${term}" is not in the normal build either, so it proves nothing`)].join(', '));

    const without = await serve(folder);
    const [a, b] = [await open(), await open()];
    await a.page.goto(without.origin);
    await b.page.goto(origin);
    const wrong = [];
    for (const [id, mode] of combinations) {
      await choose(a.page, id, mode);
      await choose(b.page, id, mode);
      const [expected, actual] = [await computedTokens(a.page), await computedTokens(b.page)];
      wrong.push(...differences(expected, actual).map((name) => `${id} ${mode} ${name}`));
      // Away from 0 and back must leave nothing behind.
      const attributes = await b.page.evaluate((angle) => {
        window.siteTheme.tint.set(angle);
        const moved = 'tint' in document.documentElement.dataset;
        window.siteTheme.tint.set(0);
        const { dataset, style } = document.documentElement;
        return { moved, left: 'tint' in dataset || style.getPropertyValue('--tint') !== '' };
      }, someAngle(id));
      if (attributes.moved !== hasTint(id) || attributes.left) wrong.push(`${id} ${mode} ${JSON.stringify(attributes)}`);
      wrong.push(...differences(expected, await computedTokens(b.page)).map((name) => `${id} ${mode} ${name} after returning to 0`));
    }
    report(!wrong.length, 'at 0, colours equal the build without the slider',
      wrong.join(', ') || `${combinations.length} presets and modes, ${tokenNames.length} tokens each, twice`);
    await a.context.close();
    await b.context.close();
    without.close();
  }),

  // 2. Every angle in every range, on the styleguide, which has code and callouts.
  (async () => {
    const server = await dev({ root, logLevel: 'error', devToolbar: { enabled: false } });
    const { context, page } = await open();
    await page.route(/opensendform/, (route) => route.abort());
    await page.goto(`http://localhost:${server.address.port}/styleguide/`);
    const wrong = [];
    let checked = 0;
    let outside = 0;
    let drift = 0;
    const lightness = (pixel) => toOklch({ rgb: pixel.map((value) => value / 255), alpha: 1 }).l;
    /** Code and callout colours as rendered, and the tinted tokens as 8-bit sRGB. */
    const look = () =>
      page.evaluate((tinted) => {
        const of = (selector, ...properties) =>
          [...document.querySelectorAll(selector)].map((el) => properties.map((name) => getComputedStyle(el)[name]).join());
        const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
        const probe = document.body.appendChild(document.createElement('i'));
        const pixels = tinted.map((name) => {
          probe.style.backgroundColor = `var(--${name})`;
          canvas.fillStyle = getComputedStyle(probe).backgroundColor;
          canvas.fillRect(0, 0, 1, 1);
          return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        });
        probe.remove();
        return {
          code: of('.astro-code, .astro-code span', 'color', 'backgroundColor').join('|'),
          callouts: of('.callout, .callout :not(a)', 'borderTopColor', 'backgroundColor', 'color').join('|'),
          pixels,
        };
      }, MOVED_TOKENS);
    for (const [id, mode] of combinations) {
      await choose(page, id, mode);
      await page.evaluate(() => window.siteTheme.tint.set(0));
      const base = { ...(await look()), tokens: await computedTokens(page) };
      if (!base.code || !base.callouts) wrong.push('no code or callouts on the page');
      for (const angle of angles(id)) {
        await page.evaluate((value) => window.siteTheme.tint.set(value), angle);
        const now = { ...(await look()), tokens: await computedTokens(page) };
        const at = `${id} ${mode} ${formatTint(angle)}`;
        if (now.code !== base.code) wrong.push(`${at}: code colours moved`);
        if (now.callouts !== base.callouts) wrong.push(`${at}: callout colours moved`);
        const moved = differences(base.tokens, now.tokens);
        const unexpected = moved.filter((name) => !mayMove.includes(name));
        if (unexpected.length) wrong.push(`${at}: ${unexpected} moved`);
        if (angle && mayMove.some((name) => !moved.includes(name))) wrong.push(`${at}: a tinted token stayed still`);
        if (angle) MOVED_TOKENS.forEach((name, i) => {
          const shifted = predicted(id, mode, angle)[name];
          if (!inSrgb(shifted)) outside++;
          const expected = eightBit(shifted);
          if (!near(now.pixels[i], expected)) wrong.push(`${at}: ${name} is ${now.pixels[i]}, the gate expects ${expected}`);
          if (!(name in NEUTRAL_TOKENS)) return;
          const jump = Math.abs(lightness(now.pixels[i]) - lightness(base.pixels[i]));
          drift = Math.max(drift, jump);
          if (jump > LIGHTNESS_TOLERANCE) wrong.push(`${at}: ${name} changes lightness by ${jump.toFixed(3)}`);
        });
        checked++;
      }
    }
    report(!wrong.length, 'every angle: only the listed tokens move, to the colours the gate tested',
      wrong.slice(0, 10).join('; ') || `${checked} angles, ${outside} colours outside sRGB, neutrals within ${drift.toFixed(3)} of their lightness; status and code colours unchanged`);

    // The styleguide's own demo.
    await page.evaluate(() => { window.siteTheme.set('preset', 'paper'); window.siteTheme.tint.set(0); });
    const demo = await page.locator('[data-tint-demo="paper"] > div').evaluateAll((cells) =>
      cells.map((cell) => `${cell.querySelector('h3').textContent} ${getComputedStyle(cell.querySelector('a')).color}`));
    report(demo.length === 3 && new Set(demo.map((text) => text.split(' ').slice(1).join())).size === 3, 'styleguide shows three angles', demo.join(', '));
    await context.close();
    await server.stop();
  })(),

  // 3. The slider, by keyboard.
  (async () => {
    const { context, page } = await open({ colorScheme: 'light' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/about/`);
    await page.getByRole('button', { name: 'Display settings' }).click();
    const slider = page.getByRole('slider', { name: 'Accent tint' });
    // The skip link is on every page, and its background is the accent.
    const accent = () => page.locator('.skip-link').evaluate((el) => getComputedStyle(el).backgroundColor);
    const state = () => page.evaluate(() => ({
      readout: document.querySelector('[data-readout]').textContent,
      said: document.querySelector('#theme-tint').getAttribute('aria-valuetext'),
      range: [...document.querySelectorAll('[data-scale]')].map((el) => el.textContent).join(),
      stored: localStorage.getItem('theme-tint'),
      disabled: document.querySelector('#theme-tint').disabled,
      note: document.querySelector('tint-slider .note').textContent,
      swatch: getComputedStyle(document.querySelector('tint-slider .swatch')).backgroundColor,
      attribute: 'tint' in document.documentElement.dataset,
    }));
    const is = (now, readout, stored) => now.readout === readout && now.stored === stored && now.attribute === (readout !== 'Off');
    const preset = (id) => page.locator(`[name="theme-preset"][value="${id}"]`).check();

    const before = { ...(await state()), accent: await accent() };
    report(is(before, 'Off', null) && before.said === 'Off' && before.range === 'Off,,+180°', 'slider starts at Off', JSON.stringify(before));

    // It fills the panel, and a click half way along lands half way.
    const box = await slider.boundingBox();
    const panel = await page.locator('#theme-panel').boundingBox();
    await slider.click({ position: { x: box.width / 2, y: box.height / 2 } });
    const clicked = await state();
    const painted = await slider.evaluate((el) => getComputedStyle(el).accentColor) === await accent();
    report(box.width > panel.width * 0.8 && is(clicked, '+90°', '90') && painted, 'the slider fills the panel, follows the pointer and wears the accent', `${Math.round(box.width)}px of ${Math.round(panel.width)}px, ${clicked.readout}`);
    await page.keyboard.press('Home');

    // A diagram would redraw on `themechange`, so the new colour must be there by then.
    await page.evaluate(() => {
      window.seen = [];
      document.addEventListener('themechange', () => {
        window.seen.push(getComputedStyle(document.querySelector('.skip-link')).backgroundColor);
      });
    });
    await slider.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    const moved = { ...(await state()), accent: await accent() };
    const seen = await page.evaluate(() => window.seen);
    report(is(moved, '+40°', '40') && moved.said === '+40 degrees' && moved.accent !== before.accent && moved.swatch === moved.accent && before.swatch === before.accent, 'arrow keys move it, and the swatch shows the accent', JSON.stringify(moved));
    report(seen.length === 4 && new Set(seen).size === 4 && seen.at(-1) === moved.accent, 'themechange fires for each step, with the new colours ready');

    await page.keyboard.press('End');
    const end = await state();
    await page.keyboard.press('Home');
    report(is(end, '+180°', '180') && is(await state(), 'Off', '0'), 'End and Home reach both ends');

    await page.keyboard.press('End');
    await preset('github');
    const held = await state();
    await preset('high-contrast');
    const centred = await state();
    await preset('paper');
    report(is(held, 'Off', '180') && held.disabled && held.note === "Accent tint isn't available for GitHub." && !centred.disabled && !centred.note && is(centred, '+180°', '180') && centred.range === '−180°,Off,+180°' && is(await state(), '+180°', '180'),
      'GitHub disables the slider and says why, High Contrast goes full circle, and the choice comes back', JSON.stringify([held, centred]));

    await page.reload();
    report(is(await state(), '+180°', '180'), 'survives a reload');
    await page.getByRole('button', { name: 'Display settings' }).click();
    await page.getByRole('button', { name: 'Reset and clear' }).click();
    const reset = { ...(await state()), accent: await accent(), keys: await page.evaluate(() => localStorage.length) };
    report(is(reset, 'Off', null) && reset.accent === before.accent && reset.keys === 0, 'reset returns it to Off and clears storage', JSON.stringify(reset));
    report(!errors.length, 'no script errors', errors.join('; '));
    await context.close();
  })(),

  // 3b. The parts of real pages that should wear the tint, and those that should not.
  (async () => {
    const { context, page } = await open({ viewport: { width: 1600, height: 900 }, reducedMotion: 'reduce' });
    const paper = '/papers/capability-first-framework/';
    const wearing = [
      ['header rule', '/', 'sticky-header', 'borderBottomColor', 'header-rule'],
      ['current nav link', '/papers/', '.links [aria-current]', 'textDecorationColor', 'nav-marker'],
      ['hovered nav link', '/', '.links a', 'textDecorationColor', 'nav-marker', 'hover'],
      ['nav text', '/', '.links a', 'color', 'nav-fg'],
      ['logo', '/', '.logo', 'color', 'nav-fg'],
      ['hovered footer link', '/', '.site-footer a', 'textDecorationColor', 'nav-marker', 'hover'],
      ['settings button', '/', '.trigger', 'color', 'control-icon'],
      ['mode button', '/', 'mode-button button', 'color', 'control-icon'],
      ['selected text', '/', 'main p', 'backgroundColor', 'accent', '::selection'],
      ['heading', '/', 'main h1', 'color', 'heading'],
      ['card outline', '/papers/', '.card', 'borderTopColor', 'border'],
      ['hovered card', '/papers/', '.card', 'borderTopColor', 'card-border-hover', 'hover'],
      ['form field', '/contact/', '.field input', 'borderTopColor', 'border-control'],
      ['hovered form field', '/contact/', '.field input', 'borderTopColor', 'button-border-hover', 'hover'],
      ['paper title', paper, '.sheet h1', 'color', 'title'],
      ['paper outline', paper, '.sheet', 'borderTopColor', 'border'],
      ['current contents link', paper, '#paper-contents [aria-current]', 'color', 'toc-marker'],
      // Never tinted.
      ['page', '/', 'html', 'backgroundColor', 'bg'],
      ['body text', '/', 'main p', 'color', 'fg'],
      ['card fill', '/papers/', '.card', 'backgroundColor', 'surface'],
      ['strong text in a paper', paper, '.prose-paper strong', 'color', 'strong'],
    ];
    await page.route(/opensendform/, (route) => route.abort());
    const wrong = [];
    let at;
    for (const [id, mode] of [['paper', 'light'], ['paper', 'dark'], ['default', 'light'], ['monokai', 'dark']]) {
      at = undefined;
      for (const [name, path, selector, property, token, state] of wearing) {
        if (name === 'mode button' && id === 'monokai') continue; // Disabled there, so it is grey.
        if (path !== at) {
          await page.goto(origin + path);
          await choose(page, id, mode);
          await page.evaluate(() => window.siteTheme.tint.set(120));
          at = path;
          if (path === paper) {
            await page.evaluate(() => window.scrollTo(0, 2500));
            await page.waitForSelector('#paper-contents [aria-current]');
          }
        }
        const element = page.locator(selector).first();
        if (state === 'hover') await element.hover();
        else await page.mouse.move(0, 890);
        const actual = await element.evaluate((el, [what, pseudo]) => {
          const canvas = new OffscreenCanvas(1, 1).getContext('2d');
          canvas.fillStyle = getComputedStyle(el, pseudo)[what];
          canvas.fillRect(0, 0, 1, 1);
          return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        }, [property, state === '::selection' ? state : null]);
        const wanted = eightBit(predicted(id, mode, 120)[token]);
        if (!near(actual, wanted)) wrong.push(`${id} ${mode} ${name} is ${actual}, not ${wanted}`);
      }
    }
    report(!wrong.length, 'the tint reaches every part it should on real pages, and no other', wrong.join('; ') || `${wearing.length} parts in 4 looks at +120°`);
    await context.close();
  })(),

  // 4. Stored values that the slider could not have written.
  (async () => {
    const kept = [];
    for (const value of ['45', '190', '-1e9', 'NaN', 'red', '40;x', 'Infinity', '']) {
      const { context, page } = await open({}, { 'theme-preset': 'default', 'theme-tint': value });
      await page.goto(origin);
      if (await page.evaluate(() => 'tint' in document.documentElement.dataset)) kept.push(value);
      await context.close();
    }
    report(!kept.length, 'invalid stored tints are ignored', kept.join());
  })(),

  // 5. Print uses the preset's own colours.
  (async () => {
    const { context, page } = await open();
    await page.goto(origin);
    const wrong = [];
    for (const id of presetIds) {
      await choose(page, id, 'system');
      await page.emulateMedia({ media: 'print' });
      await page.evaluate(() => window.siteTheme.tint.set(0));
      const plain = await computedTokens(page);
      await page.evaluate((angle) => window.siteTheme.tint.set(angle), someAngle(id));
      wrong.push(...differences(plain, await computedTokens(page)).map((name) => `${id} ${name}`));
      if (presetModes(id).length === 1 && plain.fg !== 'rgb(0, 0, 0)') wrong.push(`${id} prints text in ${plain.fg}`);
    }
    report(!wrong.length, 'print ignores the tint, and dark-only presets print black', wrong.join(', '));
    await context.close();
  })(),
]);

// 6. No flash on reload, looking at a patch of the accent in the corner.
const cases = [['paper', 'light', 120], ['paper', 'dark', 180], ['default', 'light', -90], ['default', 'dark', 90], ['monokai', 'dark', -60], ['high-contrast', 'dark', 180]];
const expected = (id, mode, angle) =>
  eightBit(predicted(id, mode, angle).accent);
const painted = (id, mode, angle, query) =>
  paintedColours(`${origin}/${query}`, { 'theme-preset': id, 'theme-mode': mode, 'theme-tint': String(angle) });
for (let i = 0; i < cases.length; i += 3) {
  await Promise.all(cases.slice(i, i + 3).map(async ([id, mode, angle]) => {
    const frames = await painted(id, mode, angle, '?slow&swatch');
    const wrong = frames.filter((pixel) => !near(pixel, expected(id, mode, angle)));
    report(frames.length > 0 && !wrong.length, `no flash, ${id} ${mode} at ${formatTint(angle)}`,
      `${frames.length} frames painted, ${wrong.length} in the wrong colour`);
  }));
}
{
  const frames = await painted('paper', 'light', 120, '?slow&swatch&late');
  const wrong = frames.filter((pixel) => !near(pixel, expected('paper', 'light', 120)));
  report(wrong.length > 0, 'flash test control', `late scripts give ${wrong.length} wrong frames, so a flash is detectable`);
}

await browser.close();
close();
finish('tint');
