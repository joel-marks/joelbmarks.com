/**
 * Runs inline in <head>, before first paint, so a stored theme never flashes.
 * Also holds the theme's state for the rest of the page: controls reach it
 * through theme-state.ts. Stored values are used only if this site allows them.
 */
(() => {
  const config = JSON.parse(document.currentScript.dataset.config);
  const root = document.documentElement;

  const read = (name) => {
    const { key, options, fallback } = config[name];
    if (!key) return fallback;
    try {
      const stored = localStorage.getItem(key);
      return options.includes(stored) ? stored : fallback;
    } catch {
      return fallback;
    }
  };

  const state = { preset: read('preset'), mode: read('mode') };

  /** The reader's choices, and what the preset makes of them. */
  const current = () => {
    const { label, colours } = config.presets[state.preset];
    const modes = Object.keys(colours);
    return { ...state, presetLabel: label, onlyMode: modes.length === 1 ? modes[0] : undefined };
  };

  const apply = () => {
    const { preset, mode, onlyMode } = current();
    const shown = onlyMode ?? mode;
    root.dataset.theme = preset;
    if (shown === 'system') delete root.dataset.mode;
    else root.dataset.mode = shown;

    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      meta.content = config.presets[preset].colours[shown === 'system' ? meta.dataset.mode : shown];
    }
    document.dispatchEvent(new Event('themechange'));
  };

  window.siteTheme = {
    current,
    modes: config.mode.options,
    /** Applies a choice and remembers it. */
    set(name, value) {
      if (!config[name].key || !config[name].options.includes(value)) return;
      state[name] = value;
      apply();
      try {
        localStorage.setItem(config[name].key, value);
      } catch {
        // Storage is blocked: the choice still applies to this page.
      }
    },
    /** Returns to the defaults and deletes everything stored. `themereset` tells add-ons to. */
    reset() {
      for (const name of ['preset', 'mode']) {
        state[name] = config[name].fallback;
        try {
          if (config[name].key) localStorage.removeItem(config[name].key);
        } catch {
          // Nothing was stored.
        }
      }
      document.dispatchEvent(new Event('themereset'));
      apply();
    },
  };

  apply();
})();
