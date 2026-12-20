import { fileURLToPath } from 'node:url';
import type { ThemeSettings } from './types.ts';

const name = 'virtual:theme-controls';

/**
 * Provides `virtual:theme-controls`: the scripts of the controls a site shows,
 * and no others. Astro writes every script it finds to the build, rendered or
 * not, so a condition in a component would not keep a locked control out.
 */
export function themeControls({ preset, mode, tint }: ThemeSettings) {
  const free = (setting: { policy: string }) => setting.policy === 'adjustable';
  const scripts = [
    (free(preset) || free(tint)) && 'theme-settings',
    free(mode) && 'mode-button',
    free(tint) && 'tint-slider',
  ].filter(Boolean);

  return {
    name: 'theme-controls',
    resolveId: (id: string) => (id === name ? `\0${name}` : undefined),
    load: (id: string) =>
      id === `\0${name}`
        ? scripts.map((file) => `import ${JSON.stringify(fileURLToPath(new URL(`./${file}.ts`, import.meta.url)))};`).join('\n')
        : undefined,
  };
}
