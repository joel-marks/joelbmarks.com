/**
 * What the axe checks accept.
 *
 * Joel decided on 29 December 2026 to keep openSendForm's faded Turnstile placeholder
 * and accept its contrast. Only that label is left out, and only of the contrast rule.
 */
export const withoutAccepted = (violations) =>
  violations
    .map((v) => (v.id === 'color-contrast' ? { ...v, nodes: v.nodes.filter(({ target }) => !/^\.osf-wait\b/.test(target.join())) } : v))
    .filter(({ nodes }) => nodes.length);
