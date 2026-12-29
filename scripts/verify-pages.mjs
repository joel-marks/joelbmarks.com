/**
 * Browser checks on every built page. Run `npm run build` first.
 *
 * Accessibility in Paper and Default, light and dark, with the tint off and at +120°, and how pages hold up when text grows:
 * a 20px browser font, and 200% zoom, both at 320px wide (WCAG 1.4.4, 1.4.10).
 */
import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { preview } from 'astro';
import { chromium } from 'playwright';
import { withoutAccepted } from './axe.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const paths = globSync('dist/**/*.html', { cwd: root })
  .map((file) => file.replace(/^dist/, '').replace(/index\.html$/, ''))
  // Leaves at once for the home page. verify-contact.mjs checks it.
  .filter((path) => path !== '/contact/')
  .sort();
const papers = paths.filter((path) => /^\/papers\/./.test(path));

let failed = 0;
const report = (ok, name, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
};

const server = await preview({ root, logLevel: 'error', server: { port: 4390 } });
const origin = `http://localhost:${server.port}`;
const browser = await chromium.launch();

/** `font` is the browser's default font size. `zoom` doubles pixels, as browser zoom does. */
async function open(path, { width = 1280, height = 800, font = 16, zoom = 1, scheme = 'light', preset, tint } = {}) {
  const context = await browser.newContext({
    viewport: { width: width / zoom, height: height / zoom },
    deviceScaleFactor: zoom,
    colorScheme: scheme,
    reducedMotion: 'reduce',
  });
  if (preset) await context.addInitScript((id) => localStorage.setItem('theme-preset', id), preset);
  if (tint) await context.addInitScript((value) => localStorage.setItem('theme-tint', value), String(tint));
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: font, fixed: 13 } });
  await page.goto(origin + path, { waitUntil: 'networkidle' });
  return page;
}

/** Runs four at a time, and returns the results in order. */
async function inBatches(items, run) {
  const results = [];
  for (let i = 0; i < items.length; i += 4) results.push(...(await Promise.all(items.slice(i, i + 4).map(run))));
  return results;
}

/** Sideways scrolling, text cut off by its box or the window, and text over text. */
const faults = (page) =>
  page.evaluate(() => {
    const out = [];
    const width = document.documentElement.clientWidth;
    const over = document.documentElement.scrollWidth - width;
    if (over > 0) out.push(`scrolls sideways by ${over}px`);

    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const el = node.parentElement;
      if (!node.data.trim() || el.closest('.sr-only, [role="status"], .skip-link, script, style, template')) continue;
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const layer = el.closest(':popover-open, sticky-header, .strip, back-to-top') ?? document.body;
      for (const box of range.getClientRects()) {
        if (box.width < 1) continue;
        const name = node.data.trim().slice(0, 30);
        if (box.left < -0.5 || box.right > width + 0.5) out.push(`cut off by the window: ${name}`);
        for (let up = el; up && up !== document.body; up = up.parentElement) {
          const { overflowX, overflowY } = getComputedStyle(up);
          const edge = up.getBoundingClientRect();
          const cutX = ['hidden', 'clip'].includes(overflowX) && (box.right > edge.right + 1 || box.left < edge.left - 1);
          const cutY = ['hidden', 'clip'].includes(overflowY) && (box.bottom > edge.bottom + 1 || box.top < edge.top - 1);
          if (cutX || cutY) out.push(`clipped: ${name}`);
          if (['auto', 'scroll'].includes(overflowX) && up.scrollWidth > up.clientWidth + 1) out.push(`box scrolls sideways: ${name}`);
        }
        texts.push({ box, name, layer, node });
      }
    }
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const [a, b] = [texts[i], texts[j]];
        if (a.node === b.node || a.layer !== b.layer) continue;
        const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        // Line boxes of neighbouring lines may touch. Letters do not until a third.
        if (x > 1 && y > Math.min(a.box.height, b.box.height) / 3) out.push(`overlap: ${a.name} / ${b.name}`);
      }
    }
    // Controls in the header must not touch each other.
    const controls = [...document.querySelectorAll('.bar a, .bar button')]
      .filter((el) => !el.closest('[popover]') && el.checkVisibility())
      .map((el) => el.getBoundingClientRect());
    controls.forEach((a, i) => controls.slice(i + 1).forEach((b) => {
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) {
        out.push('header controls overlap');
      }
    }));
    return [...new Set(out)];
  });

