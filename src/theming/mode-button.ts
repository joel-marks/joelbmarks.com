import { modeNote, nextMode, theme, watchTheme } from './theme-state';

class ModeButton extends HTMLElement {
  connectedCallback() {
    const button = this.querySelector('button')!;
    const note = this.querySelector<HTMLElement>('[popover]')!;
    const status = this.querySelector('[role="status"]')!;

    watchTheme((state) => {
      const reason = modeNote(state);
      const label = `Colour mode: ${state.onlyMode ?? state.mode}. ${reason || `Switch to ${nextMode(state.mode)}.`}`;
      button.setAttribute('aria-label', label);
      button.title = label;
      // Not `disabled`, which would hide the reason from keyboards and touch.
      button.setAttribute('aria-disabled', String(Boolean(reason)));
      note.textContent = reason;
      status.textContent = '';
    });

    button.addEventListener('click', () => {
      const state = theme.current();
      if (state.onlyMode) {
        note.showPopover();
        status.textContent = note.textContent;
        return;
      }
      const mode = nextMode(state.mode);
      theme.set('mode', mode);
      status.textContent = `Colour mode: ${mode}`;
    });
  }
}

if (!customElements.get('mode-button')) customElements.define('mode-button', ModeButton);
