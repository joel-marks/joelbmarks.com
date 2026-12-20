/**
 * Contrast gate: WCAG 2.2 AA over every preset and mode.
 *
 * Text needs 4.5:1. Focus rings, icons, control borders and accent lines need
 * 3:1. Table borders need 2:1, our own rule, so that a grid can be seen. Any
 * failure exits 1 and stops the build. Syntax colours must reach 4.5:1 in Paper
 * and Default. Other presets use code themes as published, so theirs are only
 * reported.
 *
 * Then the tint: every pair again at every step of the hue shift, as an sRGB and
 * as a wide-gamut screen would show it. Each preset's safe range is the run of
 * passing steps around 0, in all its modes. It is recorded in presets.ts as
 * `tint`. A record that differs from the sweep fails. `--write` updates it.
 *
 * Last the lightness gate: a token that is neutral with the tint off must stay
 * within LIGHTNESS_TOLERANCE of that lightness at every step of the full circle,
 * which covers every range. It is measured after clipping, as screens show it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { bundledThemes } from 'shiki';
import { NODE_FILL, QUADRANT_FILLS } from '../src/lib/diagram-colours.ts';
import { contrast, flatten, parse, screens, toOklch } from '../src/theming/colour.ts';
import { customCodeThemes, presetIds, presetModes, presets, presetTintChroma } from '../src/theming/presets.ts';
import { formatTint } from '../src/theming/tint-format.ts';
import { LIGHTNESS_TOLERANCE, NEUTRAL_TOKENS, TINT_LIMIT, TINT_MINIMUM, TINT_STEP, tintedPalette, usableRange } from '../src/theming/tint.ts';
import { readTokens } from '../src/theming/tokens.ts';

const TEXT = 4.5;
const GRAPHIC = 3;
const TABLE = 2;
const ENFORCE_SYNTAX = ['paper', 'default'];
const CALLOUTS = ['note', 'info', 'tip', 'warning', 'danger'];

/** [foreground, background, minimum, what sits behind a translucent background] */
const pairs = [
  ...['bg', 'surface'].flatMap((bg) => [
    ...['fg', 'strong', 'heading', 'title', 'nav-fg', 'muted', 'accent-text'].map((fg) => [fg, bg, TEXT]),
    ...['accent', 'border-control', 'focus'].map((fg) => [fg, bg, GRAPHIC]),
    ['table-border', bg, TABLE],
    ['strong', 'quote-bg', TEXT, bg],
    // Links and italics in a quote.
    ['accent-text', 'quote-bg', TEXT, bg],
    ...CALLOUTS.flatMap((name) => [
      [`callout-${name}`, `callout-${name}-bg`, TEXT, bg],
      ['strong', `callout-${name}-bg`, TEXT, bg],
      ['heading', `callout-${name}-bg`, TEXT, bg],
      ['accent-text', `callout-${name}-bg`, TEXT, bg],
    ]),
  ]),
  ['on-accent', 'accent', TEXT],
  // Diagrams, on their strongest fill.
  ['strong', 'diagram-fill', TEXT, 'surface'],
  ['accent-text', 'diagram-fill', GRAPHIC, 'surface'],
  // Callout buttons: the page colour on the callout colour.
  ...CALLOUTS.map((name) => ['bg', `callout-${name}`, TEXT]),
  ['fg', 'code-bg', TEXT],
  ['code-fg', 'code-bg', TEXT],
  ['muted', 'code-bg', GRAPHIC],
  ['success', 'code-bg', GRAPHIC],
];

/** Every colour the pairs name, with the tint turned by `degrees`. */
function palette(tokens, degrees, chroma) {
  const colours = tintedPalette(tokens, degrees, chroma);
  return {
    ...colours,
    // Quotes in papers sit on a wash of the accent. See prose.css.
    'quote-bg': { ...colours.accent, alpha: 0.05 },
    'diagram-fill': { ...colours.accent, alpha: Math.max(NODE_FILL, ...QUADRANT_FILLS) / 100 },
  };
}

const measure = (colours) =>
  pairs.map(([fg, bg, minimum, under = 'bg']) => ({
    ratio: contrast(colours[fg], flatten(colours[bg], colours[under])),
    minimum,
    name: `${fg} on ${/^(?:callout|quote|diagram)/.test(bg) ? `${bg} over ${under}` : bg}`,
  }));

/** The worst failing pair at this angle, on any screen, or nothing. */
const worstFailure = (tokens, degrees, chroma) =>
  Object.values(screens)
    .flatMap((screen) => {
      const shown = Object.entries(palette(tokens, degrees, chroma)).map(([name, colour]) => [name, screen(colour)]);
      return measure(Object.fromEntries(shown));
    })
    .filter(({ ratio, minimum }) => ratio < minimum)
    .sort((a, b) => a.ratio / a.minimum - b.ratio / b.minimum)[0];

