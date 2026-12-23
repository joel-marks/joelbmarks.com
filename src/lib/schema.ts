/** Structured data (schema.org JSON-LD) for the pages that have it. */
import { SITE_LANG, SITE_NAME, socialLinks } from '../data/site';

const context = 'https://schema.org';

/** Joel, for the home and about pages. */
export function person(site: URL, image?: string) {
  return {
    '@context': context,
    '@type': 'Person',
    name: SITE_NAME,
    alternateName: 'Joel Marks',
    url: site.href,
    ...(image && { image: new URL(image, site).href }),
    sameAs: socialLinks.map(({ href }) => href),
  };
}

interface PaperData {
  title: string;
  subtitle: string;
  description: string;
  author: string;
  published: Date;
  updated?: Date;
  version: string;
}

/** A paper. `url` is its own page. */
export function scholarlyArticle(paper: PaperData, url: URL, site: URL) {
  return {
    '@context': context,
    '@type': 'ScholarlyArticle',
    headline: paper.title,
    alternativeHeadline: paper.subtitle,
    description: paper.description,
    author: { '@type': 'Person', name: paper.author, url: site.href },
    datePublished: paper.published.toISOString().slice(0, 10),
    dateModified: (paper.updated ?? paper.published).toISOString().slice(0, 10),
    version: paper.version,
    inLanguage: SITE_LANG,
    url: url.href,
    mainEntityOfPage: url.href,
    isAccessibleForFree: true,
  };
}
