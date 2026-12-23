# Home logo reveal

On the home page the `h1` is the site's name, so the logo in the header is hidden. Once the `h1` has scrolled away under the sticky header, and the page has moved a further 48px, the logo fades in. Scrolling back past the same point fades it out, so the two never show together. Other pages always show the logo.

- Opacity only, 200ms, ease-out. The logo keeps its space, so nothing moves.
- While hidden, the logo has `visibility: hidden`, `aria-hidden="true"` and `tabindex="-1"`. When shown it has none of them.
- With `prefers-reduced-motion: reduce` it switches at once.
- Without JavaScript it stays hidden.

## Files

| File | Role |
| --- | --- |
| `src/components/chrome/HomeLogoReveal.astro` | The whole pattern: script, CSS and settings. No imports, no theme tokens. |
| `src/components/chrome/SiteHeader.astro` | Uses it: marks the logo on `/` and adds the component. |
| `src/components/chrome/BackToTop.astro` | Moves focus to the first link in the header, and passes over a logo marked `data-logo-reveal`. |
| `scripts/verify-logo-reveal.mjs` | Browser checks: `npm run verify:logo-reveal`. Optional when porting. |

## Settings

| Prop | Here | Meaning |
| --- | --- | --- |
| `trigger` | `h1` | Selector for the heading to watch. The first match is used. |
| `logo` | `[data-logo-reveal]` | Selector for the logo link. The first match is used. |
| `distance` | `48` | Scroll after the heading is out of view, in CSS pixels. |

The fade's length is `0.2s` in the component's CSS, in three places.

## How it works

An `IntersectionObserver` watches the heading. The heading goes out of view at the header's lower edge, not at the top of the window, so the observer's top margin is `-(header height - distance)`: with a 61px header and 48px, `-13px`. The component finds the header by going up from the logo to the first `sticky` or `fixed` element, and a `ResizeObserver` resets the margin if its height changes. There are no scroll listeners and no timers.

The CSS follows `aria-hidden` on the logo, so there is one state to keep. On the way out, `visibility` waits for the fade to end.

## Porting it to another Astro site

1. Check that the header is `position: sticky` or `fixed`, at the top of the window. If it scrolls away, the component does nothing.
2. Copy `HomeLogoReveal.astro`.
3. In the header, mark the logo on the home page:

   ```astro
   ---
   import HomeLogoReveal from './HomeLogoReveal.astro';

   const isHome = Astro.url.pathname === '/';
   ---

   <a
     class="logo"
     href="/"
     data-logo-reveal={isHome ? '' : undefined}
     aria-hidden={isHome ? 'true' : undefined}
     tabindex={isHome ? -1 : undefined}
   >Site name</a>

   {isHome && <HomeLogoReveal trigger="h1" logo="[data-logo-reveal]" distance={48} />}
   ```

   All three attributes must be in the HTML. Use `undefined`, not `false`, on other pages: Astro writes `false` out for `data-` attributes, and the selector would match. The CSS needs `data-logo-reveal` even if `logo` is another selector.
4. Remove any other rule that hides the logo or sets its `transition`, `opacity` or `visibility`.
5. If the site has a `base` path, compare `Astro.url.pathname` with that instead of `/`.
6. If a script moves focus to the header, make it pass over `[data-logo-reveal]`, which may be about to hide.
7. Check that the home page is long enough. It must scroll by the heading's lower edge, less the header's height, plus `distance`. If the window is so tall that the page scrolls less than that, the logo stays hidden.
