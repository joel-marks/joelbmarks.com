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

interface SiteTheme {
  readonly modes: readonly Mode[];
  current(): ThemeState;
  set(name: 'preset' | 'mode', value: string): void;
  reset(): void;
}

declare global {
  interface Window {
    /** Set up by head-script.js. */
    siteTheme: SiteTheme;
  }
}

export const theme = window.siteTheme;

/** Calls `update` now and after every change, whichever control made it. */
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
