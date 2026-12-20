/**
 * Stylelint rule: media and container queries are mobile-first, in rem or em.
 *
 * The built-in rules cover @media only, so this covers both. It rejects `px`,
 * and every way of writing a maximum width or height.
 */
import stylelint from 'stylelint';

const ruleName = 'site/mobile-first-queries';
const messages = stylelint.utils.ruleMessages(ruleName, {
  unit: (value) => `Use rem or em, not "${value}"`,
  maximum: (value) => `Write it mobile-first with a minimum, not "${value}"`,
});

const unit = /[\d.]+(?!rem\b|em\b)[a-z]+\b/i;
const size = '(?:width|height|inline-size|block-size)';
const maximum = new RegExp(`max-${size}|${size}\\s*<|>=?\\s*${size}`, 'i');

const rule = (enabled) => (root, result) => {
  if (!enabled) return;
  root.walkAtRules(/^(?:media|container|custom-media)$/i, (node) => {
    for (const [pattern, message] of [[unit, messages.unit], [maximum, messages.maximum]]) {
      const found = pattern.exec(node.params)?.[0];
      if (found) stylelint.utils.report({ ruleName, result, node, word: found, message: message(found) });
    }
  });
};
rule.ruleName = ruleName;
rule.messages = messages;

export default stylelint.createPlugin(ruleName, rule);
