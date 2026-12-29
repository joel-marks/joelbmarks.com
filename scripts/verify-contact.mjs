/**
 * Browser checks on the contact form and the /contact/ redirect. Run `npm run build` first.
 *
 * Loads the real form service, but sends nothing: a submit request never leaves the browser.
 * `--screens <folder>` also saves the home page and its form.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { browser, finish, open, report, root, serve } from './browser.mjs';

const dist = join(root, 'dist');
const site = `https://${readFileSync(join(dist, 'CNAME'), 'utf8').trim()}`;
const { origin, close } = await serve(dist);
const flag = process.argv.indexOf('--screens');
const screens = flag > 0 && process.argv[flag + 1];
const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 800 };
const SERVICE = 'app.opensendform.com';
const TURNSTILE = 'challenges.cloudflare.com';
const SCRIPT = `https://${SERVICE}/embed/osf.js*`;
const SUBMIT = `https://${SERVICE}/v1/form/*/submit`;
const mocked = (body) => (route) => route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
/** Turnstile also loads from subdomains of its own host. */
const expected = (host) => host === SERVICE || host === TURNSTILE || host.endsWith(`.${TURNSTILE}`);

/**
 * A page, and every other host it has asked for. `live` shows the build at its public
 * address: the form service refuses any other, and starts Turnstile only once it accepts.
 */
async function visit(path, options, stored, live = false) {
  const { context, page } = await open(options, stored);
  const hosts = new Set();
  const base = live ? site : origin;
  if (live) await page.route(`${site}/**`, async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace(site, origin) }) }));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== base) hosts.add(url.host);
  });
  await page.route(SUBMIT, mocked({ ok: true }));
  await page.goto(base + path, { waitUntil: 'networkidle' });
  return { context, page, hosts };
}

const jobs = [
  // 1. The embed code reaches the page as openSendForm wrote it.
  () => {
    const source = readFileSync(join(root, 'src/components/form/ContactForm.astro'), 'utf8');
    const starter = /<script is:inline>([\s\S]*?)<\/script>/.exec(source)[1];
    const html = readFileSync(join(dist, 'index.html'), 'utf8');
    const form = /<form [^>]*data-osf-key[^>]*>/.exec(html)[0];
    report(html.includes(`<script>${starter}</script>`), 'the starter script is unchanged by the build');
    report(form.includes('data-osf-embed="3"') && form.includes('data-osf-turnstile') && form.includes('data-osf-load="focus"') && !/ (?:action|method|data-osf-contact)=/.test(form) && !html.includes('osf.js?v='),
      'the form tag waits for focus, and has no action and no version', form);
    report(/<p data-osf-notice[^>]*><small[^>]*>Joel Marks will use your details[^<]*<a href="\/privacy"[\s\S]*?<button[^>]*type="submit"[^>]*disabled/.test(html), 'the notice about personal details is in the page, above the button');
  },

  // 2. The service answers its script with a web page, as a bot check does. The visitor
  //    stays, the text stays, and the message goes out once the service is back.
  async () => {
    const { context, page } = await visit('/', { viewport: desktop }, {}, true);
    let sent = '';
    await page.route(SUBMIT, (route) => ((sent = route.request().postData()), mocked({ ok: true })(route)));
    // Without a sitekey there is no Turnstile, which a test cannot pass.
    await page.route(`https://${SERVICE}/v1/form/*/token`, mocked({ ok: true, token: 'test', min_seconds: 3 }));
    // Held until Send: once it has failed, openSendForm covers the form when the visitor moves on.
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route(SCRIPT, async (route) => { await held; await route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>One moment</title>' }); });
    let left = 0;
    page.on('framenavigated', (frame) => frame === page.mainFrame() && left++);
    await page.locator('#field-name').fill('Ada');
    await page.locator('#field-email').fill('ada@example.com');
    await page.locator('#field-message').fill('Hello');
    await page.locator('form button[type="submit"]').click();
    release();
    const panel = page.locator('.osf-over');
    const said = await panel.getByText('Your message has not been sent').waitFor({ timeout: 10_000 }).then(() => true, () => false);
    report(said && !left && (await page.locator('#field-message').inputValue()) === 'Hello', 'a blocked script: a message, the same page and the text still there');
    await page.unroute(SCRIPT);
    await panel.getByRole('button', { name: 'Try again' }).click();
    const done = await page.locator('.osf-sent').waitFor({ timeout: 15_000 }).then(() => true, () => false);
    report(done && !left && new URLSearchParams(sent).get('message') === 'Hello', 'Try again sends the message without a reload');
    await context.close();
  },

  // 3. The script loads on the first entry, however it is made, and the cursor stays.
  ...[
    ['keyboard', { viewport: desktop }, async (page) => {
      for (let i = 0; i < 40 && !(await page.evaluate(() => document.activeElement.id === 'field-name')); i++) await page.keyboard.press('Tab');
    }],
    ['click', { viewport: desktop }, (page) => page.locator('#field-name').click()],
    ['touch', { viewport: phone, hasTouch: true, isMobile: true }, (page) => page.locator('#field-name').tap()],
  ].map(([name, options, enter]) => async () => {
    const { context, page, hosts } = await visit('/', options, {}, true);
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(1000);
    report(!hosts.size, `${name}: nothing from another company on load or scroll`, [...hosts].join());
    await enter(page);
    await page.waitForSelector('.osf-bar .osf-cf', { state: 'attached', timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(3000);
    report(hosts.has(SERVICE) && hosts.has(TURNSTILE) && [...hosts].every(expected), `${name}: a field with focus loads the form service and Turnstile`, [...hosts].join(', '));
    await page.keyboard.type('Ada');
    report((await page.locator('#field-name').inputValue()) === 'Ada', `${name}: the cursor stays in the field`);
    await context.close();
  }),

  // 4. The box for Turnstile holds its place from the start, in the site's mode and not
  //    the system's. A script that never loads covers the empty form.
  ...[
    ['light', 'dark', 'paper', 'light'],
    ['dark', 'light', 'paper', 'dark'],
    ['a dark-only preset', 'light', 'monokai', 'dark', 'light'],
  ].map(([name, colorScheme, preset, theme, mode = theme]) => async () => {
    const { context, page, hosts } = await visit('/', { viewport: desktop, colorScheme }, { 'theme-preset': preset, 'theme-mode': mode }, true);
    const box = await page.locator('.osf-cf').evaluate((el) => {
      const { width, height } = el.getBoundingClientRect();
      return `${width}x${height} ${getComputedStyle(el).backgroundColor}`;
    });
    const set = await page.locator('form[data-osf-embed]').getAttribute('data-osf-theme');
    report(set === theme && box === "300x65 rgba(0, 0, 0, 0)" && !hosts.size, `${name}: the Turnstile box follows the site's mode`, `${set}, ${box}`);
    await context.close();
  }),
  async () => {
    const { context, page } = await visit('/', { viewport: desktop }, {}, true);
    await page.route(SCRIPT, (route) => route.abort());
    await page.locator('#field-name').click();
    const said = await page.locator('.osf-over').getByText('This form is not available right now', { exact: true }).waitFor({ timeout: 10_000 }).then(() => true, () => false);
    report(said && (await page.locator('#field-name').evaluate((el) => !!el.closest('[inert]'))), 'a blocked script before typing: a message covers the form');
    await context.close();
  },

  // 5. /contact/.
  async () => {
    const { context, page } = await visit('/contact/', { viewport: desktop });
    await page.waitForURL(`${origin}/#contact`, { timeout: 5000 }).catch(() => {});
    const top = await page.locator('#contact').evaluate((el) => el.getBoundingClientRect().top).catch(() => NaN);
    report(page.url() === `${origin}/#contact` && top >= 0 && top < desktop.height, '/contact/ goes to the form', `${page.url()}, ${Math.round(top)}px from the top`);
    await context.close();

    const still = await open();
    await still.page.route(`${origin}/`, (route) => route.abort());
    await still.page.route(`${origin}/contact/`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(/<meta http-equiv="refresh"[^>]*>/, '') });
    });
    await still.page.goto(`${origin}/contact/`);
    const link = await still.page.locator('a[href="/#contact"]').isVisible();
    const robots = await still.page.locator('meta[name="robots"]').getAttribute('content');
    const { violations } = await new AxeBuilder({ page: still.page }).analyze();
    const listed = readFileSync(join(dist, 'sitemap-0.xml'), 'utf8').includes('/contact/');
    report(link && robots === 'noindex' && !listed && !violations.length, '/contact/ has a link, is noindex, is not in the sitemap and passes axe', violations.map(({ id }) => id).join());
    await still.context.close();
  },

  // 6. Arriving at the form: the h1 has gone, so the logo shows.
  ...[phone, desktop, { width: 1280, height: 1100 }].map((viewport) => async () => {
    const { context, page } = await visit('/#contact', { viewport });
    await page.waitForTimeout(1200);
    const { gone, header, top, shown } = await page.evaluate(() => {
      const logo = document.querySelector('.logo');
      const header = document.querySelector('sticky-header').getBoundingClientRect().bottom;
      const { opacity, visibility } = getComputedStyle(logo);
      return {
        header,
        gone: document.querySelector('h1').getBoundingClientRect().bottom <= header,
        top: document.querySelector('#contact-heading').getBoundingClientRect().top,
        shown: opacity === '1' && visibility === 'visible' && !logo.hasAttribute('aria-hidden'),
      };
    });
    report(gone && shown && top >= header, `/#contact at ${viewport.width}x${viewport.height}: logo shows, heading clear of the header`, `heading at ${Math.round(top)}px`);
    await context.close();
  }),

  // 7. The mobile menu closes on a link to the same page.
  async () => {
    const { context, page } = await visit('/', { viewport: phone, reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Menu' }).click();
    const menu = page.locator('#mobile-menu');
    const opened = await menu.isVisible();
    await menu.getByRole('link', { name: 'Contact' }).click();
    await page.waitForTimeout(400);
    const top = await page.locator('#contact').evaluate((el) => el.getBoundingClientRect().top);
    report(opened && !(await menu.isVisible()) && top >= 0 && top < phone.height, 'Contact in the mobile menu closes it and shows the form', `${Math.round(top)}px from the top`);
    await context.close();
  },

  // 8. axe on the home page, thin h2 included, with screenshots.
  ...['light', 'dark'].flatMap((mode) => [phone, desktop].map((viewport) => async () => {
    const { context, page } = await visit('/', { viewport, colorScheme: mode, reducedMotion: 'reduce' }, { 'theme-preset': 'paper', 'theme-mode': mode });
    const results = await new AxeBuilder({ page }).analyze();
    // Joel decided on 29 December 2026 to keep openSendForm's faded Turnstile placeholder
    // and accept its contrast. Only that label is left out, and only of the contrast rule.
    const violations = results.violations
      .map((v) => (v.id === 'color-contrast' ? { ...v, nodes: v.nodes.filter(({ target }) => !target.join().startsWith('.osf-wait')) } : v))
      .filter(({ nodes }) => nodes.length);
    const weight = await page.locator('#contact-heading').evaluate((el) => getComputedStyle(el).fontWeight);
    const rows = await page.evaluate(() => new Set(['name', 'email'].map((id) => document.getElementById(`field-${id}`).getBoundingClientRect().top)).size);
    report(!violations.length && weight === '200' && rows === (viewport === phone ? 2 : 1), `axe, h2 weight and field rows, paper ${mode}, ${viewport.width}px`, violations.map(({ id }) => id).join());
    if (screens) {
      mkdirSync(screens, { recursive: true });
      await page.screenshot({ path: join(screens, `top-${viewport.width}-paper-${mode}.png`) });
      await page.evaluate(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' }));
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(screens, `contact-${viewport.width}-paper-${mode}.png`) });
    }
    await context.close();
  })),
];
for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map((job) => job()));

await browser.close();
close();
finish('contact');
