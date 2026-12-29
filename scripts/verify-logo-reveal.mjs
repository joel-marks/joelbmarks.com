/**
 * Browser checks on the home page's logo reveal. Run `npm run build` first.
 *
 * `--record <folder>` also saves a film of the fade at 390px and 1280px.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { withoutAccepted } from './axe.mjs';
import { browser, finish, open, report, root, serve } from './browser.mjs';

const DISTANCE = 48;
const { origin, close } = await serve(join(root, 'dist'));
// Short enough that the home page scrolls past the trigger at both widths.
const sizes = [{ width: 390, height: 844 }, { width: 1280, height: 600 }];

async function visit(options, path = '/', stored) {
  const { context, page } = await open(options, stored);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => ['error', 'warning'].includes(message.type()) && errors.push(message.text()));
  await page.goto(origin + path, { waitUntil: 'networkidle' });
  return { context, page, errors };
}

const logo = (page) =>
  page.locator('.logo').evaluate((el) => {
    const { visibility, opacity } = getComputedStyle(el);
    return [visibility, opacity, el.getAttribute('aria-hidden'), el.getAttribute('tabindex')].join();
  });
const HIDDEN = 'hidden,0,true,-1';
const SHOWN = 'visible,1,,';
/** Scrolls at once, then waits for the observer and the fade. */
const scrollTo = async (page, top) => {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);
  await page.waitForTimeout(400);
  return logo(page);
};
/** Where the h1 has just gone under the header, plus the distance. */
const triggerAt = (page) =>
  page.evaluate(
    (distance) => document.querySelector('h1').getBoundingClientRect().bottom + scrollY - document.querySelector('sticky-header').offsetHeight + distance,
    DISTANCE,
  );
const places = (page) =>
  page.evaluate(() => JSON.stringify([...document.querySelectorAll('sticky-header, .bar, .bar *')].map((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [x, y, width, height];
  })));

for (const viewport of sizes) {
  const name = `${viewport.width}px`;
  const { context, page, errors } = await visit({ viewport });
  const line = await triggerAt(page);
  const atTop = await places(page);
  report((await logo(page)) === HIDDEN, `${name}: hidden at the top`);
  report((await scrollTo(page, Math.floor(line) - 2)) === HIDDEN, `${name}: hidden just before the trigger`, `${line}px of scroll`);
  report((await scrollTo(page, Math.ceil(line) + 2)) === SHOWN, `${name}: a normal link just after it`);
  report((await places(page)) === atTop, `${name}: nothing in the header moves`);

  // The fade, frame by frame.
  const fade = (top) => page.evaluate((y) => new Promise((resolve) => {
    const el = document.querySelector('.logo');
    const seen = [];
    let start;
    el.addEventListener('transitionrun', () => (start ??= performance.now()));
    el.addEventListener('transitionend', ({ propertyName, elapsedTime }) => propertyName === 'opacity' &&
      resolve({ seen, elapsedTime, transform: getComputedStyle(el).transform }));
    const tick = () => {
      const { opacity, visibility } = getComputedStyle(el);
      if (start) seen.push([Number(opacity), visibility]);
      requestAnimationFrame(tick);
    };
    tick();
    window.scrollTo({ top: y, behavior: 'instant' });
  }), top);
  for (const [way, top] of [['out', 0], ['in', Math.ceil(line) + 2]]) {
    const { seen, elapsedTime, transform } = await fade(top);
    const between = seen.filter(([opacity]) => opacity > 0 && opacity < 1);
    report(elapsedTime === 0.2 && transform === 'none' && between.length > 2 && between.every(([, v]) => v === 'visible'),
      `${name}: fades ${way}`, `${elapsedTime}s, ${between.length} frames in between`);
  }

  // Keyboard, from the skip link onwards.
  const stops = async (top) => {
    await scrollTo(page, top);
    await page.locator('.skip-link').focus();
    await page.keyboard.press('Tab');
    return page.evaluate(() => document.activeElement.className);
  };
  report(!(await stops(0)).includes('logo'), `${name}: Tab skips the logo at the top`);
  report((await stops(Math.ceil(line) + 2)).includes('logo'), `${name}: Tab reaches the logo past the trigger`);
  report((await scrollTo(page, 0)) === HIDDEN, `${name}: hides again, even when it had focus`);
  report(!errors.length, `${name}: nothing in the console`, errors.join('; '));
  await context.close();
}

// Back to top moves focus to a link that stays.
{
  const { context, page } = await visit({ viewport: { width: 390, height: 400 } });
  await scrollTo(page, 700);
  await page.getByRole('button', { name: 'Back to top' }).click();
  await page.waitForFunction(() => scrollY === 0);
  await page.waitForTimeout(400);
  const focus = await page.evaluate(() => document.activeElement.matches('header a:not(.logo), header button'));
  report(focus && (await logo(page)) === HIDDEN, 'back to top keeps focus in the header');
  await context.close();
}

// Reduced motion: no fade.
{
  const { context, page } = await visit({ viewport: sizes[0], reducedMotion: 'reduce' });
  const transition = await page.locator('.logo').evaluate((el) => getComputedStyle(el).transitionDuration);
  report(transition === '0s' && (await scrollTo(page, 400)) === SHOWN, 'reduced motion: no transition', transition);
  await context.close();
}

// No JavaScript: hidden, wherever the page is.
{
  const { context, page } = await visit({ viewport: sizes[0], javaScriptEnabled: false });
  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(400);
  report((await logo(page)) === HIDDEN, 'no JavaScript: stays hidden');
  await context.close();
}

// A window too short for the h1 to be on screen at first.
{
  const { context, page } = await visit({ viewport: { width: 1280, height: 70 } });
  const first = await logo(page);
  report(first === HIDDEN && (await scrollTo(page, 400)) === SHOWN, 'an h1 below the window has not gone past');
  await context.close();
}

// Other pages.
for (const path of ['/about/', '/papers/']) {
  const { context, page } = await visit({}, path);
  report((await logo(page)) === SHOWN && !(await page.locator('home-logo-reveal, [data-logo-reveal]').count()), `${path}: logo always shows`);
  await context.close();
}

// axe, at the top and scrolled.
for (const scheme of ['light', 'dark']) {
  for (const viewport of sizes) {
    const { context, page } = await visit({ viewport, colorScheme: scheme }, '/', { 'theme-preset': 'paper', 'theme-mode': scheme });
    for (const top of [0, 400]) {
      const state = await scrollTo(page, top);
      const violations = withoutAccepted((await new AxeBuilder({ page }).analyze()).violations);
      report(!violations.length && state === (top ? SHOWN : HIDDEN), `axe, paper ${scheme}, ${viewport.width}px, ${top ? 'scrolled' : 'top'}`, violations.map(({ id }) => id).join());
    }
    await context.close();
  }
}

const folder = process.argv.includes('--record') && process.argv.at(-1);
if (folder) {
  mkdirSync(folder, { recursive: true });
  for (const viewport of sizes) {
    const { context, page } = await visit({ viewport, colorScheme: 'light', recordVideo: { dir: folder, size: viewport } });
    const line = await triggerAt(page);
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    const scroll = async (distance) => {
      for (let i = 0; i < 40; i++) {
        await page.mouse.wheel(0, distance / 40);
        await page.waitForTimeout(25);
      }
      await page.waitForTimeout(600);
    };
    await page.waitForTimeout(500);
    await scroll(line + 30);
    await scroll(-line - 30);
    await context.close();
    await page.video().saveAs(join(folder, `fade-${viewport.width}.webm`));
    await page.video().delete();
  }
}

await browser.close();
close();
finish('logo reveal');
