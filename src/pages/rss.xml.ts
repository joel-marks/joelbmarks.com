import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE_NAME } from '../data/site';
import { getPublished } from '../lib/published';

/** One feed for papers and demos, newest first. */
export async function GET(context: APIContext) {
  const items = [
    ...(await getPublished('papers')).map((entry) => ({ entry, folder: 'papers' })),
    ...(await getPublished('demos')).map((entry) => ({ entry, folder: 'demos' })),
  ].sort((a, b) => b.entry.data.published.getTime() - a.entry.data.published.getTime());

  return rss({
    title: SITE_NAME,
    description: 'Papers and AI use demos by Joel B. Marks.',
    site: context.site!,
    items: items.map(({ entry, folder }) => ({
      title: entry.data.title,
      description: entry.data.description,
      pubDate: entry.data.published,
      link: `/${folder}/${entry.id}/`,
    })),
  });
}
