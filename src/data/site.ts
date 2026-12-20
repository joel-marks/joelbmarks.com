import { defineThemeSettings, presetIds } from '../theming/presets.ts';

export const SITE_NAME = 'Joel B. Marks';
export const SITE_LANG = 'en-GB';

export interface NavLink {
  label: string;
  href: string;
}

export const navLinks: NavLink[] = [
  { label: 'About', href: '/about/' },
  { label: 'Papers', href: '/papers/' },
  { label: 'AI Use Demos', href: '/demos/' },
  { label: 'Contact', href: '/contact/' },
];

/** Linked from the footer only. */
export const legalLinks: NavLink[] = [{ label: 'Privacy', href: '/privacy/' }];

export const socialLinks = [
  { label: 'LinkedIn', href: 'https://linkedin.com/in/joelbmarks', icon: 'linkedin' },
  { label: 'GitHub', href: 'https://github.com/joel-marks', icon: 'github' },
] as const satisfies (NavLink & { icon: string })[];

/** OpenSendForm. The key is a public form identifier, not a secret. */
export const contactForm = {
  key: 'osf_d7b2510289b0db9d3e986600e3964451',
  serviceUrl: 'https://app.opensendform.com',
  scriptVersion: '0.2.1',
};

/** For testing: `THEME_LOCKED=preset,mode npm run build` builds with those settings locked. */
const locked = (process.env.THEME_LOCKED ?? '').split(',');
const policy = (name: string) => (locked.includes(name) ? 'locked' : 'adjustable');

export const themeSettings = defineThemeSettings({
  preset: { default: 'paper', options: presetIds, policy: policy('preset') },
  mode: { default: 'system', options: ['light', 'dark', 'system'], policy: policy('mode') },
});
