# Theming

Colour presets, light and dark modes, and an optional tint, for any Astro site with Tailwind v4 or plain CSS.

## Setting up a look

1. **Choose in dev.** Run `npm run dev` and open any page, or `/styleguide/`. Pick a theme, mode and tint in **Display settings**.
2. **Copy.** Press **Copy site config**, in the same panel or at the top of `/styleguide/`. It exists in development only.
3. **Paste** it over `themeSettings` in `src/data/site.ts`. What you saw is now the default for every visitor.
4. **Set policies.** Use `'adjustable'` for anything readers may change and `'locked'` for anything they may not.
5. **Build.** `npm run build` refuses a tint that the preset has not passed the contrast gate with.

Settings must be adjustable for their controls to show, in dev too. To choose again after locking, set them back to `'adjustable'` first. If everything is locked, the button on `/styleguide/` still copies the current settings. Your own saved choices win over new defaults, so press **Reset and clear** to see what a new visitor gets.

```ts
export const themeSettings = defineThemeSettings({
  preset: { default: 'paper', options: presetIds, policy: 'adjustable' },
  mode: { default: 'system', options: ['light', 'dark', 'system'], policy: 'adjustable' },
  tint: { default: 0, policy: 'adjustable' },
});
```

## What each policy ships

| Adjustable | Controls | In the build |
|---|---|---|
| Everything | Panel and mode button | Head script, tint script and rules, both controls |
| Mode only | Mode button | Head script and the button's script |
| Preset and tint | Panel, without a mode group | Head script, tint script and rules, the panel's script |
| Nothing | None | No script and no storage |

- The panel shows only if the preset or the tint is adjustable. The mode alone has its button. Under a dark-only preset the button is disabled and says why.
- A tint locked at 0 ships nothing. Locked at any other angle, its colours are worked out in the build and shipped as plain values, with no slider, script or storage.
- If the tint is locked and the presets are not, each preset holds the tint to its own range.
- The stylesheet holds every preset. A site that will never show some can drop their imports from `index.css`.

## Adding it to a site

1. Import `index.css` from the global stylesheet.
2. In `astro.config.mjs`, add `themeControls(themeSettings)` to the Vite plugins and `shikiThemes(themeSettings)` to the Shiki config.
3. In the layout, spread `themeAttributes(themeSettings)` on `<html>`, put `<ThemeHead>` first in `<head>`, and put `<ThemeControls>` in the header.
4. Run `scripts/check-contrast.mjs` before each build.

## The tint

Readers see it as **Accent tint**. Two lists in `tint.ts` say what it moves:

| List | What happens | Tokens |
|---|---|---|
| `TINTED_TOKENS` | The hue turns | `accent`, `accent-text`, `focus` |
| `NEUTRAL_TOKENS` | Neutral when off. When on, they keep that lightness and take the turned accent's hue | `heading`, `title`, `nav-fg`, `border`, `border-control`, header rule, nav and contents markers, quote rule, hovered card and button borders, the two control icons |

Selected text also takes the accent. Never moved: page and surface backgrounds, body text, status and callout colours, and code. Text that is bold or dark but is not a heading uses `strong`, not `heading`, so it stays still.

`TINT_CHROMA` in `tint.ts`, 0.03, caps how much colour the neutrals take. It is the CSS variable `--tint-chroma`. To change it for a single preset, add `tintChroma: 0.02` to it in `presets.ts`.

The lightness gate, in `scripts/check-contrast.mjs`, fails the build if a neutral moves more than 0.03 OKLCH L (`LIGHTNESS_TOLERANCE`) from its lightness at 0. So turning the tint on never makes a line or heading jump in brightness.

At 0 no rule applies, and a preset shows exactly its own values. Print never uses the tint.

`tint` in `presets.ts` is how far each preset can go before a colour pair fails the contrast gate. After changing a preset's colours or the chroma, run `npm run tint:ranges` to measure it again. The build fails if the record is out of date. A preset with less than 60° in all (`TINT_MINIMUM`) has no tint: its slider is disabled and says so. If the chroma pushes a preset under that, reduce its `tintChroma`.

Anything drawn with theme colours, such as a diagram, can redraw with `watchTheme()` from `theme-state.ts`. It runs after every change of preset, mode or tint.

## Files

- `presets/`: one CSS file per preset. The only place with literal colours.
- `presets.ts`: the list of presets, with code themes and tint ranges.
- `head-script.js`, `tint-head.js`: run before first paint.
- `theme-state.ts`: how controls read and change the theme.
- `vite-plugin.ts`: bundles only the controls a site uses.
- `shiki/`: code themes that Shiki does not include, with licences.
