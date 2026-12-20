/** Every preset's tokens, for Astro components. Node scripts read the files with tokens.ts. */
import type { PresetId } from './presets.ts';
import { presetModes } from './presets.ts';
import { readTokens } from './tokens.ts';
import type { ResolvedMode } from './types.ts';

const sources = import.meta.glob<string>('./presets/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export function presetTokens(id: PresetId): Partial<Record<ResolvedMode, Record<string, string>>> {
  return Object.fromEntries(presetModes(id).map((mode) => [mode, readTokens(sources[`./presets/${id}.css`]!, mode)]));
}
