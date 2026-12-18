import type { MarkdownHeading } from 'astro';

export interface ContentsEntry extends MarkdownHeading {
  children: MarkdownHeading[];
}

/** The contents list: h2s, each with its h3s. Leaves out the footnotes heading. */
export function contentsTree(headings: MarkdownHeading[]): ContentsEntry[] {
  const tree: ContentsEntry[] = [];
  for (const heading of headings) {
    if (heading.slug === 'footnote-label') continue;
    const parent = tree.at(-1);
    if (heading.depth === 2 || (heading.depth === 3 && !parent)) tree.push({ ...heading, children: [] });
    else if (heading.depth === 3) parent!.children.push(heading);
  }
  return tree;
}