/** Walks from 0 one way until a mode fails. */
function reach(modes, direction, chroma) {
  for (let angle = TINT_STEP; angle <= TINT_LIMIT; angle += TINT_STEP) {
    for (const [mode, tokens] of modes) {
      const failure = worstFailure(tokens, angle * direction, chroma);
      if (!failure) continue;
      const why = `${formatTint(angle * direction)} fails in ${mode}: ${failure.name} ${failure.ratio.toFixed(2)}, needs ${failure.minimum}`;
      return { to: (angle - TINT_STEP) * direction || 0, why };
    }
  }
  return { to: TINT_LIMIT * direction };
}

/** How far each neutral's lightness moves at its worst, over every angle and screen. */
function lightnessDrift(tokens, chroma) {
  const off = tintedPalette(tokens, 0, chroma);
  return Object.keys(NEUTRAL_TOKENS).map((name) => {
    const own = toOklch(off[name]).l;
    let worst = { name, own, drift: 0, angle: 0 };
    for (let angle = -TINT_LIMIT; angle <= TINT_LIMIT; angle += TINT_STEP) {
      const colour = tintedPalette(tokens, angle, chroma)[name];
      for (const screen of Object.values(screens)) {
        const drift = toOklch(screen(colour)).l - own;
        if (Math.abs(drift) > Math.abs(worst.drift)) worst = { name, own, drift, angle };
      }
    }
    return worst;
  });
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
    .map((value) => [value, contrast(flatten(parse(value), parse(codeBg)), parse(codeBg))])
    .filter(([, ratio]) => ratio < TEXT);
}

const write = process.argv.includes('--write');
const presetsFile = new URL('../src/theming/presets.ts', import.meta.url);
let failures = 0;
let tokenNames;

for (const id of presetIds) {
  const css = readFileSync(new URL(`../src/theming/presets/${id}.css`, import.meta.url), 'utf8');
  const modes = presetModes(id).map((mode) => [mode, readTokens(css, mode)]);
  for (const [mode, tokens] of modes) {
    const names = Object.keys(tokens).sort().join();
    tokenNames ??= names;
    if (names !== tokenNames) {
      console.error(`FAIL  ${id} ${mode}: token names differ from the first preset`);
      failures++;
    }

    const results = measure(palette(tokens, 0));
    const failed = results.filter(({ ratio, minimum }) => ratio < minimum);
    for (const { name, ratio, minimum } of failed) {
      console.error(`FAIL  ${id} ${mode}: ${name}: ${ratio.toFixed(2)}, needs ${minimum}`);
    }
    failures += failed.length;
    if (!failed.length) {
      const tightest = Math.min(...results.map(({ ratio, minimum }) => ratio / minimum));
      console.log(`pass  ${id} ${mode}: ${results.length} pairs, tightest at ${tightest.toFixed(2)}x its minimum`);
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

  const chroma = presetTintChroma(id);
  const [down, up] = [reach(modes, -1, chroma), reach(modes, 1, chroma)];
  const range = `[${down.to}, ${up.to}]`;
  const recorded = `[${presets[id].tint.join(', ')}]`;
  const limits = [down.why, up.why].filter(Boolean).join('; ') || 'full circle';
  if (range !== recorded && write) {
    const source = readFileSync(presetsFile, 'utf8');
    const field = new RegExp(`(\\n  '?${id}'?: \\{[^}]*?\\{[^}]*\\}[^}]*?tint: )\\[[^\\]]*\\]`);
    if (!field.test(source)) throw new Error(`No tint field for ${id} in presets.ts`);
    writeFileSync(presetsFile, source.replace(field, (_, start) => start + range));
  } else if (range !== recorded) {
    failures++;
    console.error(`FAIL  ${id} tint: presets.ts records ${recorded}, the sweep gives ${range}. Run npm run tint:ranges`);
  }
  const short = usableRange([down.to, up.to]).some(Boolean) ? '' : `. Under ${TINT_MINIMUM}° in all, so it has no tint`;
  console.log(`tint  ${id}: ${formatTint(down.to)} to ${formatTint(up.to)} (${limits})${short}`);

  for (const [mode, tokens] of modes) {
    const drifts = lightnessDrift(tokens, chroma).sort((a, b) => Math.abs(b.drift) - Math.abs(a.drift));
    const tell = ({ name, own, drift, angle }) => `${name} at ${formatTint(angle)}: L ${own.toFixed(3)} to ${(own + drift).toFixed(3)}`;
    const jumps = drifts.filter(({ drift }) => Math.abs(drift) > LIGHTNESS_TOLERANCE);
    for (const jump of jumps) console.error(`FAIL  ${id} ${mode} lightness: ${tell(jump)}, may move ${LIGHTNESS_TOLERANCE}`);
    failures += jumps.length;
    if (!jumps.length) {
      const most = drifts[0].drift ? `, most ${drifts[0].drift.toFixed(3)} (${tell(drifts[0])})` : '';
      console.log(`light ${id} ${mode}: ${drifts.length} neutrals keep their lightness, chroma ${chroma}${most}`);
    }
  }
}

if (failures) {
  console.error(`\nContrast gate failed: ${failures} problem${failures === 1 ? '' : 's'}.`);
  process.exit(1);
}
console.log('\nContrast gate passed.');