// 1. axe.
const looks = ['paper', 'default'].flatMap((id) => ['light', 'dark'].flatMap((scheme) => [0, 120].map((tint) => [id, scheme, tint])));
for (const [preset, scheme, tint] of looks) {
  const found = (await inBatches(paths, async (path) => {
    const page = await open(path, { scheme, preset, tint });
    const [applied, turned] = await page.evaluate(() => [document.documentElement.dataset.theme, window.siteTheme.tint.current().value]);
    const violations = withoutAccepted((await new AxeBuilder({ page }).analyze()).violations);
    await page.context().close();
    if (applied !== preset || turned !== tint) return [`${path} shows ${applied} at ${turned}`];
    return violations.map((v) => `${path} ${v.id} (${v.nodes.length})`);
  })).flat();
  report(!found.length, `axe, ${preset} ${scheme}, tint ${tint || 'off'}, ${paths.length} pages`, found.join('; '));
}

// 2. Larger text.
const sizes = [
  ['16px font, 320px', { width: 320 }],
  ['20px font, 320px', { width: 320, font: 20 }],
  ['200% zoom of a 640px window (320px)', { width: 640, zoom: 2 }],
  ['20px font and 200% zoom (320px)', { width: 640, zoom: 2, font: 20 }],
  ['20px font, 768px', { width: 768, font: 20 }],
  ['20px font, 1280px', { width: 1280, font: 20 }],
  ['200% zoom of a 1280px window', { width: 1280, zoom: 2 }],
];
for (const [name, options] of sizes) {
  const found = (await inBatches(paths, async (path) => {
    const found = [];
    const page = await open(path, options);
    const check = async (state) => found.push(...(await faults(page)).map((fault) => `${path}${state} ${fault}`));
    await check('');
    const openers = ['Menu', 'Display settings', 'Contents'];
    for (const opener of openers) {
      const button = page.getByRole('button', { name: opener, exact: true });
      if (!(await button.isVisible())) continue;
      await button.click();
      await check(` [${opener} open]`);
      await page.keyboard.press('Escape');
    }
    await page.context().close();
    return found;
  })).flat();
  report(!found.length, `no overlap, clipping or sideways scroll, ${name}`, found.join('\n      '));
}

// 3. The header's rule, at the top and after scrolling.
{
  const page = await open('/about/', { height: 400 });
  const rule = () => page.locator('sticky-header').evaluate((el) => {
    const { borderBottomWidth, borderBottomColor } = getComputedStyle(el);
    return `${borderBottomWidth} ${borderBottomColor} at ${el.getBoundingClientRect().top}`;
  });
  const top = await rule();
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForTimeout(100);
  const scrolled = await rule();
  report(top === scrolled && top.startsWith('1px rgb('), 'header rule shows at the top and while scrolling', `${top}; ${scrolled}`);
  await page.context().close();
}

// 4. Cards: no movement, and even spacing.
for (const path of ['/papers/', '/demos/']) {
  const page = await open(path);
  const card = page.locator('.card').first();
  const state = () => card.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    const { transform, translate, borderColor } = getComputedStyle(el);
    return { place: [x, y, width, height, transform, translate].join(), borderColor };
  });
  const rest = await state();
  await card.hover();
  const hovered = await state();
  await page.mouse.move(0, 0);
  await card.getByRole('link').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const focused = await state();
  // A second card, so the gap between cards can be measured.
  const gaps = await card.evaluate((el) => {
    el.after(el.cloneNode(true));
    const text = document.querySelector('.prose > :last-child').getBoundingClientRect();
    const [a, b] = [...document.querySelectorAll('.card')].map((c) => c.getBoundingClientRect());
    return [a.top - text.bottom, b.top - a.bottom].map(Math.round).join();
  });
  report(rest.place === hovered.place && rest.place === focused.place && hovered.borderColor !== rest.borderColor &&
    focused.borderColor === hovered.borderColor && gaps === '40,24', `cards on ${path} stay still`, `gap from text, between cards: ${gaps}px`);
  await page.context().close();
}

