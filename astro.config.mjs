// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import { satteri, satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';
import tailwindcss from '@tailwindcss/vite';
import { themeSettings } from './src/data/site.ts';
import { headingAnchors } from './src/lib/heading-anchors.ts';
import { taskListLabels } from './src/lib/task-lists.ts';
import { styleguide } from './src/styleguide/integration.ts';
import { shikiThemes } from './src/theming/presets.ts';

const sans = ['ui-sans-serif', 'system-ui', 'sans-serif'];

// `build.format` and `trailingSlash` stay at Astro's defaults, which give /about/ style URLs.
export default defineConfig({
  site: 'https://joelbmarks.com',

  // Downloaded at build time and served from this origin.
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'Raleway',
      cssVariable: '--font-raleway',
      weights: [300],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: sans,
    },
    {
      provider: fontProviders.google(),
      name: 'Inter',
      cssVariable: '--font-inter',
      weights: ['200 700'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: sans,
    },
    {
      provider: fontProviders.google(),
      name: 'Source Serif 4',
      cssVariable: '--font-source-serif',
      weights: ['400 700'],
      styles: ['normal', 'italic'],
      subsets: ['latin'],
      fallbacks: ['Georgia', 'serif'],
    },
  ],

  integrations: [styleguide()],

  markdown: {
    // Anchors need IDs, and Astro adds its own only after these plugins.
    processor: satteri({ hastPlugins: [satteriHeadingIdsPlugin(), headingAnchors, taskListLabels] }),
    shikiConfig: {
      themes: shikiThemes(themeSettings),
      // No inline default: each preset picks its own pair in CSS.
      defaultColor: false,
      wrap: true,
    },
  },

  vite: { plugins: [tailwindcss()] },
});
