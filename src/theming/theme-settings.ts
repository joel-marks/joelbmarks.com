type SettingName = 'preset' | 'mode';

declare global {
  interface Window {
    /** Set up by head-script.js. */
    siteTheme?: {
      readonly state: Record<SettingName, string>;
      set(name: SettingName, value: string): void;
      reset(): void;
    };
  }
}

class ThemeSettingsElement extends HTMLElement {
  connectedCallback() {
    const theme = window.siteTheme;
    if (!theme) return;

    this.addEventListener('change', (event) => {
      const input = event.target as HTMLInputElement;
      const name = input.closest<HTMLElement>('[data-setting]')?.dataset['setting'];
      if (name === 'preset' || name === 'mode') theme.set(name, input.value);
      this.sync();
    });

    this.querySelector('[data-reset]')?.addEventListener('click', () => {
      theme.reset();
      this.sync();
    });

    this.sync();
  }

  /** Makes the controls match the applied theme. */
  private sync() {
    const { preset, mode } = window.siteTheme!.state;
    const chosen = this.check('preset', preset);
    const onlyMode = chosen?.dataset['onlyMode'];

    // A single-mode preset disables the mode group and shows the mode in use.
    // The reader's own choice stays in `state`, so it returns afterwards.
    this.check('mode', onlyMode ?? mode);
    const modes = this.querySelector<HTMLFieldSetElement>('[data-setting="mode"]');
    if (modes) modes.disabled = Boolean(onlyMode);

    const status = this.querySelector('[role="status"]');
    if (status) {
      const label = chosen?.closest('label')?.textContent?.trim();
      status.textContent = onlyMode ? `${label} is ${onlyMode} only.` : '';
    }
  }

  private check(name: SettingName, value: string) {
    const input = this.querySelector<HTMLInputElement>(
      `[data-setting="${name}"] input[value="${CSS.escape(value)}"]`,
    );
    if (input) input.checked = true;
    return input;
  }
}

if (!customElements.get('theme-settings')) {
  customElements.define('theme-settings', ThemeSettingsElement);
}

// Marks this file as a module, which the global declaration above needs.
export {};