// 5. The contents button: where it shows, and that no text is ever behind it.
for (const path of papers) {
  const cases = [[320, 16], [320, 20], [390, 16], [768, 16], [960, 16], [1024, 16], [1040, 16], [1280, 16], [1280, 20], [1535, 16]];
  await inBatches(cases, async ([width, font]) => {
    const page = await open(path, { width, font });
    const result = await page.evaluate(async () => {
      const strip = document.querySelector('.strip');
      const button = strip.querySelector('button');
      const sheet = document.querySelector('.sheet').getBoundingClientRect();
      const start = button.getBoundingClientRect();
      const faults = new Set();
      if (document.querySelector('sticky-header').contains(button)) faults.add('in the header');
      if (start.top <= sheet.top || start.right >= sheet.right) faults.add('not inside the sheet');
      const header = document.querySelector('sticky-header').getBoundingClientRect().bottom;
      const texts = [];
      const walker = document.createTreeWalker(document.querySelector('.column'), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) if (walker.currentNode.data.trim()) texts.push(walker.currentNode);
      const opaque = getComputedStyle(strip).backgroundColor !== 'rgba(0, 0, 0, 0)';
      const end = document.querySelector('.back').offsetTop;
      for (let y = 0; y < end; y += 97) {
        window.scrollTo(0, y);
        await new Promise(requestAnimationFrame);
        const at = button.getBoundingClientRect();
        if (y > 400 && at.bottom > 0 && (at.top < header || at.top > header + 24)) faults.add(`not stuck at ${y}`);
        // In a strip, text goes behind the strip, which is opaque and full width.
        // In the margin, text must not come near the button at all.
        if (opaque) {
          const box = strip.getBoundingClientRect();
          const inner = document.querySelector('.column').getBoundingClientRect();
          if (box.left > inner.left || box.right < inner.right) faults.add('strip is narrower than the text');
          const hit = document.elementFromPoint(inner.left + 20, at.top + at.height / 2);
          if (!strip.contains(hit)) faults.add(`text shows beside the button at ${y}`);
        } else {
          for (const node of texts) {
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const box of range.getClientRects()) {
              if (box.right > at.left && box.left < at.right && box.bottom > at.top && box.top < at.bottom) faults.add(`covers text at ${y}`);
            }
          }
        }
      }
      return { faults: [...faults], place: opaque ? 'strip' : 'margin', label: button.innerText.trim() };
    });
    report(!result.faults.length && result.label === 'Contents', `contents button at ${width}px, ${font}px font`, [result.place, ...result.faults].slice(0, 5).join(', '));
    await page.context().close();
  });

  const page = await open(path, { width: 1536 });
  const button = page.locator('.strip button');
  const onWide = await button.isVisible();
  await page.setViewportSize({ width: 700, height: 900 });
  const onNarrow = await button.isVisible();
  await page.emulateMedia({ media: 'print' });
  const inPrint = await button.isVisible();
  report(!onWide && onNarrow && !inPrint, 'contents button is hidden beside the rail and in print');
  await page.emulateMedia({ media: 'screen' });

  // Followed links land below the strip, even in a short window.
  await page.setViewportSize({ width: 320, height: 300 });
  await page.getByRole('button', { name: 'Contents', exact: true }).click();
  const link = page.locator('#paper-contents a[href^="#"]').nth(2);
  const id = (await link.getAttribute('href')).slice(1);
  await link.click();
  await page.waitForTimeout(200);
  const clear = await page.evaluate((target) =>
    document.getElementById(target).getBoundingClientRect().top - document.querySelector('.strip').getBoundingClientRect().bottom, id);
  const marked = await page.locator('#paper-contents [aria-current]').getAttribute('href');
  report(clear >= 0 && marked === `#${id}`, 'contents link clears the strip in a short window', `${Math.round(clear)}px below it, marked ${marked}`);
  await page.context().close();
}

await browser.close();
await server.stop();
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll page checks passed.');
process.exit(failed ? 1 : 0);
