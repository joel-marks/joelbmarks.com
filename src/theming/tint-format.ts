/** "Off", "+40°" or "−40°". `unit` can spell out the degrees for speech. */
export function formatTint(degrees: number, unit = '°'): string {
  if (!degrees) return 'Off';
  return `${degrees > 0 ? '+' : '−'}${Math.abs(degrees)}${unit}`;
}
