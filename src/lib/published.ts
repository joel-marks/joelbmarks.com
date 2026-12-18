/**
 * The only way to read papers and demos.
 *
 * An entry dated in the future shows in `astro dev` and is left out of a
 * production build, so it gets no page, list entry, feed item or sitemap entry.
 * A scheduled build publishes it once its date arrives.
 */
import { getCollection, type CollectionEntry } from 'astro:content';

type Published = 'papers' | 'demos';

const isLive = (entry: CollectionEntry<Published>) =>
  import.meta.env.DEV || entry.data.published.getTime() <= Date.now();

/** Newest first. */
export async function getPublished<Name extends Published>(name: Name): Promise<CollectionEntry<Name>[]> {
  const entries = (await getCollection(name)) as CollectionEntry<Name>[];
  return entries
    .filter((entry) => isLive(entry))
    .sort((a, b) => b.data.published.getTime() - a.data.published.getTime());
}
