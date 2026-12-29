/**
 * Fixed sizes that stylelint cannot see: icon sizes and utility classes in
 * markup, which must be in rem or em.
 *
 * `--list` prints every px value left in the styles, for review.
 */
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = globSync('src/**/*.{astro,css,mdx,ts,js}', { cwd: root }).sort();
if (!files.length) {
  console.error(`Size check found no files to check in ${root}`);
  process.exit(1);
}
const blank = (text) => text.replace(/[^\n]/g, ' ');
const lines = (source, pattern) =>
  source.split('\n').flatMap((line, i) => (pattern.test(line) ? [[i + 1, line.trim()]] : []));

const fixed = /\b(?:width|height|size)=(?:"[\d.]+(?:px)?"|\{[\d.]+\})|\[[^\]\s]*\dpx[^\]\s]*\]|style=.*\dpx/;
const found = [];
const left = [];

for (const file of files) {
  const source = readFileSync(`${root}/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, blank);
  if (/\.(?:astro|mdx)$/.test(file)) {
    const markup = source.replace(/<style[\s\S]*?<\/style>/g, blank);
    found.push(...lines(markup, fixed).map(([line, text]) => `${file}:${line}  ${text}`));
  }
  left.push(...lines(source, /\dpx\b|\}px\b/).map(([line, text]) => `${file}:${line}  ${text}`));
}

if (process.argv.includes('--list')) console.log(left.join('\n'));
if (found.length) {
  console.error(`Fixed sizes in markup. Use rem or em:\n${found.join('\n')}`);
  process.exit(1);
}
console.log(`Size check passed (${files.length} files).`);
