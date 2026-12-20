import type { BundledTheme, ThemeRegistrationRaw } from 'shiki';
import type { Mode, ResolvedMode, ThemeSettings } from './types.ts';
import { formatTint } from './tint-format.ts';
import { TINT_CHROMA, TINT_STEP, usableRange } from './tint.ts';
import type { TintRange } from './tint.ts';
import gruvboxLightPaper from './shiki/gruvbox-light-paper.json' with { type: 'json' };
import minDarkDefault from './shiki/min-dark-default.json' with { type: 'json' };
import minLightDefault from './shiki/min-light-default.json' with { type: 'json' };
import monokaiDimmed from './shiki/monokai-dimmed.json' with { type: 'json' };

/** Code themes that Shiki does not bundle. Sources and licences are in `shiki/`. */
export const customCodeThemes = {
  // The files are VS Code themes. Shiki fills in the `settings` its type asks for.
  'gruvbox-light-paper': gruvboxLightPaper as unknown as ThemeRegistrationRaw,
  'min-light-default': minLightDefault as unknown as ThemeRegistrationRaw,
  'min-dark-default': minDarkDefault as unknown as ThemeRegistrationRaw,
  'monokai-dimmed': monokaiDimmed as unknown as ThemeRegistrationRaw,
};

type CodeTheme = BundledTheme | keyof typeof customCodeThemes;

interface Preset {
  label: string;
  /** Shiki theme for each mode. A missing mode means the preset lacks it. */
  code: Partial<Record<ResolvedMode, CodeTheme>>;
  /**
   * How far the tint may turn, in degrees either way from 0, before a pair fails
   * the contrast gate. Measured, not chosen: `npm run tint:ranges` writes it.
   * Under TINT_MINIMUM in all, the preset offers no tint.
   */
  tint: TintRange;
  /** The most chroma a neutral takes under a tint, if not TINT_CHROMA in tint.ts. */
  tintChroma?: number;
}

/** Each id has a matching file in `presets/`. */
export const presets = {
  paper: {
    label: 'Paper',
    code: { light: 'gruvbox-light-paper', dark: 'catppuccin-macchiato' },
    tint: [0, 180],
  },
  default: {
    label: 'Default',
    code: { light: 'min-light-default', dark: 'min-dark-default' },
    tint: [-180, 180],
  },
  github: {
    label: 'GitHub',
    code: { light: 'github-light-default', dark: 'github-dark-default' },
    tint: [0, 10],
  },
  'github-dimmed': {
    label: 'GitHub Dimmed',
    code: { dark: 'github-dark-dimmed' },
    tint: [-10, 0],
  },
  monokai: {
    label: 'Monokai',
    code: { dark: 'monokai' },
    tint: [-60, 180],
  },
  'monokai-dimmed': {
    label: 'Monokai Dimmed',
    code: { dark: 'monokai-dimmed' },
    tint: [-40, 0],
  },
  'high-contrast': {
    label: 'High Contrast',
    code: { light: 'github-light-high-contrast', dark: 'github-dark-high-contrast' },
    tint: [-180, 180],
  },
} as const satisfies Record<string, Preset>;

export type PresetId = keyof typeof presets;
export type SiteThemeSettings = ThemeSettings<PresetId>;

export const presetIds = Object.keys(presets) as PresetId[];
export const modeLabels: Record<Mode, string> = { light: 'Light', dark: 'Dark', system: 'System' };

export const presetTintChroma = (id: PresetId): number => (presets[id] as Preset).tintChroma ?? TINT_CHROMA;

export function presetModes(id: PresetId): ResolvedMode[] {
  return Object.keys(presets[id].code) as ResolvedMode[];
}

/** Type-checks settings and rejects a default that is not allowed. */
export function defineThemeSettings(settings: SiteThemeSettings): SiteThemeSettings {
  const { preset, mode, tint } = settings;
  for (const [name, setting] of Object.entries({ preset, mode })) {
    if (!(setting.options as readonly string[]).includes(setting.default)) {
      throw new Error(`Theme setting "${name}": default "${setting.default}" is not in its options.`);
    }
  }
  const { label, tint: measured } = presets[preset.default];
  const [from, to] = usableRange(measured);
  if (!Number.isInteger(tint.default / TINT_STEP) || tint.default < from || tint.default > to) {
    throw new Error(
      from === to
        ? `Theme setting "tint": ${label} has no tint, so the default must be 0.`
        : `Theme setting "tint": default ${tint.default} is not a multiple of ${TINT_STEP} within ${label}'s range, ${formatTint(from)} to ${formatTint(to)}.`,
    );
  }
  return settings;
}

/** Shiki `themes` for the presets a site can show, keyed by theme name. */
export function shikiThemes({
  preset,
}: SiteThemeSettings): Record<string, BundledTheme | ThemeRegistrationRaw> {
  const ids = preset.policy === 'locked' ? [preset.default] : preset.options;
  const names = ids.flatMap((id): CodeTheme[] => Object.values(presets[id].code));
  return Object.fromEntries(
    names.map((name) => [name, name in customCodeThemes ? customCodeThemes[name as keyof typeof customCodeThemes] : (name as BundledTheme)]),
  );
}

/** Attributes for `<html>`. No `data-mode` means system, and no `data-tint` means off or locked. */
export function themeAttributes({ preset, mode, tint }: SiteThemeSettings): Record<string, string> {
  return {
    'data-theme': preset.default,
    ...(mode.default === 'system' ? {} : { 'data-mode': mode.default }),
    ...(tint.policy === 'adjustable' && tint.default ? { 'data-tint': '', style: `--tint: ${tint.default}` } : {}),
  };
}
