/** Fails on any literal colour outside src/theming/presets/. Use a semantic token instead.
 *  `oklch(from …)` is allowed: it changes a colour it is given, and names none. So is one built from variables.
 *  openSendForm's inline script is skipped, because it must stay exactly as they wrote it. */
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = globSync(['src/**/*.{astro,css,ts,js,mjs,mdx}', 'astro.config.mjs'], { cwd: root }).filter(
  (file) => !file.startsWith('src/theming/presets/'),
);
if (!files.length) {
  console.error(`Raw colour check found no files to check in ${root}`);
  process.exit(1);
}
const literal = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\((?!from\b|\$\{)/gi;

/** Blanks the script but keeps its line breaks, so line numbers stay right. */
const starter = /<script is:inline>\n\/\/ openSendForm starter:[\s\S]*?<\/script>/g;
const ours = (text) => text.replace(starter, (script) => script.replace(/[^\n]/g, ''));

const found = files.flatMap((file) =>
  ours(readFileSync(`${root}/${file}`, 'utf8'))
    .split('\n')
    .flatMap((line, i) => [...line.matchAll(literal)].map(([match]) => `${file}:${i + 1}  ${match}`)),
);

if (found.length) {
  console.error(`Literal colours outside src/theming/presets/:\n${found.join('\n')}`);
  process.exit(1);
}
console.log(`Raw colour check passed (${files.length} files).`);
