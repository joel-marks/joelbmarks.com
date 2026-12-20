/**
 * Checks on the settings a site is built with. Run `npm run build` first.
 *
 * Each case pastes a settings block into a temporary copy of the site, as a
 * person would, and builds it: every useful mix of locks, a locked tint, and
 * what the development-only "Copy site config" button gives.
 */
import { join } from 'node:path';
import { dev } from 'astro';
import { defineThemeSettings, presetIds } from '../src/theming/presets.ts';
import {
  browser, computedTokens, differences, filesWith, finish, mayMove, open, report, root, serve, settings, tintTerms, withSettings,
} from './browser.mjs';

/** Text only found in each part's own code, in built files. */
const parts = {
  'preset group': ['<fieldset data-setting="preset"'],
  'mode group': ['<fieldset data-setting="mode"'],
  panel: ['<theme-settings', 'theme-panel', '"theme-settings"', '`theme-settings`', "'theme-settings'"],
  'mode button': ['<mode-button', '"mode-button"', '`mode-button`', "'mode-button'"],
  'tint code': tintTerms,
  'head script': ['siteTheme', 'data-config', "new Event('themechange')"],
  storage: ['localStorage', 'theme-preset', 'theme-mode', 'theme-tint'],
};
const ships = (folder) => Object.keys(parts).filter((part) => filesWith(folder, parts[part]).length);

const shown = async (page) => ({
  panel: await page.getByRole('button', { name: 'Display settings' }).isVisible(),
  mode: await page.getByRole('button', { name: /^Colour mode/ }).isVisible(),
});

/** The look of a fresh visit. The system setting is light unless given. */
async function visit(folder, colorScheme = 'light', use = async () => {}) {
  const site = await serve(folder);
  const { context, page } = await open({ colorScheme });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(site.origin);
  const result = { tokens: await computedTokens(page), shown: await shown(page), used: await use(page), errors };
  await context.close();
  site.close();
  return result;
}

/** Computed colours as numbers, since a build rounds where a browser does not. */
const numbers = (value) => value.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number);
const alike = (a, b) =>
  a.split('(')[0] === b.split('(')[0] && numbers(a).every((value, i) => Math.abs(value - numbers(b)[i]) < (i === 2 ? 0.05 : 0.0001));
const unlike = (a, b) => differences(a, b).filter((name) => !mayMove.includes(name) || !alike(a[name], b[name]));

// 1. The four mixes of locks.
const all = Object.keys(parts);
const mixes = [
  ['all adjustable', [], { panel: true, mode: true }, all],
  ['only the mode adjustable', ['preset', 'tint'], { panel: false, mode: true }, ['mode button', 'head script', 'storage']],
  ['preset and tint adjustable', ['mode'], { panel: true, mode: false }, all.filter((part) => !part.startsWith('mode'))],
  ['all locked', ['preset', 'mode', 'tint'], { panel: false, mode: false }, []],
];
const checkMix = async ([name, locked, controls, expected]) =>
  withSettings(settings({ locked }), async (folder) => {
    const { shown: seen, errors, used } = await visit(folder, 'light', async (page) => {
      if (!controls.mode) return true;
      await page.getByRole('button', { name: /^Colour mode/ }).click();
      return page.evaluate(() => document.documentElement.dataset.mode === 'light');
    });
    const found = ships(folder);
    report(JSON.stringify(seen) === JSON.stringify(controls) && found.join() === expected.join() && used && !errors.length,
      `${name}: the right controls, and only their code`,
      `panel ${seen.panel}, mode button ${seen.mode}; ships ${found.join(', ') || 'nothing'}${errors.length ? `; ${errors}` : ''}`);
  });

// 2. A tint locked away from 0, against the same tint set with the slider.
const tinted = await (async () => {
  const site = await serve(join(root, 'dist'));
  const { context, page } = await open({ colorScheme: 'light' });
  await page.goto(site.origin);
  const look = (preset, mode, tint) =>
    page.evaluate((values) => {
      window.siteTheme.set('preset', values[0]);
      window.siteTheme.set('mode', values[1]);
      window.siteTheme.tint.set(values[2]);
    }, [preset, mode, tint]).then(() => computedTokens(page));
  const result = {};
  for (const [preset, tint] of [['default', 120], ['paper', 120], ['github', 120], ['monokai', -60], ['monokai', 120]]) {
    for (const mode of ['light', 'dark']) result[`${preset} ${mode} ${tint}`] = await look(preset, mode, tint);
  }
  await context.close();
  site.close();
  return result;
})();

const checkLockedTint = async (preset, tint) =>
  withSettings(settings({ preset, tint, locked: ['preset', 'mode', 'tint'] }), async (folder) => {
    const wrong = [];
    for (const mode of ['light', 'dark']) {
      const { tokens } = await visit(folder, mode);
      wrong.push(...unlike(tinted[`${preset} ${mode} ${tint}`], tokens).map((name) => `${mode} ${name}`));
    }
    const left = ships(folder);
    report(!wrong.length && !left.length, `${preset} locked at ${tint}: the slider's colours, and no theming code`,
      [...wrong, ...left].join(', '));
  });

