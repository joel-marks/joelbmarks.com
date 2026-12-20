/**
 * Colour maths, run at build time and in checks, never in the browser: WCAG
 * contrast, and the hue shift that `oklch(from …)` makes in CSS.
 *
 * Colours are `{ rgb, alpha }`, with `rgb` in gamma-encoded sRGB from 0 to 1.
 * Values outside that range are colours sRGB cannot show.
 */
type Triple = [number, number, number];
export interface Colour {
  rgb: Triple;
  alpha: number;
}

const multiply = (matrix: Triple[], v: Triple) => matrix.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]) as Triple;
const each = (v: Triple, change: (value: number) => number) => v.map(change) as Triple;
const clip = (v: Triple) => each(v, (value) => Math.min(1, Math.max(0, value)));
const decode = (s: number) => Math.sign(s) * (Math.abs(s) <= 0.04045 ? Math.abs(s) / 12.92 : ((Math.abs(s) + 0.055) / 1.055) ** 2.4);
const encode = (l: number) => Math.sign(l) * (Math.abs(l) <= 0.0031308 ? Math.abs(l) * 12.92 : 1.055 * Math.abs(l) ** (1 / 2.4) - 0.055);

// OKLab, from https://bottosson.github.io/posts/oklab/
const RGB_TO_LMS: Triple[] = [
  [0.4122214708, 0.5363325363, 0.0514459929],
  [0.2119034982, 0.6806995451, 0.1073969566],
  [0.0883024619, 0.2817188376, 0.6299787005],
];
const LMS_TO_LAB: Triple[] = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
];
const LAB_TO_LMS: Triple[] = [
  [1, 0.3963377774, 0.2158037573],
  [1, -0.1055613458, -0.0638541728],
  [1, -0.0894841775, -1.291485548],
];
const LMS_TO_RGB: Triple[] = [
  [4.0767416621, -3.3077115913, 0.2309699292],
  [-1.2684380046, 2.6097574011, -0.3413193965],
  [-0.0041960863, -0.7034186147, 1.707614701],
];
// Linear sRGB to Display P3 and back, from CSS Color 4.
const RGB_TO_P3: Triple[] = [
  [0.8224619688, 0.1775380312, 0],
  [0.0331941989, 0.9668058011, 0],
  [0.0170826307, 0.0723974407, 0.9105199286],
];
const P3_TO_RGB: Triple[] = [
  [1.2249401763, -0.2249401763, 0],
  [-0.0420569547, 1.0420569547, 0],
  [-0.0196375546, -0.0786360456, 1.0982736001],
];

/** Reads 6- or 8-digit hex. */
export function parse(hex: string): Colour {
  const [r, g, b, alpha = 1] = hex.slice(1).match(/../g)!.map((pair) => parseInt(pair, 16) / 255);
  return { rgb: [r!, g!, b!], alpha };
}

export function toOklch({ rgb }: Colour) {
  const [l, a, b] = multiply(LMS_TO_LAB, each(multiply(RGB_TO_LMS, each(rgb, decode)), Math.cbrt));
  return { l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

/** `oklch(from colour l c calc(h + degrees))`, before any clipping. */
export function shiftHue(colour: Colour, degrees: number): Colour {
  const { l, c, h } = toOklch(colour);
  const angle = ((h + degrees) * Math.PI) / 180;
  const lms = each(multiply(LAB_TO_LMS, [l, c * Math.cos(angle), c * Math.sin(angle)]), (v) => v ** 3);
  return { ...colour, rgb: each(multiply(LMS_TO_RGB, lms), encode) };
}

/**
 * What screens show. Browsers clip each channel to what the screen can do, so a
 * colour outside sRGB looks different on an sRGB and on a wide-gamut screen.
 */
export const screens = {
  srgb: (colour: Colour): Colour => ({ ...colour, rgb: clip(colour.rgb) }),
  p3: (colour: Colour): Colour => {
    const p3 = clip(multiply(RGB_TO_P3, each(colour.rgb, decode)));
    return { ...colour, rgb: each(multiply(P3_TO_RGB, p3), encode) };
  },
};

export const inSrgb = ({ rgb }: Colour) => rgb.every((value) => value > -0.0005 && value < 1.0005);

/** Lays a translucent colour over an opaque one. */
export function flatten({ rgb, alpha }: Colour, under: Colour): Colour {
  return { rgb: rgb.map((value, i) => value * alpha + under.rgb[i]! * (1 - alpha)) as Triple, alpha: 1 };
}

const luminance = ({ rgb }: Colour) => {
  const [r, g, b] = each(rgb, decode);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2.2 contrast ratio of two opaque colours. */
export function contrast(a: Colour, b: Colour): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}
