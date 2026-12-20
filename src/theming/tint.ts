/**
 * The tint: an optional hue shift of a preset's accent colours.
 *
 * At 0 it is off, `<html>` has no `data-tint`, and no rule here applies, so the
 * preset shows its own values untouched. Otherwise `--tint` holds the degrees.
 */
import { parse, toOklch } from './colour.ts';
import type { ResolvedMode } from './types.ts';

/**
 * The tokens that shift. Links use `accent-text`, and the wash behind quotes in
 * papers is mixed from `accent`, so both follow. Page and text neutrals, status
 * colours and code colours must never be listed.
 */
export const TINTED_TOKENS = ['accent', 'accent-text', 'focus'] as const;

/** Degrees. The contrast gate tests every step, so only these are allowed. */
export const TINT_STEP = 10;
export const TINT_LIMIT = 180;

/** The tint held within a preset's range. tint-head.js does the same in the browser. */
export const holdTint = (degrees: number, [from, to]: readonly [number, number]) =>
  Math.min(to, Math.max(from, degrees));

type Tokens = Partial<Record<ResolvedMode, Record<string, string>>>;

/** One declaration for each tinted token, with a side for each mode the preset has. */
const declarations = (tokens: Tokens, shift: (hex: string) => string) =>
  TINTED_TOKENS.map((name) => {
    const values = [tokens.light, tokens.dark].flatMap((mode) => (mode ? [shift(mode[name]!)] : []));
    return `--${name}:${values.length === 2 ? `light-dark(${values.join()})` : values[0]}`;
  }).join(';');

/**
 * The rule that shifts one preset in the browser. It restates each colour from
 * the preset's own value, because a custom property cannot be made from itself.
 * Screen only: print always uses the preset's own colours.
 */
export function tintCss(preset: string, tokens: Tokens, target = '[data-tint]'): string {
  const rules = declarations(tokens, (hex) => `oklch(from ${hex} l c calc(h + var(--tint)))`);
  return `@media screen{@supports (color:oklch(from red l c h)){:root[data-theme='${preset}']${target}{${rules}}}}`;
}

/** The same colours worked out now, for a locked tint. Plain values: nothing is left to do in the browser. */
export function lockedTintCss(preset: string, tokens: Tokens, degrees: number): string {
  if (!degrees) return '';
  const rules = declarations(tokens, (hex) => {
    const { l, c, h } = toOklch(parse(hex));
    return `oklch(${l.toFixed(6)} ${c.toFixed(6)} ${((h + degrees + 360) % 360).toFixed(4)})`;
  });
  // The attribute is named twice to outrank the preset's own rule, which comes later.
  return `@media screen{:root[data-theme='${preset}'][data-theme]{${rules}}}`;
}
