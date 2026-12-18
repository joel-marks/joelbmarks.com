/** A Sätteri plugin that gives h2–h6 a link to themselves. */
import { defineHastPlugin } from 'satteri';

/**
 * Needs heading IDs, so register Astro's `satteriHeadingIdsPlugin()` before it.
 *
 * The link has no text of its own: the `#` is drawn in prose.css. Text here
 * would end up in the headings Astro collects for the contents list. It is a
 * pointer shortcut, so it stays out of the tab order and the accessible name.
 */
export const headingAnchors = defineHastPlugin({
  name: 'heading-anchors',
  element: {
    filter: ['h2', 'h3', 'h4', 'h5', 'h6'],
    visit(node, ctx) {
      const id = node.properties?.['id'];
      // Markdown's own footnotes heading is visually hidden.
      if (typeof id !== 'string' || id === 'footnote-label') return;
      ctx.appendChild(node, {
        type: 'element',
        tagName: 'a',
        properties: { className: ['heading-anchor'], href: `#${id}`, ariaHidden: 'true', tabIndex: -1 },
        children: [],
      });
    },
  },
});
