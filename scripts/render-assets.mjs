/**
 * Makes the files that need a browser. Run it after `astro build`.
 *
 * - dist/papers/<slug>.pdf for every built paper: A4, print styles.
 * - dist/og.png, the image shared links show: the top of the home page.
 *
 * Both use the Paper preset in light mode with the tint off. Anything missing
 * stops the build: a diagram that fails, a font, a script or a file.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser, root, serve } from './browser.mjs';

const dist = join(root, 'dist');
const site = `https://${readFileSync(join(dist, 'CNAME'), 'utf8').trim()}`;
const { origin, close } = await serve(dist);

/** Opens a built page at its public address, so that links in the PDF are real. */
async function visit(path, options) {
  const context = await browser.newContext({ colorScheme: 'light', reducedMotion: 'reduce', ...options });
  await context.addInitScript(() => {
    localStorage.setItem('theme-preset', 'paper');
    localStorage.setItem('theme-mode', 'light');
    localStorage.setItem('theme-tint', '0');
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  // Only dist/ answers. Nothing reaches the network.
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== site) {
      problems.push(`asked for ${url.href}`);
      return route.abort();
    }
    const response = await route.fetch({ url: origin + url.pathname });
    if (!response.ok()) problems.push(`${url.pathname} is missing`);
    return route.fulfill({ response });
  });
  if (options.media) await page.emulateMedia({ media: options.media });
  await page.goto(site + path, { waitUntil: 'networkidle' });

  const look = await page.evaluate(() => ({ ...document.documentElement.dataset }));
  if (look.theme !== 'paper' || look.mode !== 'light' || 'tint' in look) {
    problems.push(`the look is ${JSON.stringify(look)}, not Paper light without a tint`);
  }
  return {
    page,
    check() {
      if (problems.length) throw new Error(`${path}\n  ${problems.join('\n  ')}`);
    },
    close: () => context.close(),
  };
}

const fontsReady = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    // Astro's fallback faces name a font on the computer, which may not have it.
    const failed = [...document.fonts]
      .filter(({ family, status }) => status === 'error' && !/fallback/i.test(family))
      .map(({ family }) => family);
    if (failed.length) throw new Error(`Fonts failed: ${failed}`);
  });

async function makePdf(slug) {
  const visited = await visit(`/papers/${slug}/`, { media: 'print' });
  const { page } = visited;
  const loose = await page.locator('pre:has(> code.language-mermaid):not(diagram-view pre)').count();
  if (loose) throw new Error(`${slug}: ${loose} Mermaid block(s) outside a <Diagram>`);

  const diagrams = page.locator('diagram-view');
  const drawn = await page
    .waitForFunction(
      () => {
        const states = [...document.querySelectorAll('diagram-view')].map((view) => view.dataset.state);
        return states.every((state) => state === 'done' || state === 'failed') && { states };
      },
      undefined,
      { timeout: 60_000 },
    )
    .then((handle) => handle.jsonValue());
  const failed = drawn.states.flatMap((state, i) => (state === 'failed' ? [i + 1] : []));
  visited.check();
  if (failed.length || (await diagrams.locator('svg').count()) < drawn.states.length) {
    throw new Error(`${slug}: diagram ${failed.join(', ')} failed`);
  }
  await fontsReady(page);

  const margin = { top: '2cm', right: '2cm', bottom: '2cm', left: '2cm' };
  // `tagged` carries headings and the diagrams' text alternatives into the PDF.
  await page.pdf({ path: join(dist, `papers/${slug}.pdf`), format: 'A4', margin, printBackground: true, tagged: true, outline: true });
  console.log(`papers/${slug}.pdf: ${drawn.states.length} diagram(s)`);
  await visited.close();
}

async function makeShareImage() {
  const visited = await visit('/', { viewport: { width: 1200, height: 630 } });
  const { page } = visited;
  // No room for a scrollbar, which would cut the header's line short on Linux.
  await page.addStyleTag({ content: 'html { scrollbar-gutter: auto !important; scrollbar-width: none; }' });
  await fontsReady(page);
  await page.screenshot({ path: join(dist, 'og.png'), animations: 'disabled' });

  const tag = await page.locator('meta[property="og:image"]').getAttribute('content');
  const response = await fetch(tag.replace(site, origin));
  if (!response.ok || response.headers.get('content-type') !== 'image/png') throw new Error(`og:image ${tag} does not resolve`);
  visited.check();
  console.log(`og.png: ${tag} resolves`);
  await visited.close();
}

try {
  const papers = readdirSync(join(dist, 'papers'), { withFileTypes: true }).filter((entry) => entry.isDirectory());
  for (const { name } of papers) await makePdf(name);
  await makeShareImage();
} catch (error) {
  console.error(`\nRendering failed. ${error.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  close();
}
