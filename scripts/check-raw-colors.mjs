/** Fails on any literal colour outside src/theming/presets/. Use a semantic token instead. */
import { globSync, readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const files = globSync(['src/**/*.{astro,css,ts,js,mjs,mdx}', 'astro.config.mjs'], { cwd: root }).filter(
  (file) => !file.startsWith('src/theming/presets/'),
);
const literal = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gi;

const found = files.flatMap((file) =>
  readFileSync(`${root}/${file}`, 'utf8')
    .split('\n')
    .flatMap((line, i) => [...line.matchAll(literal)].map(([match]) => `${file}:${i + 1}  ${match}`)),
);

if (found.length) {
  console.error(`Literal colours outside src/theming/presets/:\n${found.join('\n')}`);
  process.exit(1);
}
console.log(`Raw colour check passed (${files.length} files).`);
