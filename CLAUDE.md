# joelbmarks.com

## Purpose
Joel's website, built with Astro. It replaced a Hugo site in December 2026; the `hugo-final` tag keeps the old one.

## Rules
1. Work on branches, open PRs with `gh`, and never merge without Joel's approval in chat. A merge to `main` deploys the site.
2. `docs/migration/` is the record of the migration. The rules below are the current ones.
3. Read https://opensendform.com/osf-integration.md before touching the form.

## Locked stack and decisions
Full plan: `docs/migration/02-plan.md`. Verification sources are in its section 7.

### Principle
The final repo is idiomatic, standard Astro. Carry over no Hugo structure, naming, workarounds or nomenclature (no "shortcodes", "partials", "params", "sections", PaperMod class names or Hugo-era URL patterns).

### Stack
- **Build and hosting:** Astro 7 latest stable, static output, GitHub Pages via a GitHub Actions workflow, custom domain joelbmarks.com (`public/CNAME`). npm with a committed lockfile. Node 26 (`.nvmrc` and `engines`); 22.x is untested.
- **Licensing:** free and open-source only.
- **JavaScript:** no framework. Interactivity is small vanilla custom elements that respect `prefers-reduced-motion`.
- **Styling:** Tailwind v4, CSS-first config, default palette removed. Only semantic tokens are exposed as CSS variables. No raw hex in components.
- **Third parties:** no runtime requests except openSendForm (which loads Cloudflare Turnstile) in the contact form on the home page, which connects only when someone clicks or focuses the form (`data-osf-load="focus"`). No CDNs.
- **Contact form:** the embed code of openSendForm, with its inline script unchanged. Before changing the form, read https://opensendform.com/osf-integration.md, and never write a custom loader.
- **Fonts:** self-hosted via Astro's fonts API. Raleway (logo), Inter (UI and headings), Source Serif 4 (body), on papers too.
- **Content:** content collections with Zod schemas; MDX where components are needed; GFM on.
- **Markdown:** Astro's default Sätteri processor, which does not run remark or rehype plugins. Heading anchors are a small local Sätteri plugin.
- **Code highlighting:** Shiki. **Contents list:** built from `render()` headings (depth 2-3), no library.
- **Diagrams:** Mermaid from npm, pinned to exactly 12.4.1. Mermaid 13 moves the hand-drawn look into a plugin; that upgrade is a separate future task, so do not bump it here.
- **Icons:** Phosphor via `phosphor-astro`. No hand-drawn SVG icons.
- **Out of scope:** maths, search, taxonomies.

### Decisions
1. **URLs.** Astro defaults. Pages: `/about/`, `/papers/`, `/papers/<slug>/`, `/demos/`, `/demos/<slug>/`, `/privacy/`. `/contact/` only redirects to `/#contact`; it is `noindex` and not in the sitemap. No pagination stubs. `@astrojs/sitemap` at its default path, with `robots.txt` pointing to it. Joel resubmits to Search Console.
2. **RSS.** One feed at `/rss.xml` (papers and demos only) via `@astrojs/rss`.
3. **Internal pages.** Drop `/markdown/` and `/theme/`. `/styleguide/` exists in dev only and renders every component and preset.
4. **Nav and footer.** Footer: nav links, Contact, Privacy, LinkedIn, GitHub (github.com/joel-marks), © {current year}, "Built with Astro". The nav also gets LinkedIn and GitHub icon links.
5. **SEO.** `description` is required (build fails if missing). Canonical URLs, OG/Twitter meta, `lang="en-GB"`, theme-color per mode. JSON-LD: Person on home and about (sameAs LinkedIn and GitHub), ScholarlyArticle on papers, nothing elsewhere. Site-wide `og:image`: 1200x630 Playwright screenshot of the home page top, default preset, light mode.
6. **Copy.** Meta descriptions (155 characters or fewer) and 404 copy are approved as written in section 6 of the plan. New copy needs Joel's approval.
7. **404.** A designed, on-brand page with a link home.
8. **Content cleanup.** Delete the struck-through sentence at line 86 of the paper ("These lenses are also where the supporting articles live.").
9. **Mermaid behaviour.** Client-side, hand-drawn look, fixed `handDrawnSeed`. Re-renders on theme change, with colours from the semantic tokens. Loaded only on pages with diagrams. Every diagram has a text alternative approved by Joel (in the paper's `<Diagram alt>`).
10. **PDFs.** Regenerated after build with Playwright to `/papers/<slug>.pdf`, papers only. Wait for ALL diagrams. Always Paper preset, light mode, print stylesheet. No old PDFs carried over.
11. **Publishing.** Future-dated papers are excluded from the build; a daily scheduled run publishes them. GitHub disables scheduled workflows in public repos after 60 days without activity.
12. **Clean break.** No compatibility with old localStorage keys or markup.
13. **Reading aids.** No access keys. Keep hover heading anchors, the copy-code button, the paper contents list (rail on wide screens, drawer below), scroll-spy and back-to-top.
14. **Contact and privacy.** The form is on the home page at `/#contact`, linked in the nav and footer. `/privacy/` is linked in the footer; its text is approved by Joel.

### Theming
- Self-contained module in `src/theming/`, so it can lift into the shared template later.
- Three tiers: primitives → semantic tokens → component tokens.
- Presets at launch: Paper (the starting preset, light and dark), Default (neutral, light and dark), GitHub (light and dark), GitHub Dimmed (dark only), Monokai (dark only), Monokai Dimmed (dark only, from VS Code's MIT theme), High Contrast (light and dark, from `@primer/primitives`).
- Preset, mode (light/dark/system) and tint switch through `data-` attributes on `<html>`, are stored in localStorage, and are applied by an inline head script so the wrong theme never flashes.
- Every setting has a default and can be locked or adjustable. Locked settings ship no UI or code. The mode button needs an adjustable mode; the panel needs an adjustable preset or tint.
- Tint: an optional hue shift, 0 ("Off") by default, in CSS `oklch(from …)`. At 0 nothing is transformed. Otherwise two lists in `tint.ts` apply: `TINTED_TOKENS` turn, and `NEUTRAL_TOKENS` (headings, nav text, borders, header rule, markers, hovered borders, control icons) keep their Off lightness and take the turned accent's hue, with chroma capped by `TINT_CHROMA` (0.03; a preset can override it with `tintChroma`). The gate fails the build if one moves more than 0.03 OKLCH L. Never moved: page and surface backgrounds, body text, status, callout and code colours. Each preset's range is measured by the gate (`npm run tint:ranges`), not chosen; under 60° in all (`TINT_MINIMUM`), the slider is disabled and says "Accent tint isn't available for <preset>." Today that is GitHub, GitHub Dimmed and Monokai Dimmed. A tint locked at another angle is built as plain colours.
- "Copy site config" is development only. The workflow for a new site is in `src/theming/README.md`.
- `#b5743f` is the Paper dark accent for borders, rules and diagram lines only. It fails AA as text, so links use `accent-text` (`#cc8d58`).
- Contrast gate: WCAG AA over every preset and mode; any failure fails the build. Code token colours are enforced in Paper and Default and reported elsewhere. No APCA (the `apca-w3` licence is not open source).
- Monokai uses Shiki's MIT theme only. Take nothing from Monokai Pro.
- Paper light's code theme is an adjusted Gruvbox Light (MIT), vendored in `src/theming/shiki/` with its licence and list of changes.
- Default's code themes are adjusted Min Light and Min Dark (MIT), vendored the same way.
- Monokai Dimmed's code theme is vendored in `src/theming/shiki/` with its licence, because Shiki does not bundle it.
