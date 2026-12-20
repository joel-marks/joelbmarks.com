/**
 * What diagrams are painted with. Every value is made from semantic tokens, so
 * diagrams follow the preset, mode and tint.
 *
 * Fills are the accent laid over the sheet, in percent. The contrast gate tests
 * text and points on the strongest of them.
 */
export const NODE_FILL = 14;
/** In Mermaid's order: top right, top left, bottom left, bottom right. */
export const QUADRANT_FILLS = [10, 16, 13, 19] as const;

const fill = (percent: number) => `color-mix(in srgb, var(--accent) ${percent}%, var(--surface))`;

const colours = {
  text: 'var(--strong)',
  line: 'var(--accent)',
  point: 'var(--accent-text)',
  surface: 'var(--surface)',
  node: fill(NODE_FILL),
  quadrant1: fill(QUADRANT_FILLS[0]),
  quadrant2: fill(QUADRANT_FILLS[1]),
  quadrant3: fill(QUADRANT_FILLS[2]),
  quadrant4: fill(QUADRANT_FILLS[3]),
};
type Palette = Record<keyof typeof colours, string>;

/**
 * The colours in use now, as hex, which is what Mermaid can read. A token may be
 * `light-dark()` or in OKLCH, so a hidden element resolves each one, and a
 * canvas turns the result into sRGB.
 */
function readPalette(): Palette {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.hidden = true;
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  const toHex = (value: string) => {
    probe.style.color = value;
    canvas.fillStyle = getComputedStyle(probe).color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
    return `#${[r!, g!, b!].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  };
  const palette = Object.fromEntries(Object.entries(colours).map(([name, value]) => [name, toHex(value)]));
  probe.remove();
  return palette as Palette;
}

/** Mermaid's `themeVariables`, for its `base` theme. */
export function diagramTheme() {
  const { text, line, point, surface, node, quadrant1, quadrant2, quadrant3, quadrant4 } = readPalette();
  return {
    background: surface,
    primaryColor: node,
    primaryBorderColor: line,
    primaryTextColor: text,
    secondaryColor: quadrant4,
    secondaryBorderColor: line,
    secondaryTextColor: text,
    tertiaryColor: surface,
    tertiaryBorderColor: line,
    tertiaryTextColor: text,
    lineColor: line,
    textColor: text,
    noteBkgColor: node,
    noteBorderColor: line,
    noteTextColor: text,
    edgeLabelBackground: surface,

    quadrant1Fill: quadrant1,
    quadrant2Fill: quadrant2,
    quadrant3Fill: quadrant3,
    quadrant4Fill: quadrant4,
    quadrant1TextFill: text,
    quadrant2TextFill: text,
    quadrant3TextFill: text,
    quadrant4TextFill: text,
    quadrantPointFill: point,
    quadrantPointTextFill: text,
    quadrantTitleFill: text,
    quadrantXAxisTextFill: text,
    quadrantYAxisTextFill: text,
  };
}
