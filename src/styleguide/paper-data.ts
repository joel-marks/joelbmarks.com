import { getHeadings } from './sample-paper.mdx';

/** Invented front matter for the sample paper. */
export const samplePaper = {
  title: 'A sample paper for checking the layout',
  subtitle: 'Every element a paper can use, on one sheet.',
  author: 'Joel B. Marks',
  published: new Date('2026-01-15'),
  updated: new Date('2026-02-20'),
  version: '1.1',
  headings: getHeadings(),
  slug: 'sample',
};
