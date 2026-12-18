/** `system` follows the operating system and needs no JavaScript. */
export type Mode = 'light' | 'dark' | 'system';
export type ResolvedMode = Exclude<Mode, 'system'>;

export interface Setting<T extends string> {
  /** What a first-time reader sees, and what "Reset and clear" returns to. */
  default: T;
  /** What a reader may choose from. Must include `default`. */
  options: readonly T[];
  /** `locked` renders no control, and the default always applies. */
  policy: 'locked' | 'adjustable';
}

export interface ThemeSettings<P extends string = string> {
  preset: Setting<P>;
  mode: Setting<Mode>;
}
