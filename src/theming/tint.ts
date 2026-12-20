/**
 * The tint: an optional hue shift of a preset's accent, and what follows it.
 *
 * At 0 it is off, `<html>` has no `data-tint`, and no rule here applies, so the
 * preset shows its own values untouched. Otherwise `--tint` holds the degrees.
 *
 * The three lists below are the whole of it. Page and surface backgrounds, body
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

/** 2. Component tokens, neutral when the tint is off, that take the turned accent. */
export const ACCENTED_TOKENS = {
  'header-rule': 'accent',
  'nav-marker': 'accent',
  'toc-marker': 'accent-text',
  'quote-rule': 'accent',
  'card-border-hover': 'accent',
  'control-icon': 'accent',
  'button-border-hover': 'accent',
} as const satisfies Record<string, (typeof TINTED_TOKENS)[number]>;

/**
 * How much of the turned accent goes into each kind of neutral, in percent.
 * A preset can set its own with `wash` in presets.ts.
 */
export const WASH = {
  'wash-heading': 35,
  'wash-nav': 25,
  'wash-border': 25,
  'wash-control': 20,
};
export type Wash = typeof WASH;

/** 3. Neutral tokens that are washed: the preset's colour each starts from, and how much it takes. */
export const WASHED_TOKENS = {
  heading: { from: 'heading', wash: 'wash-heading' },
  title: { from: 'fg', wash: 'wash-heading' },
  'nav-fg': { from: 'heading', wash: 'wash-nav' },
  border: { from: 'border', wash: 'wash-border' },
  'border-control': { from: 'border-control', wash: 'wash-control' },
} as const satisfies Record<string, { from: string; wash: keyof Wash }>;

/** Every token the tint moves by itself. Tokens that point at these follow. */
export const MOVED_TOKENS = [...TINTED_TOKENS, ...Object.keys(ACCENTED_TOKENS), ...Object.keys(WASHED_TOKENS)];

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

/**
 * The accent's hue, with lightness and chroma between the two. Keeping the
 * neutral's own hue would pull the mix through unrelated colours: cream and blue make green.
 */
const washOver = (neutral: Oklch, accent: Oklch, percent: number): Oklch => {
  const between = (a: number, b: number) => a + ((b - a) * percent) / 100;
  return { l: between(neutral.l, accent.l), c: between(neutral.c, accent.c), h: accent.h };
};

type Hexes = Record<string, string>;

/** Every token the tint moves, in one mode, at an angle other than 0. */
function tintedColours(hexes: Hexes, degrees: number, wash: Wash): Record<string, Oklch> {
  const read = (name: string) => toOklch(parse(hexes[name]!));
  const turned = Object.fromEntries(TINTED_TOKENS.map((name) => [name, turn(read(name), degrees)]));
  return {
    ...turned,
    ...Object.fromEntries(Object.entries(ACCENTED_TOKENS).map(([name, source]) => [name, turned[source]!])),
    ...Object.fromEntries(
      Object.entries(WASHED_TOKENS).map(([name, { from, wash: kind }]) => [name, washOver(read(from), turned['accent']!, wash[kind])]),
    ),
  };
}

/** All of a mode's colours with the tint applied, for the contrast gate. At 0 nothing is converted. */
export function tintedPalette(hexes: Hexes, degrees: number, wash: Wash): Record<string, Colour> {
  const own = Object.fromEntries(Object.entries(hexes).map(([name, hex]) => [name, parse(hex)]));
  if (!degrees) return { ...own, ...Object.fromEntries(Object.entries(WASHED_TOKENS).map(([name, { from }]) => [name, own[from]!])) };
  const moved = Object.entries(tintedColours(hexes, degrees, wash)).map(([name, colour]) => [name, fromOklch(colour)]);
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
 * `none` leaves a neutral without a hue, so the mix takes the accent's.
 * Screen only: print always uses the preset's own colours.
 */
export function tintCss(preset: string, tokens: Tokens, wash: Wash, target = '[data-tint]'): string {
  const scope = `:root[data-theme='${preset}']${target}`;
  const rules = declare({
    ...Object.fromEntries(Object.entries(wash).map(([name, percent]) => [name, `${percent}%`])),
    ...Object.fromEntries(
      TINTED_TOKENS.map((name) => [name, perMode(tokens, (hexes) => `oklch(from ${hexes[name]} l c calc(h + var(--tint)))`)]),
    ),
    ...Object.fromEntries(Object.entries(ACCENTED_TOKENS).map(([name, source]) => [name, `var(--${source})`])),
    ...Object.fromEntries(
      Object.entries(WASHED_TOKENS).map(([name, { from, wash: kind }]) => [
        name,
        perMode(tokens, (hexes) => `color-mix(in oklch,oklch(from ${hexes[from]} l c none),var(--accent) var(--${kind}))`),
      ]),
    ),
  });
  return `@media screen{@supports (color:oklch(from red l c h)){${scope}{${rules}}${selection(scope)}}}`;
}

/** The same colours worked out now, for a locked tint. Plain values: nothing is left to do in the browser. */
export function lockedTintCss(preset: string, tokens: Tokens, wash: Wash, degrees: number): string {
  if (!degrees) return '';
  const rules = Object.fromEntries(
    MOVED_TOKENS.map((name) => [
      name,
      perMode(tokens, (hexes) => {
        const { l, c, h } = tintedColours(hexes, degrees, wash)[name]!;
        return `oklch(${l.toFixed(6)} ${c.toFixed(6)} ${h.toFixed(4)})`;
      }),
    ]),
  );
  // The attribute is named twice to outrank the preset's own rule, which comes later.
  const scope = `:root[data-theme='${preset}'][data-theme]`;
  return `@media screen{${scope}{${declare(rules)}}${selection(scope)}}`;
}
