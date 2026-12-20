/**
 * The tint: an optional hue shift of a preset's accent, and what follows it.
 *
 * At 0 it is off, `<html>` has no `data-tint`, and no rule here applies, so the
 * preset shows its own values untouched. Otherwise `--tint` holds the degrees.
 *
 * The two lists below are the whole of it. Page and surface backgrounds, body
 * text, status colours and code colours must never be in them.
 */
import { fromOklch, parse, toOklch } from './colour.ts';
import type { Colour, Oklch } from './colour.ts';
import type { ResolvedMode } from './types.ts';

/**
 * 1. Semantic tokens whose hue turns. Links use `accent-text`, and the wash
 * behind quotes in papers is mixed from `accent`, so both follow.
 */
export const TINTED_TOKENS = ['accent', 'accent-text', 'focus'] as const;

/**
 * 2. Tokens that are neutral when the tint is off, and the preset's colour each
 * one has then. Under a tint each keeps that colour's lightness, so nothing
 * jumps, and takes the turned accent's hue with a little chroma.
 */
export const NEUTRAL_TOKENS = {
  heading: 'heading',
  title: 'fg',
  'nav-fg': 'heading',
  border: 'border',
  'border-control': 'border-control',
  'header-rule': 'border',
  'nav-marker': 'heading',
  'toc-marker': 'heading',
  'quote-rule': 'fg',
  'card-border-hover': 'border-control',
  'control-icon': 'heading',
  'button-border-hover': 'strong',
} as const;

/**
 * The most chroma a neutral takes from the accent, in OKLCH: `--tint-chroma`.
 * A preset can set its own with `tintChroma` in presets.ts. Screens cannot show
 * much chroma near black and white, and clipping it moves the lightness. More
 * chroma also costs contrast: above 0.03, control borders shorten Paper's range.
 */
export const TINT_CHROMA = 0.03;

/** How far a neutral's lightness may move under a tint, in OKLCH L. The gate enforces it. */
export const LIGHTNESS_TOLERANCE = 0.03;

/** Every token the tint moves by itself. Tokens that point at these follow. */
export const MOVED_TOKENS = [...TINTED_TOKENS, ...Object.keys(NEUTRAL_TOKENS)];

/** Degrees. The contrast gate tests every step, so only these are allowed. */
export const TINT_STEP = 10;
export const TINT_LIMIT = 180;

/** A preset that can turn less than this in all has no tint: the slider would do too little. */
export const TINT_MINIMUM = 60;

export type TintRange = readonly [from: number, to: number];

/** The range a reader gets, which is nothing if the measured one is too short. */
export const usableRange = ([from, to]: TintRange): TintRange => (to - from < TINT_MINIMUM ? [0, 0] : [from, to]);

/** The tint held within a preset's range. tint-head.js does the same in the browser. */
export const holdTint = (degrees: number, range: TintRange) => {
  const [from, to] = usableRange(range);
  return Math.min(to, Math.max(from, degrees));
};

const turn = (colour: Oklch, degrees: number): Oklch => ({ ...colour, h: (colour.h + degrees + 360) % 360 });

type Hexes = Record<string, string>;

/** Every token the tint moves, in one mode, at an angle other than 0. */
function tintedColours(hexes: Hexes, degrees: number, chroma: number): Record<string, Oklch> {
  const read = (name: string) => toOklch(parse(hexes[name]!));
  const { c, h } = turn(read('accent'), degrees);
  return {
    ...Object.fromEntries(TINTED_TOKENS.map((name) => [name, turn(read(name), degrees)])),
    ...Object.fromEntries(Object.entries(NEUTRAL_TOKENS).map(([name, from]) => [name, { l: read(from).l, c: Math.min(c, chroma), h }])),
  };
}

/** All of a mode's colours with the tint applied, for the gates. At 0 nothing is converted. */
export function tintedPalette(hexes: Hexes, degrees: number, chroma: number): Record<string, Colour> {
  const own = Object.fromEntries(Object.entries(hexes).map(([name, hex]) => [name, parse(hex)]));
  if (!degrees) return { ...own, ...Object.fromEntries(Object.entries(NEUTRAL_TOKENS).map(([name, from]) => [name, own[from]!])) };
  const moved = Object.entries(tintedColours(hexes, degrees, chroma)).map(([name, colour]) => [name, fromOklch(colour)]);
  return { ...own, ...Object.fromEntries(moved) };
}

type Tokens = Partial<Record<ResolvedMode, Hexes>>;

/** One value for each mode the preset has. */
const perMode = (tokens: Tokens, value: (hexes: Hexes) => string) => {
  const values = [tokens.light, tokens.dark].flatMap((mode) => (mode ? [value(mode)] : []));
  return values.length === 2 ? `light-dark(${values.join()})` : values[0]!;
};

const declare = (values: Record<string, string>) =>
  Object.entries(values)
    .map(([name, value]) => `--${name}:${value}`)
    .join(';');

/** Selected text wears the accent. With the tint off, the browser's own colours stay. */
const selection = (scope: string) => `${scope} ::selection{background:var(--accent);color:var(--on-accent)}`;

/**
 * The rules that tint one preset in the browser. They restate each colour from
 * the preset's own value, because a custom property cannot be made from itself.
 * The accent's hue and chroma are written as numbers, because relative colour
 * syntax reads channels from one colour only, and that is the neutral.
 * Screen only: print always uses the preset's own colours.
 */
export function tintCss(preset: string, tokens: Tokens, chroma: number, target = '[data-tint]'): string {
  const scope = `:root[data-theme='${preset}']${target}`;
  const neutral = (hexes: Hexes, from: string) => {
    const { c, h } = toOklch(parse(hexes['accent']!));
    return `oklch(from ${hexes[from]} l min(${c.toFixed(4)},var(--tint-chroma)) calc(${h.toFixed(2)} + var(--tint)))`;
  };
  const rules = declare({
    'tint-chroma': String(chroma),
    ...Object.fromEntries(
      TINTED_TOKENS.map((name) => [name, perMode(tokens, (hexes) => `oklch(from ${hexes[name]} l c calc(h + var(--tint)))`)]),
    ),
    ...Object.fromEntries(Object.entries(NEUTRAL_TOKENS).map(([name, from]) => [name, perMode(tokens, (hexes) => neutral(hexes, from))])),
  });
  return `@media screen{@supports (color:oklch(from red l c h)){${scope}{${rules}}${selection(scope)}}}`;
}

/** The same colours worked out now, for a locked tint. Plain values: nothing is left to do in the browser. */
export function lockedTintCss(preset: string, tokens: Tokens, chroma: number, degrees: number): string {
  if (!degrees) return '';
  const rules = Object.fromEntries(
    MOVED_TOKENS.map((name) => [
      name,
      perMode(tokens, (hexes) => {
        const { l, c, h } = tintedColours(hexes, degrees, chroma)[name]!;
        return `oklch(${l.toFixed(6)} ${c.toFixed(6)} ${h.toFixed(4)})`;
      }),
    ]),
  );
  // The attribute is named twice to outrank the preset's own rule, which comes later.
  const scope = `:root[data-theme='${preset}'][data-theme]`;
  return `@media screen{${scope}{${declare(rules)}}${selection(scope)}}`;
}
