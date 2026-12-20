import { theme, watchTheme } from './theme-state';
import { formatTint } from './tint-format';

class TintSlider extends HTMLElement {
  connectedCallback() {
    const tint = theme.tint!;
    const input = this.querySelector('input')!;
    const readout = this.querySelector('[data-readout]')!;
    const scale = (name: string) => this.querySelector(`[data-scale="${name}"]`)!;

    input.addEventListener('input', () => tint.set(input.valueAsNumber));

    watchTheme(() => {
      // Each preset has its own range, so the ends and the place of 0 move.
      const { value, from, to } = tint.current();
      input.min = String(from);
      input.max = String(to);
      input.value = String(value);
      input.setAttribute('aria-valuetext', formatTint(value, ' degrees'));
      readout.textContent = formatTint(value);
      scale('start').textContent = formatTint(from);
      scale('off').textContent = from && to ? formatTint(0) : '';
      scale('end').textContent = formatTint(to);
      this.style.setProperty('--zero', String(-from / (to - from)));
    });
  }
}

if (!customElements.get('tint-slider')) customElements.define('tint-slider', TintSlider);
