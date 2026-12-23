// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import { satteri, satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { themeSettings } from './src/data/site.ts';
import { noindexUrls } from './src/lib/noindex.ts';
import { headingAnchors } from './src/lib/heading-anchors.ts';
import { tableLabels } from './src/lib/table-labels.ts';
import { taskListLabels } from './src/lib/task-lists.ts';
import { styleguide } from './src/styleguide/integration.ts';
import { shikiThemes } from './src/theming/presets.ts';
import { themeControls } from './src/theming/vite-plugin.ts';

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

  integrations: [
    mdx(),
    // Writes /sitemap-index.xml. A page marked `noindex` in its front matter is left out,
    // and so is /contact/, which only redirects.
    sitemap({
      filter: (page) => {
        const { pathname } = new URL(page);
        return pathname !== '/contact/' && !noindexUrls(new URL('./src/content/pages/', import.meta.url)).has(pathname);
      },
    }),
    styleguide(),
  ],

  markdown: {
    // Anchors need IDs, and Astro adds its own only after these plugins.
    processor: satteri({ hastPlugins: [satteriHeadingIdsPlugin(), headingAnchors, tableLabels, taskListLabels] }),
    // Diagram.astro draws these.
    syntaxHighlight: { type: 'shiki', excludeLangs: ['mermaid'] },
    shikiConfig: {
      themes: shikiThemes(themeSettings),
      // No inline default: each preset picks its own pair in CSS.
      defaultColor: false,
      wrap: true,
    },
  },

  vite: { plugins: [tailwindcss(), themeControls(themeSettings)] },
});
