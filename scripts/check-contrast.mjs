/**
 * Contrast gate: WCAG 2.2 AA over every preset and mode.
 *
 * Text needs 4.5:1. Focus rings, icons, control borders and accent lines need
 * 3:1. Table borders need 2:1, our own rule, so that a grid can be seen. Any
 * failure exits 1 and stops the build. Syntax colours must reach 4.5:1 in Paper and Default.
 * Other presets use code themes as published, so theirs are only reported.
 */
import { readFileSync } from 'node:fs';
import { bundledThemes } from 'shiki';
import { customCodeThemes, presetIds, presetModes, presets } from '../src/theming/presets.ts';
import { readTokens } from '../src/theming/tokens.ts';

const TEXT = 4.5;
const GRAPHIC = 3;
const TABLE = 2;
const ENFORCE_SYNTAX = ['paper', 'default'];
const CALLOUTS = ['note', 'info', 'tip', 'warning', 'danger'];

/** [foreground, background, minimum, what sits behind a translucent background] */
const pairs = [
  ...['bg', 'surface'].flatMap((bg) => [
    ...['fg', 'heading', 'muted', 'accent-text'].map((fg) => [fg, bg, TEXT]),
    ...['accent', 'border-control', 'focus'].map((fg) => [fg, bg, GRAPHIC]),
    ['table-border', bg, TABLE],
    ...CALLOUTS.flatMap((name) => [
      [`callout-${name}`, `callout-${name}-bg`, TEXT, bg],
      ['heading', `callout-${name}-bg`, TEXT, bg],
      ['accent-text', `callout-${name}-bg`, TEXT, bg],
    ]),
  ]),
  ['on-accent', 'accent', TEXT],
  // Callout buttons: the page colour on the callout colour.
  ...CALLOUTS.map((name) => ['bg', `callout-${name}`, TEXT]),
  ['fg', 'code-bg', TEXT],
  ['code-fg', 'code-bg', TEXT],
  ['muted', 'code-bg', GRAPHIC],
  ['success', 'code-bg', GRAPHIC],
];

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Flattens an 8-digit hex colour onto an opaque one. */
function flatten(hex, under) {
  const alpha = hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;
  const below = channels(under);
  return channels(hex).map((value, i) => value * alpha + below[i] * (1 - alpha));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((value) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Syntax colours under 4.5:1 on this preset's code background. */
async function lowSyntaxColours(themeName, codeBg) {
  const theme = customCodeThemes[themeName] ?? (await bundledThemes[themeName]()).default;
  const colours = [
    theme.colors?.['editor.foreground'],
    ...(theme.tokenColors ?? theme.settings ?? []).map((rule) => rule.settings?.foreground),
  ]
    .map((value) => value?.toLowerCase())
    .filter((value) => /^#(?:[\da-f]{6}|[\da-f]{8})$/.test(value ?? ''));
  return [...new Set(colours)]
    .map((value) => [value, contrast(flatten(value, codeBg), channels(codeBg))])
    .filter(([, ratio]) => ratio < TEXT);
}

let failures = 0;
let tokenNames;

for (const id of presetIds) {
  const css = readFileSync(new URL(`../src/theming/presets/${id}.css`, import.meta.url), 'utf8');
  for (const mode of presetModes(id)) {
    const tokens = readTokens(css, mode);
    const names = Object.keys(tokens).sort().join();
    tokenNames ??= names;
    if (names !== tokenNames) {
      console.error(`FAIL  ${id} ${mode}: token names differ from the first preset`);
      failures++;
    }

    let lowest = Infinity;
    let failed = 0;
    for (const [fg, bg, minimum, under = 'bg'] of pairs) {
      const background = flatten(tokens[bg], tokens[under]);
      const ratio = contrast(channels(tokens[fg]), background);
      lowest = Math.min(lowest, ratio / minimum);
      if (ratio < minimum) {
        failed++;
        const place = bg.startsWith('callout') ? `${bg} over ${under}` : bg;
        console.error(`FAIL  ${id} ${mode}: ${fg} ${tokens[fg]} on ${place}: ${ratio.toFixed(2)}, needs ${minimum}`);
      }
    }
    failures += failed;
    if (!failed) {
      console.log(`pass  ${id} ${mode}: ${pairs.length} pairs, tightest at ${lowest.toFixed(2)}x its minimum`);
    }

    const low = await lowSyntaxColours(presets[id].code[mode], tokens['code-bg']);
    if (low.length) {
      const list = low.map(([value, ratio]) => `${value} ${ratio.toFixed(2)}`).join(', ');
      if (ENFORCE_SYNTAX.includes(id)) {
        failures += low.length;
        console.error(`FAIL  ${id} ${mode}: syntax colours under ${TEXT}: ${list}`);
      } else {
        console.log(`info  ${id} ${mode}: syntax colours under ${TEXT} (not enforced): ${list}`);
      }
    }
  }
}

if (failures) {
  console.error(`\nContrast gate failed: ${failures} pair${failures === 1 ? '' : 's'} below the minimum.`);
  process.exit(1);
}
console.log('\nContrast gate passed.');
