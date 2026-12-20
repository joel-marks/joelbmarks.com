import type { BundledTheme, ThemeRegistrationRaw } from 'shiki';
import type { Mode, ResolvedMode, ThemeSettings } from './types.ts';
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
}

/** Each id has a matching file in `presets/`. */
export const presets = {
  paper: {
    label: 'Paper',
    code: { light: 'gruvbox-light-paper', dark: 'catppuccin-macchiato' },
  },
  default: {
    label: 'Default',
    code: { light: 'min-light-default', dark: 'min-dark-default' },
  },
  github: {
    label: 'GitHub',
    code: { light: 'github-light', dark: 'github-dark' },
  },
  'github-dimmed': {
    label: 'GitHub Dimmed',
    code: { dark: 'github-dark-dimmed' },
  },
  monokai: {
    label: 'Monokai',
    code: { dark: 'monokai' },
  },
  'monokai-dimmed': {
    label: 'Monokai Dimmed',
    code: { dark: 'monokai-dimmed' },
  },
  'high-contrast': {
    label: 'High Contrast',
    code: { light: 'github-light-high-contrast', dark: 'github-dark-high-contrast' },
  },
} as const satisfies Record<string, Preset>;

export type PresetId = keyof typeof presets;
export type SiteThemeSettings = ThemeSettings<PresetId>;

export const presetIds = Object.keys(presets) as PresetId[];
export const modeLabels: Record<Mode, string> = { light: 'Light', dark: 'Dark', system: 'System' };

export function presetModes(id: PresetId): ResolvedMode[] {
  return Object.keys(presets[id].code) as ResolvedMode[];
}

/** Type-checks settings and rejects a default that is not an allowed option. */
export function defineThemeSettings(settings: SiteThemeSettings): SiteThemeSettings {
  for (const [name, setting] of Object.entries(settings)) {
    if (!(setting.options as readonly string[]).includes(setting.default)) {
      throw new Error(`Theme setting "${name}": default "${setting.default}" is not in its options.`);
    }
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

/** Attributes for `<html>`. No `data-mode` means system. */
export function themeAttributes({ preset, mode }: SiteThemeSettings): Record<string, string> {
  return {
    'data-theme': preset.default,
    ...(mode.default === 'system' ? {} : { 'data-mode': mode.default }),
  };
}
