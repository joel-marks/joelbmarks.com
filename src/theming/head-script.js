/**
 * Runs inline in <head>, before first paint, so a stored theme never flashes.
 * Also exposes the one function that applies a theme, for <theme-settings>.
 * Stored values are used only if this site allows them.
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

  const apply = () => {
    root.dataset.theme = state.preset;
    if (state.mode === 'system') delete root.dataset.mode;
    else root.dataset.mode = state.mode;

    const colours = config.themeColours[state.preset];
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      const mode = state.mode === 'system' ? meta.dataset.mode : state.mode;
      meta.content = colours[mode] ?? Object.values(colours)[0];
    }
  };

  window.siteTheme = {
    state,
    /** Applies a choice and remembers it. */
    set(name, value) {
      if (!config[name].options.includes(value)) return;
      state[name] = value;
      apply();
      try {
        localStorage.setItem(config[name].key, value);
      } catch {
        // Storage is blocked: the choice still applies to this page.
      }
    },
    /** Returns to the defaults and deletes everything stored. */
    reset() {
      for (const name of ['preset', 'mode']) {
        state[name] = config[name].fallback;
        try {
          if (config[name].key) localStorage.removeItem(config[name].key);
        } catch {
          // Nothing was stored.
        }
      }
      apply();
    },
  };

  apply();
})();