// With the presets still adjustable, each is held to its own range.
const checkLockedTintOnly = () =>
  withSettings(settings({ tint: 120, locked: ['tint'] }), async (folder) => {
    const wrong = [];
    await visit(folder, 'light', async (page) => {
      for (const preset of ['paper', 'default', 'github', 'monokai']) {
        for (const mode of ['light', 'dark']) {
          await page.evaluate((values) => { window.siteTheme.set('preset', values[0]); window.siteTheme.set('mode', values[1]); }, [preset, mode]);
          wrong.push(...unlike(tinted[`${preset} ${mode} 120`], await computedTokens(page)).map((name) => `${preset} ${mode} ${name}`));
        }
      }
    });
    const left = filesWith(folder, tintTerms);
    report(!wrong.length && !left.length, 'tint locked at 120, presets adjustable: right in each preset, and no tint code', [...wrong, ...left].join(', '));
  });

// 3. "Copy site config".
const looks = [
  { preset: 'default', mode: 'dark', tint: -90 },
  { preset: 'monokai', mode: 'light', tint: 60 },
  { preset: 'paper', mode: 'system', tint: 0 },
];
const copied = await (async () => {
  const server = await dev({ root, logLevel: 'error', devToolbar: { enabled: false } });
  const result = [];
  for (const look of looks) {
    const { context, page } = await open({ colorScheme: 'light', permissions: ['clipboard-read', 'clipboard-write'] });
    await page.route(/opensendform/, (route) => route.abort());
    await page.goto(`http://localhost:${server.address.port}/styleguide/`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Display settings' }).click();
    await page.locator(`[name="theme-preset"][value="${look.preset}"]`).check();
    // A dark-only preset disables the mode, so there it stays as it was.
    const mode = page.locator(`[name="theme-mode"][value="${look.mode}"]`);
    if (await mode.isEnabled()) await mode.check();
    const slider = page.getByRole('slider', { name: 'Tint' });
    await slider.focus();
    for (let i = 0; i < Math.abs(look.tint) / 10; i++) await page.keyboard.press(look.tint > 0 ? 'ArrowRight' : 'ArrowLeft');
    const buttons = page.getByRole('button', { name: 'Copy site config' });
    const count = await buttons.count();
    const texts = [];
    for (const button of [buttons.first(), buttons.last()]) {
      await page.evaluate(() => navigator.clipboard.writeText(''));
      await button.click();
      await page.waitForFunction(async () => (await navigator.clipboard.readText()) !== '', null, { polling: 50 });
      texts.push(await page.evaluate(() => navigator.clipboard.readText()));
    }
    result.push({ look, texts, count, tokens: await computedTokens(page) });
    await context.close();
  }
  await server.stop();
  return result;
})();
{
  const ok = copied.every(({ texts, count }) => count === 2 && texts[0] === texts[1]);
  report(ok, 'the panel and the styleguide copy the same settings', `\n${copied[0].texts[0]}`);
  report(copied.at(-1).texts[0] === settings(), 'with nothing changed, it copies what site.ts says now');
  const built = filesWith(join(root, 'dist'), ['copy-config', 'Copy site config']);
  report(!built.length, '"Copy site config" is not in a production build', built.join(', '));
}
const checkCopied = ({ look, texts: [text], tokens }, lock) =>
  withSettings(lock ? text.replaceAll("'adjustable'", "'locked'") : text, async (folder) => {
    const { tokens: actual } = await visit(folder);
    const wrong = lock ? unlike(tokens, actual) : differences(tokens, actual);
    report(!wrong.length, `copied ${JSON.stringify(look)}, pasted${lock ? ' and locked' : ''}: the same look`, wrong.map((name) => `${name} ${tokens[name]} / ${actual[name]}`).join(', '));
  });

// Three builds at a time.
const jobs = [
  ...mixes.map((mix) => () => checkMix(mix)),
  () => checkLockedTint('default', 120),
  () => checkLockedTint('monokai', -60),
  checkLockedTintOnly,
  ...copied.flatMap((entry) => [false, true].map((lock) => () => checkCopied(entry, lock))),
];
await Promise.all(Array.from({ length: 3 }, async () => {
  while (jobs.length) await jobs.shift()();
}));

// 4. Settings that cannot work are refused.
{
  const base = {
    preset: { default: 'paper', options: presetIds, policy: 'adjustable' },
    mode: { default: 'system', options: ['light', 'dark', 'system'], policy: 'adjustable' },
  };
  const refused = (tint, preset = 'paper') => {
    try {
      defineThemeSettings({ ...base, preset: { ...base.preset, default: preset }, tint: { default: tint, policy: 'locked' } });
      return false;
    } catch {
      return true;
    }
  };
  report(refused(-10) && refused(45) && refused(190) && refused(NaN) && !refused(0) && !refused(180) && refused(10, 'github') && !refused(0, 'github'), 'a tint outside the preset\'s tested range stops the build');
}

await browser.close();
finish('settings');
