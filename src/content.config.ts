import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/** Required on everything: it becomes the meta description, so the build fails without it. */
const description = z.string().min(1).max(155);

const pages = defineCollection({
  loader: glob({ pattern: '*.mdx', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    description,
    /** The page's h1, when it differs from `title`. */
    heading: z.string().optional(),
    /** A short line under the name, on the home page. */
    tagline: z.string().optional(),
    /** Keeps the page out of search engines and the sitemap. */
    noindex: z.boolean().default(false),
  }),
});

const papers = defineCollection({
  loader: glob({ pattern: '*.mdx', base: './src/content/papers' }),
  schema: z.object({
    title: z.string(),
    subtitle: z.string(),
    description,
    /** Shown on cards. Falls back to `description`. */
    summary: z.string().optional(),
    author: z.string().default('Joel B. Marks'),
    published: z.coerce.date(),
    updated: z.coerce.date().optional(),
    version: z.string(),
  }),
});

const demos = defineCollection({
  loader: glob({ pattern: '*.mdx', base: './src/content/demos' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    description,
    summary: z.string().optional(),
    published: z.coerce.date(),
    updated: z.coerce.date().optional(),
    /** Shown at the top of the demo's page. */
    image: image().optional(),
    /** The same picture for dark mode. Without it, `image` shows in both modes. */
    imageDark: image().optional(),
    /** Describes both versions. */
    imageAlt: z.string().optional(),
  }),
});

export const collections = { pages, papers, demos };
