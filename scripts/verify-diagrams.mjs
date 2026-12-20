/**
 * Browser checks for diagrams. Run `npm run build` first.
 *
 * Each drawing must use the theme's colours in every preset, mode and at three
 * tints, and only pages with a diagram may load Mermaid. render-assets.mjs
 * checks the PDFs as it makes them.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { NODE_FILL, QUADRANT_FILLS } from '../src/lib/diagram-colours.ts';
import { flatten, screens } from '../src/theming/colour.ts';
import { presetIds, presetModes, presets, presetTintChroma } from '../src/theming/presets.ts';
import { formatTint } from '../src/theming/tint-format.ts';
import { tintedPalette, usableRange } from '../src/theming/tint.ts';
import { browser, finish, near, open, report, root, serve, tokens } from './browser.mjs';

const { origin, close } = await serve(join(root, 'dist'));
const paper = '/papers/capability-first-framework/';
const drawn = (page) =>
  page.waitForFunction(() => {
    const views = [...document.querySelectorAll('diagram-view')];
    return views.length === 2 && views.every((view) => view.dataset.state === 'done' && view.querySelector('svg'));
  });

/** The colours on screen, as 8-bit sRGB. */
const painted = (page) =>
  page.evaluate(() => {
    const rgb = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);
    const [chart, flow] = document.querySelectorAll('diagram-view svg');
    const style = (element, name) => rgb(getComputedStyle(element)[name]);
    const hatch = [...flow.querySelectorAll('.rough-node .label-container path')];
    return {
      quadrants: [...chart.querySelectorAll('.quadrant rect')].map((rect) => style(rect, 'fill')),
      point: style(chart.querySelector('.data-point circle'), 'fill'),
      title: style(chart.querySelector('.title text'), 'fill'),
      node: style(hatch[0], 'stroke'),
      outline: style(hatch[1], 'stroke'),
      arrow: style(flow.querySelector('.edgePaths path'), 'stroke'),
      label: style(flow.querySelector('.nodeLabel'), 'color'),
      background: style(chart, 'backgroundColor'),
    };
  });

/** The same colours, worked out from the preset's tokens. */
function expected(id, mode, tint) {
  const colours = tintedPalette(tokens(id, mode), tint, presetTintChroma(id));
  const eightBit = (colour) => screens.srgb(colour).rgb.map((value) => Math.round(value * 255));
  // CSS mixes a tinted accent as it is, even outside sRGB, and only the result is clipped.
  const fill = (percent) => eightBit(flatten({ ...colours.accent, alpha: percent / 100 }, colours.surface));
  return {
    quadrants: QUADRANT_FILLS.map(fill),
    point: eightBit(colours['accent-text']),
    title: eightBit(colours.strong),
    node: fill(NODE_FILL),
    outline: eightBit(colours.accent),
    arrow: eightBit(colours.accent),
    label: eightBit(colours.strong),
    background: eightBit(colours.surface),
  };
}
const wrongParts = (actual, wanted) =>
  Object.keys(wanted).filter((part) =>
    part === 'quadrants' ? !wanted.quadrants.every((rgb, i) => near(actual.quadrants[i] ?? [], rgb)) : !near(actual[part], wanted[part]));

// 1. Every preset, mode and three tints, changed on an open page. One page for each preset.
async function everyLook() {
  const errors = [];
  const wrong = [];
  let looks = 0;
  await Promise.all(presetIds.map(async (id) => {
    const { context, page } = await open({ viewport: { width: 1280, height: 900 } });
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin + paper);
    await drawn(page);
    const [from, to] = usableRange(presets[id].tint);
    const tints = from === to ? [0] : to - from === 360 ? [0, 120, -120] : [0, 60, 120];
    for (const mode of presetModes(id)) {
      for (const tint of tints) {
        await page.evaluate(([preset, value, angle]) => {
          window.siteTheme.set('preset', preset);
          window.siteTheme.set('mode', value);
          window.siteTheme.tint.set(angle);
        }, [id, mode, tint]);
        await drawn(page);
        const parts = wrongParts(await painted(page), expected(id, mode, tint));
        if (parts.length) wrong.push(`${id} ${mode} ${formatTint(tint)}: ${parts}`);
        looks++;
      }
    }
    await context.close();
  }));
  report(!wrong.length, 'diagrams redraw in every preset and mode, and at three tints', wrong.join('; ') || `${looks} looks`);
  report(!errors.length, 'no script errors', errors.join('; '));
}

// 2. System mode follows the operating system while the page is open.
async function systemChange() {
  const { context, page } = await open({ colorScheme: 'light' });
  await page.goto(origin + paper);
  await drawn(page);
  const before = wrongParts(await painted(page), expected('paper', 'light', 0));
  await page.emulateMedia({ colorScheme: 'dark' });
  // The redraw starts with the next frame.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await drawn(page);
  const after = wrongParts(await painted(page), expected('paper', 'dark', 0));
  report(!before.length && !after.length, 'diagrams follow a system change', [...before, ...after].join());
  await context.close();
}

// 3. Mermaid loads on the paper, and nowhere else.
async function whoLoadsMermaid() {
  const pages = readdirSync(join(root, 'dist'), { recursive: true }).filter((file) => file.endsWith('.html'));
  const loads = {};
  await Promise.all(pages.map(async (file) => {
    const { context, page } = await open();
    await page.route((url) => url.origin !== origin, (route) => route.abort());
    const scripts = [];
    page.on('request', (request) => request.url().endsWith('.js') && scripts.push(request.url()));
    const path = `/${file.replace(/index\.html$/, '')}`;
    await page.goto(origin + path, { waitUntil: 'networkidle' });
    loads[path] = scripts.filter((url) => /mermaid|diagram/i.test(url)).length;
    await context.close();
  }));
  const others = Object.entries(loads).filter(([path, count]) => path !== paper && count);
  report(loads[paper] > 0 && !others.length, 'Mermaid loads only on the paper', others.join() || `${loads[paper]} files there, none on ${pages.length - 1} other pages`);
}

// 4. Accessibility, and the source when Mermaid cannot load.
async function accessibility(mode) {
  const { context, page } = await open({ viewport: { width: 1280, height: 900 } }, { 'theme-preset': 'paper', 'theme-mode': mode });
  await page.goto(origin + paper);
  await drawn(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  const names = await page.getByRole('img', { name: /.{80,}/ }).count();
  report(!violations.length && names === 2, `axe, paper page in Paper ${mode}`, violations.map(({ id }) => id).join() || '0 violations, 2 text alternatives');
  await context.close();
}
async function missingFonts() {
  const { context, page } = await open();
  await page.route(/\.woff2/, (route) => route.abort());
  await page.goto(origin + paper);
  await drawn(page);
  report(true, 'diagrams are drawn even if no font loads');
  await context.close();
}
async function fallback() {
  const { context, page } = await open();
  await page.route(/mermaid/i, (route) => route.abort());
  await page.goto(origin + paper);
  await page.waitForSelector('diagram-view[data-state="failed"]');
  report(await page.locator('diagram-view pre').first().isVisible(), 'a diagram that fails shows its source');
  await context.close();
}

await Promise.all([everyLook(), systemChange(), whoLoadsMermaid(), accessibility('light'), accessibility('dark'), missingFonts(), fallback()]);
await browser.close();
close();
finish('diagram');
