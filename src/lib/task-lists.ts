/** A Sätteri plugin that names task-list checkboxes, which Markdown leaves unlabelled. */
import { defineHastPlugin } from 'satteri';

export const taskListLabels = defineHastPlugin({
  name: 'task-list-labels',
  element: {
    filter: ['input'],
    visit(node, ctx) {
      if (node.properties?.['type'] !== 'checkbox') return;
      ctx.setProperty(node, 'ariaLabel', node.properties['checked'] ? 'Done' : 'Not done');
    },
  },
});
