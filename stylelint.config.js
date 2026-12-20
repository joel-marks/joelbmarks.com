/**
 * Sizing rules: text and layout grow with the reader's font size.
 *
 * `px` is for 1px and 2px lines, focus ring offsets and shadows. Nothing else.
 */
const borders = '/^border(?!.*(?:radius|spacing))/';
const message = (text) => ({ message: text, severity: 'error' });

/** @type {import('stylelint').Config} */
export default {
  plugins: ['./scripts/stylelint-queries.mjs'],
  overrides: [{ files: ['**/*.astro'], customSyntax: 'postcss-html' }],
  reportNeedlessDisables: true,
  rules: {
    'site/mobile-first-queries': true,

    'unit-disallowed-list': [
      ['px', 'pt', 'pc', 'in', 'mm', 'Q', 'cm'],
      {
        ignoreProperties: {
          px: [borders, '/^outline/', 'box-shadow'],
          // The print margin in @page, which is measured on paper.
          cm: ['margin'],
        },
        ...message('Use rem or em. px is only for hairlines, focus rings and shadows'),
      },
    ],
    'declaration-property-value-disallowed-list': [
      {
        [borders]: [/(?<![\d.])(?![12]px)[\d.]+px/],
        '/^outline/': [/(?<![\d.])(?![12]px)[\d.]+px/],
        // Viewport units only inside a clamp() with rem at both ends.
        '/^(?:font-size|--text-.+)$/': [/^(?!clamp\([\d.]+rem,.+,\s*[\d.]+rem\)$).*v(?:w|h|i|b|min|max)\b/],
        font: [
          /\/\s*[\d.]+[a-z%]/i,
          /[\d.]+(?:px|em|%)(?=\s*\/|\s)/,
          /^(?!.*clamp\([\d.]+rem,[^)]+,\s*[\d.]+rem\)).*\dv(?:w|h|i|b|min|max)\b/,
        ],
      },
      message('Text: rem, fluid only as clamp() between rem bounds, unitless line height. Lines: 1px or 2px'),
    ],
    'declaration-property-unit-allowed-list': [
      {
        '/^(?:font-size|--text-.+)$/': ['rem', 'vw'],
        'line-height': [],
        '/^--measure-/': ['ch'],
      },
      message('Font sizes are in rem, line heights have no unit, and reading measure is in ch'),
    ],
  },
};
