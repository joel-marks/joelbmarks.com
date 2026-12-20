/**
 * Runs inline in <head>, straight after head-script.js, so a stored tint never
 * flashes. Ships only when the tint is adjustable.
 */
(() => {
  const { key, fallback, limit, step, ranges } = JSON.parse(document.currentScript.dataset.config);
  const root = document.documentElement;
  const theme = window.siteTheme;
  const allowed = (value) => Math.abs(value) <= limit && value % step === 0;

  let chosen = fallback;
  try {
    const stored = localStorage.getItem(key);
    if (/^-?\d+$/.test(stored) && allowed(Number(stored))) chosen = Number(stored);
  } catch {
    // Storage is blocked: the default applies.
  }

  /** The reader's choice, held within what the preset allows, which may be 0 only. The choice itself is kept. */
  const current = () => {
    const [from, to] = ranges[theme.current().preset];
    return { value: Math.min(to, Math.max(from, chosen)), from, to };
  };

  const apply = () => {
    const { value } = current();
    if (value) {
      root.style.setProperty('--tint', value);
      root.dataset.tint = '';
    } else {
      delete root.dataset.tint;
      root.style.removeProperty('--tint');
    }
  };

  // First in line for both events, so later listeners see the new colours.
  document.addEventListener('themechange', apply);
  document.addEventListener('themereset', () => {
    chosen = fallback;
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing was stored.
    }
  });

  theme.tint = {
    current,
    set(value) {
      if (!allowed(value)) return;
      chosen = value;
      document.dispatchEvent(new Event('themechange'));
      try {
        localStorage.setItem(key, value);
      } catch {
        // Storage is blocked: the choice still applies to this page.
      }
    },
  };

  apply();
})();
