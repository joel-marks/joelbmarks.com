import { defineThemeSettings, presetIds } from '../theming/presets.ts';

export const SITE_NAME = 'Joel B. Marks';
export const SITE_LANG = 'en-GB';

/** `THEME_LOCKED=true npm run build` builds the site as if both settings were locked. */
const policy = process.env.THEME_LOCKED === 'true' ? 'locked' : 'adjustable';

export const themeSettings = defineThemeSettings({
  preset: { default: 'paper', options: presetIds, policy },
  mode: { default: 'system', options: ['light', 'dark', 'system'], policy },
});
