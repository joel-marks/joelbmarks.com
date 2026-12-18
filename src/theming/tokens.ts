/** Reads a preset's tokens from its CSS, for the contrast gate and `theme-color`. */
import type { ResolvedMode } from './types.ts';

function splitTopLevel(text: string): string[] {
  const parts = [''];
  let depth = 0;
  for (const char of text) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (char === ',' && depth === 0) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
}

/** Every semantic token as a hex colour. Names starting `_` are primitives and are left out. */
export function readTokens(css: string, mode: ResolvedMode): Record<string, string> {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const declared = new Map(
    [...source.matchAll(/(?:^|[;{\s])--([\w-]+)\s*:\s*([^;}]+)/g)].map((m) => [m[1]!, m[2]!.trim()]),
  );

  const resolve = (value: string): string => {
    const call = /^(var|light-dark)\(([\s\S]*)\)$/.exec(value);
    if (!call) {
      if (/^#(?:[\da-f]{6}|[\da-f]{8})$/i.test(value)) return value.toLowerCase();
      throw new Error(`Unsupported token value "${value}". Use 6- or 8-digit hex, var() or light-dark().`);
    }
    const args = splitTopLevel(call[2]!);
    if (call[1] === 'light-dark') return resolve(args[mode === 'light' ? 0 : 1]!);
    const target = declared.get(args[0]!.slice(2));
    if (target === undefined) throw new Error(`Undefined token ${args[0]}`);
    return resolve(target);
  };

  return Object.fromEntries(
    [...declared].filter(([name]) => !name.startsWith('_')).map(([name, value]) => [name, resolve(value)]),
  );
}
