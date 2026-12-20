/**
 * The one place controls read and change the theme.
 *
 * head-script.js holds the state, because it has to run before first paint.
 * This module gives it types, and tells every control when it changes.
 */
import type { Mode, ResolvedMode } from './types';

export interface ThemeState {
  preset: string;
  presetLabel: string;
  /** The reader's choice. It is kept, but not shown, while `onlyMode` is set. */
  mode: Mode;
  /** Set when the preset has a single mode. */
  onlyMode?: ResolvedMode;
}

/** Degrees of hue shift. 0 is off. */
interface Tint {
  /** The value in use, and how far the current preset lets it go. */
  current(): { value: number; from: number; to: number };
  set(value: number): void;
}

interface SiteTheme {
  readonly modes: readonly Mode[];
  current(): ThemeState;
  set(name: 'preset' | 'mode', value: string): void;
  reset(): void;
  /** Set up by tint-head.js, and missing when the tint is locked. */
  tint?: Tint;
}

declare global {
  interface Window {
    /** Set up by head-script.js. */
    siteTheme: SiteTheme;
  }
}

export const theme = window.siteTheme;

/**
 * Calls `update` now and after every change, whichever control made it: preset,
 * mode or tint. Anything that draws with the theme's colours can use it to redraw.
 */
export function watchTheme(update: (state: ThemeState) => void) {
  document.addEventListener('themechange', () => update(theme.current()));
  update(theme.current());
}

/** The mode after this one, in the order the site lists them. */
export function nextMode(mode: Mode): Mode {
  return theme.modes[(theme.modes.indexOf(mode) + 1) % theme.modes.length]!;
}

/** Why the mode cannot be changed, or nothing if it can. */
export function modeNote({ presetLabel, onlyMode }: ThemeState): string {
  return onlyMode ? `${presetLabel} is ${onlyMode} only.` : '';
}
