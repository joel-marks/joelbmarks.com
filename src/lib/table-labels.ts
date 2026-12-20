/**
 * A Sätteri plugin that prepares tables for narrow screens, where prose.css
 * stacks each row. Every cell gets its column's heading, to show beside the
 * value, and explicit roles keep the table a table for screen readers.
 */
import { defineHastPlugin } from 'satteri';

type Parent = { children?: readonly unknown[] };
type Element = Parent & { tagName: string };

const elements = (node: unknown) =>
  ((node as Parent).children ?? []).filter((child): child is Element => 'tagName' in (child as object));
const text = (node: unknown): string =>
  'value' in (node as object)
    ? String((node as { value: unknown }).value)
    : ((node as Parent).children ?? []).map(text).join('');

export const tableLabels = defineHastPlugin({
  name: 'table-labels',
  element: {
    filter: ['table'],
    visit(table, ctx) {
      type Node = Parameters<typeof ctx.setProperty>[0];
      const role = (node: unknown, name: string) => ctx.setProperty(node as Node, 'role', name);

      role(table, 'table');
      const groups = elements(table);
      const rows = groups.flatMap(elements);
      const labels = elements(rows[0]).map((cell) => text(cell).trim());
      for (const group of groups) role(group, 'rowgroup');
      for (const row of rows) {
        role(row, 'row');
        elements(row).forEach((cell, i) => {
          role(cell, cell.tagName === 'th' ? 'columnheader' : 'cell');
          if (cell.tagName === 'td') ctx.setProperty(cell as unknown as Node, 'dataLabel', labels[i] ?? '');
        });
      }
    },
  },
});
