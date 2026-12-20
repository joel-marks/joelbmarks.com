/** Development only. See CopyConfig.astro. */
(() => {
  if (customElements.get('copy-config')) return;

  customElements.define('copy-config', class extends HTMLElement {
    connectedCallback() {
      // On the element, because a second one is connected before its button is parsed.
      this.addEventListener('click', ({ target }) => {
        if (target.closest('button')) this.copy();
      });
    }

    /** The look on screen. Locked settings, and a page with no theme script, keep their defaults. */
    snippet() {
      const { preset, mode, tint } = JSON.parse(this.dataset.settings);
      const theme = window.siteTheme;
      const now = theme?.current();
      const quote = (value) => `'${value}'`;
      const list = (values) => `[${values.map(quote).join(', ')}]`;
      const presets = 'everyPreset' in this.dataset ? 'presetIds' : list(preset.options);
      return [
        'export const themeSettings = defineThemeSettings({',
        `  preset: { default: ${quote(now?.preset ?? preset.default)}, options: ${presets}, policy: ${quote(preset.policy)} },`,
        `  mode: { default: ${quote(now?.mode ?? mode.default)}, options: ${list(mode.options)}, policy: ${quote(mode.policy)} },`,
        `  tint: { default: ${theme?.tint?.current().value ?? tint.default}, policy: ${quote(tint.policy)} },`,
        '});',
        '',
      ].join('\n');
    }

    async copy() {
      const text = this.snippet();
      const status = this.querySelector('[role="status"]');
      const shown = this.querySelector('pre');
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = 'Copied. Paste it into src/data/site.ts.';
        shown.hidden = true;
      } catch {
        // No clipboard, for example over plain http on another device.
        status.textContent = 'Could not copy. Select it here instead:';
        shown.textContent = text;
        shown.hidden = false;
      }
    }
  });
})();
