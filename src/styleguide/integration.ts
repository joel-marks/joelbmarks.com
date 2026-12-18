import type { AstroIntegration } from 'astro';

/** Adds /styleguide/ to `astro dev` only, so a build never contains it. */
export function styleguide(): AstroIntegration {
  return {
    name: 'styleguide',
    hooks: {
      'astro:config:setup'({ command, injectRoute }) {
        if (command !== 'dev') return;
        injectRoute({
          pattern: '/styleguide',
          entrypoint: new URL('./index.astro', import.meta.url),
        });
        injectRoute({
          pattern: '/styleguide/paper',
          entrypoint: new URL('./paper.astro', import.meta.url),
        });
      },
    },
  };
}
