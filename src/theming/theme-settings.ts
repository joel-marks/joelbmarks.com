import { modeNote, theme, watchTheme } from './theme-state';

class ThemeSettingsElement extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', (event) => {
      const input = event.target as HTMLInputElement;
      const name = input.closest<HTMLElement>('[data-setting]')?.dataset['setting'];
      if (name === 'preset' || name === 'mode') theme.set(name, input.value);
    });
    this.querySelector('[data-reset]')?.addEventListener('click', () => theme.reset());

    const modes = this.querySelector<HTMLFieldSetElement>('[data-setting="mode"]');
    const status = this.querySelector('[data-mode-note]');

    watchTheme((state) => {
      // A single-mode preset disables the mode group and shows the mode in use.
      this.check('preset', state.preset);
      this.check('mode', state.onlyMode ?? state.mode);
      if (modes) modes.disabled = Boolean(state.onlyMode);
      if (status) status.textContent = modeNote(state);
    });
  }

  private check(name: string, value: string) {
    const input = this.querySelector<HTMLInputElement>(
      `[data-setting="${name}"] input[value="${CSS.escape(value)}"]`,
    );
    if (input) input.checked = true;
  }
}

if (!customElements.get('theme-settings')) {
  customElements.define('theme-settings', ThemeSettingsElement);
}
