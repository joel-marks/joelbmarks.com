# Phase 2 plan: joelbmarks.com, Hugo to Astro

**Status:** approved by Joel on 2026-12-18, with the amendments folded in below. The binding rules are in `CLAUDE.md`. Build work starts at Phase 3, on Joel's go-ahead.

## Accepted changes to the original brief

1. **Heading anchors.** Astro 7 renders Markdown with Sätteri, which does not run rehype plugins. A small local Sätteri plugin replaces `rehype-autolink-headings`. Astro adds heading IDs after user plugins, so the config must register its heading-ID plugin before ours.
2. **Dark accent `#b5743f` fails WCAG AA as text:** 4.40:1 on the page, 3.56 on cards, 3.08 on code (AA needs 4.5). Keep it for borders, rules and diagram lines, and add an `accent-text` token, `#cc8d58`, for links (5.97 on the page, 4.84 on cards). Inline code uses `fg`.
3. **Mermaid: pin 12.4.1, not 13.0.0.** Version 13 came out on 16 December 2026, changes the API and moves the hand-drawn look into a separate plugin. Upgrading is a separate future task.
4. **Contrast check: WCAG only.** The `apca-w3` package has a "Limited W3 License", which doesn't fit your open-source-only rule. WCAG maths is a few lines of our own code.
5. **Monokai is dark only.** Shiki's `monokai` theme is MIT. The official light variants belong to Monokai Pro, which is proprietary, so we take nothing from it.
6. **GitHub presets.** Two presets cover your three themes: "GitHub" (Light and Dark) and "GitHub Dimmed" (Light and Dimmed). Light/dark/system then works in both. *Changed in Phase 5c: GitHub Dimmed is dark only, because its light half repeated GitHub Light.*

## 1. Target repo structure

- `astro.config.mjs`, `package.json`, `package-lock.json`, `tsconfig.json`, `.github/workflows/deploy.yml`
- `public/`: `CNAME`, `robots.txt`, favicons
- `src/content.config.ts`; `src/content/{pages,papers,demos}/*.mdx`
- `src/data/site.ts`: site name, nav, social links, theme settings
- `src/layouts/`: `BaseLayout`, `PageLayout`, `PaperLayout`
- `src/components/{chrome,content,paper,form,seo}/`
- `src/theming/`: self-contained module (section 4)
- `src/lib/`: `published.ts` (date filter), `headings.ts` (contents tree), `heading-anchors.ts`
- `src/styles/`: `global.css`, `prose.css`, `print.css`, `contact-form.css`
- `src/pages/`: `index`, `about`, `contact`, `privacy`, `404`, `papers/index`, `papers/[slug]`, `demos/index`, `demos/[slug]`, `rss.xml.ts`
- `src/styleguide/`: the dev-only page, added as a route by a small integration only under `astro dev`, so production never contains it
- `scripts/`: `check-contrast.mjs`, `render-assets.mjs` (PDFs and OG image)

## 2. Content model

- **`pages`** (home, about, contact, privacy, papers intro, demos intro): `title`, `description`, optional `heading`, `noindex` (default false).
- **`papers`**: `title`, `subtitle`, `description`, optional `summary`, `author` (default Joel B. Marks), `published`, optional `updated`, `version`.
- **`demos`**: `title`, `description`, optional `summary`, `published`, optional `updated`.
- `description` is required, 1–155 characters, so a missing or overlong one fails the build. Cards show `summary`, or `description` if there is none.
- Field mapping: `date` → `published`; `lastmod` → `updated`; `robotsNoIndex` and `sitemap.disable` → `noindex`; `menu.main` → nav list in `site.ts`.
- Dropped: `url` (the file path decides it) and `draft` (the date decides it).
- `published.ts` is the only way pages, lists and RSS read papers and demos. Future-dated entries show in dev and are left out of production, so they get no page, PDF, feed item or sitemap entry.

## 3. Components

**Old feature → new component**
- Button → `Button` (default and small, optional icon, new-tab option); info box → `Callout` (five variants); spacer → removed, spacing comes from CSS
- Contact form → `ContactForm` and `FormField`; list cards → `EntryCard`; icons → `phosphor-astro`
- Paper sheet → `PaperLayout`, `PaperMeta`, `PdfLink`; contents list → `TableOfContents` (rail from 1536px, drawer below, scroll-spy)
- Mermaid fences → the same fence inside a `<Diagram>` component with a text alternative. Its script ships only where it is used.
- Copy button → `CopyCode`; theme toggle → `ThemeSettings`; head tags → `Seo` and `JsonLd`; header and footer → `SiteHeader`, `SiteFooter` (the footer also links Contact and Privacy)

**Reused from `ss_refindyourway` and `ss_homepage`**
- `StickyHeader`: keep the measured header height for anchor offsets; drop the contact bar and its hide-on-scroll logic. This makes your header sticky, which it isn't today.
- `BackToTop`: keep the behaviour, reduced-motion handling and focus return; swap the CSS-drawn arrow for a Phosphor icon.
- `ContactForm`, `FormField`, `osf.css`: reuse nearly whole, with visible labels and your two fields (email, message).
- `clamp()` type scale and `--measure-reading` (65–68ch): keep the method, refit to your sizes (body 18px, H1 up to 44px).
- Pill `Button`: keep the link/button logic; shape becomes a radius token, set to your current 8px.
- Also worth taking: `MobileNav`, the skip link and the base deploy workflow.

## 4. Theming system (`src/theming/`)

- **Tiers.** Primitives are raw colours, private to each preset file. Semantic tokens: `bg`, `surface`, `fg`, `heading`, `muted`, `accent`, `accent-text`, `on-accent`, `border`, `table-border`, `focus`, plus `code-*` and `callout-*`. Component tokens, such as `--button-bg`, point only at semantic ones.
- **Tailwind.** `--color-*: initial` removes the default palette, then `@theme inline` exposes semantic tokens only. A check fails on raw hex outside `presets/`.
- **Presets at launch.**
  - Paper: light and dark. The site starts with it.
  - Default (added in Phase 5c): light and dark. White or near-black pages, true greys and one quiet blue accent.
  - GitHub: light and dark. Primer's `light` and `dark`.
  - GitHub Dimmed: dark only. Primer's `dark-dimmed`.
  - Monokai: dark only.
  - Monokai Dimmed (added in Phase 4): dark only. From VS Code's `theme-monokai-dimmed`, which is MIT.
  - High Contrast: light and dark, from the `light-high-contrast` and `dark-high-contrast` themes in `@primer/primitives`. Its text and accent pairs all measure at least 7:1 on page and card backgrounds.
- **Preset files.** One CSS file each under `[data-theme="…"]`, with values written as `light-dark(light, dark)`, or plain values if the preset is dark only. Paper light is today's cream palette; Paper dark is today's dark palette plus the new `accent-text`.
- **Mode.** `data-mode="light|dark"` sets `color-scheme`; no attribute means system. System mode therefore works without JavaScript.
- **No flash.** A small inline head script applies the stored preset and mode before first paint. Stored values are checked against the allowed list.
- **Settings.** Preset, mode and tint each have a default value and a policy of `locked` or `adjustable`. Preset and mode also list their allowed options. A locked setting renders no control. If all are locked, the site ships no button, panel, head script or storage, which suits Tony Reeves' site.
- **Controls.** The mode button shows only if the mode is adjustable. The panel shows only if the preset or the tint is, never for the mode alone. `vite-plugin.ts` bundles only the scripts of the controls in use.
- **Tint (added in Phase 5c).** A hue shift in degrees, 0 being "Off", made in CSS with `oklch(from …)` and one property, `--tint`. At 0 no rule applies.
  - Three lists in `tint.ts` say what moves (extended in Phase 5d). `TINTED_TOKENS` turn: `accent`, `accent-text` and `focus`. `ACCENTED_TOKENS` are neutral when off and take the turned accent: header rule, nav and contents markers, quote rule, hovered borders, control icons. `WASHED_TOKENS` are mixed with it in OKLCH, taking its hue: headings 35%, nav text 25%, borders 25%, control borders 20%.
  - Changed in Sprint 8, after launch: the last two lists are now one, `NEUTRAL_TOKENS`. Each token keeps its Off lightness and takes the turned accent's hue, with chroma capped at 0.03, so nothing jumps in brightness. The percentages are gone.
  - Never moved: page and surface backgrounds, body text, status, callout and code colours. Emphasised text that is not a heading uses the `strong` token, so it stays still.
  - A preset with under 60° of range in all has its slider disabled, with the note "Accent tint isn't available for GitHub." (or the preset's name): GitHub, GitHub Dimmed and Monokai Dimmed.
  - The contrast gate tests every preset and mode in 10° steps, as sRGB and wide-gamut screens show them, and records each safe range as `tint` in `presets.ts`. The slider stops at that range.
  - Locked at 0 it ships nothing. Locked at another angle, the build writes the shifted colours as plain values.
- **New sites.** Choose a look in dev, press "Copy site config" (development only), paste it into `src/data/site.ts`, set the policies and build. See `src/theming/README.md`.
- **Panel.** `<theme-settings>`: labelled radio groups and the tint slider, full keyboard support, and a "Reset and clear" button that deletes the stored values.
- **Single-mode presets.** GitHub Dimmed, Monokai and Monokai Dimmed always render dark. The mode control is disabled with a note such as "GitHub Dimmed is dark only", and the reader's saved mode returns when they leave the preset.
- **Code colours.** Shiki supports any number of themes through CSS variables. Set `defaultColor: false` and let each preset select its own pair. Pairs (light / dark):
  - Paper: `gruvbox-light-paper` / `catppuccin-macchiato`. The first is Gruvbox Light Medium (MIT) with ten colours darkened to reach 4.5:1, vendored in `src/theming/shiki/`.
  - Default: `min-light-default` / `min-dark-default`. Shiki's Min Light and Min Dark (MIT) with five colours each adjusted to reach 4.5:1, vendored in `src/theming/shiki/`.
  - GitHub: `github-light-default` / `github-dark-default`, Shiki's current GitHub themes (changed in Phase 6)
  - GitHub Dimmed: `github-dark-dimmed`. Shiki has one dimmed theme, and it is already the current one
  - Monokai: `monokai`
  - Monokai Dimmed: `monokai-dimmed`. Shiki does not bundle it, so the theme file is vendored in `src/theming/shiki/`.
  - High Contrast: `github-light-high-contrast` / `github-dark-high-contrast`
- **Diagrams.** Colours are resolved from semantic tokens through a hidden element, because `light-dark()` values can't be read directly. Diagrams redraw on preset, mode, tint or system change.
  - `src/lib/diagram-colours.ts` holds the colours. Fills are 10% to 19% of the accent over the sheet. The contrast gate tests text and points on the strongest.
  - Quadrant charts are always solid: Mermaid 12.4.1 has no hand-drawn look for them. Flowcharts are hand-drawn.
  - Each drawing carries its own background, so one drawn in a dark theme can still be read if the page is printed. The PDFs are drawn in Paper light.
  - `npm run verify:diagrams` checks the colours in every look.
- **Contrast gate.** Every preset and mode: text pairs need 4.5:1; focus rings, icons and control borders need 3:1. Any failure stops the build. Table borders need 2:1, our own rule, so the grid can be seen. Syntax colours must reach 4.5:1 in Paper and Default, light and dark. In the other presets they are reported but don't fail it, because several published themes have low-contrast comments.
- **Known fixes for the gate.** Light callout titles for tip (3.08) and warning (2.98), GitHub Dimmed's link blue (4.33), and Monokai's grey (3.03) each need a small adjustment.

## 5. Build pipeline

- `npm ci` → contrast check, raw colours, stylelint, `astro check` → `astro build` → Chromium install → `render-assets.mjs` → upload → deploy.
- `render-assets.mjs` serves `dist/` locally and drives Playwright. It finds papers by reading `dist/papers/*/`.
- **PDFs:** force Paper and light before load, emulate print, wait for fonts, then wait until every `<diagram-view>` reports done. One failed diagram fails the build. Output: `dist/papers/<slug>.pdf`, A4, 2cm margins.
- **OG image:** top of the home page at 1200×630, Paper light, saved as `dist/og.png`.
- **Triggers:** push to `main`, manual run, daily at 05:17 UTC. Pull requests run everything except deploy.
- **Schedule limits:** GitHub runs schedules only from the default branch, so this starts after merge. It also disables them in public repos after 60 days without activity; you would re-enable it in the Actions tab.
- **Sitemap and RSS:** `robots.txt` points to `/sitemap-index.xml`. `noindex` pages are filtered out; Contact and Privacy are indexed. `/rss.xml` carries papers and demos only.
- **SEO:** canonical URLs, OG and Twitter tags, `lang="en-GB"`, a `theme-color` for each mode, and JSON-LD as you decided.

## 6. Approved copy

- **Home (148):** Fixed-scope AI audits for NGOs, charities and B Corps: a mapped publishing pipeline, a risk register and a draft policy your board can stand behind.
- **About (132):** Joel B. Marks helps values-led organisations govern AI in editorial and communications work. London-based, UK-wide and remote-first.
- **Papers (120):** Original frameworks by Joel B. Marks on responsible AI adoption and organisational change, for values-led organisations.
- **Capability-First Framework (142):** A capability-first framework for responsible AI adoption: start from the AI skills your staff already have, then build governance around them.
- **Demos (107):** Original work made using AI by Joel B. Marks, with notes on how each project was planned, built and tested.
- **SVG Landscape (141):** A one-page web app that draws procedural 2D landscapes in the browser and exports them as vector files. Built to test an AI-assisted process.
- **Contact (114):** Send Joel B. Marks a message about an Editorial AI Standards Review or AI governance for your communications team.
- **404 description (47):** This page could not be found on joelbmarks.com.
- **404 page:** heading "Page not found"; text "The page you were looking for isn't here. It may have moved, or the address may be mistyped."; button "Back to the home page"; second link "Read the papers".
- **Privacy (127):** What joelbmarks.com stores in your browser, what happens when you use the contact form, and how to clear your display settings.

## 7. Verification results

- **Astro, confirmed:** 7.5.2, needs Node 22.23.4 or later (npm registry).
- **Node, decided in Phase 4:** the repo pins Node 26 (`.nvmrc` and `engines`), the version everything is tested on. Astro also supports 22.x, but this repo is untested there.
- **URL defaults, confirmed:** `build.format: 'directory'` and `trailingSlash: 'ignore'` produce your `/about/` style URLs. GitHub Pages already redirects `/papers` with a 301 (package source, [config reference](https://docs.astro.build/en/reference/configuration-reference/), live site).
- **Fonts API, confirmed:** stable top-level `fonts` setting plus the `<Font />` component; files are served from your own domain ([fonts guide](https://docs.astro.build/en/guides/fonts/)).
- **Markdown, changed:** Sätteri is the default, with GFM and smart quotes on. Version 7 also strips some whitespace between inline elements, so I will check the text for joined words ([v7 upgrade guide](https://docs.astro.build/en/guides/upgrade-to/v7/)).
- **Sitemap, confirmed:** 3.7.8 writes `sitemap-index.xml` and `sitemap-0.xml`, so the old `/sitemap.xml` goes (package source). **RSS:** 4.0.20 has no default path; we define `/rss.xml`.
- **`@primer/primitives`, confirmed:** 11.10.1, MIT, includes light, dark, dimmed and both high-contrast themes.
- **Monokai, partly confirmed:** Shiki's version is MIT; [Monokai Pro's licence](https://monokai.pro/license) forbids redistribution. Formal terms for the original 2006 colours and any trademark on the name: unverifiable.
- **Monokai Dimmed, confirmed:** the `microsoft/vscode` repo's `LICENSE.txt` is MIT, Copyright (c) 2015 - present Microsoft Corporation. The theme file was taken at commit `f93fdeb`. Shiki 4.6.1 has no such theme.
- **Phosphor, confirmed:** `phosphor-astro` 2.1.0, MIT, includes LinkedIn and GitHub logos. Last released July 2024, but it is plain SVG components.
- **Shiki switching, confirmed:** [multiple themes guide](https://shiki.style/guide/dual-themes), and Astro passes the needed options through.
- **Turnstile cookies, mostly confirmed:** by default it issues a token and no `cf_clearance` cookie; that cookie needs pre-clearance, which is off by default ([Cloudflare](https://developers.cloudflare.com/cloudflare-challenges/concepts/clearance/)). `osf.js` sets no cookies or local storage itself. Your OpenSendForm widget's own setting is unverifiable from here; I will check the live page in Phase 5.
- **PECR, changed:** you don't need to argue "strictly necessary". Since 5 February 2026 there is a specific exception for adapting a site's appearance to a user's preferences. It requires clear information and a simple, free way to object ([Data (Use and Access) Act 2025, Schedule 12](https://www.legislation.gov.uk/ukpga/2025/18/schedule/12)). No banner is needed; the reset button and a short notice are meant to cover both. The ICO's own page blocked my request, so I relied on the Act. This is my reading, not legal advice.
- **GitHub URL, confirmed:** `github.com/joel-marks` exists and is the account that owns this repo.

## 8. Build phases

Each phase ends with a PR comment and stops for your review.

- **Phase 3, foundation and theming (Opus 5.5).** Scaffold, fonts, tokens, presets, settings panel, contrast gate.
  - Accept when: every preset and mode passes the gate; no flash on reload; system mode works with JavaScript off; a fully locked config ships no theming JavaScript.
- **Phase 4, layouts and components (Opus 5.5, for design judgement on visual parity).** Header, footer, prose, cards, callouts, paper layout, form, styleguide.
  - Accept when: the styleguide shows every component in every preset; pages match `_legacy/_rendered/` at 390, 768, 1440 and 1600px apart from agreed changes; keyboard use works throughout; `/styleguide/` is absent from `dist/`.
- **Phase 5, content, pages and SEO (Sonnet 5.5).** Move content, apply approved copy, remove the struck-through sentence, add RSS, sitemap, JSON-LD and 404. Link Contact in the footer and make it indexable. Draft the `/privacy/` text for Joel's approval.
  - Accept when: a text comparison with the old pages shows only approved differences; a missing description fails the build; Joel has approved the privacy text; a future-dated test paper appears nowhere; no Hugo or PaperMod names remain in `src/`.
- **Phase 5b, sign-off and UX revisions (Opus 5.5).** Joel approved the privacy text, and dropping the byline on About, Contact and the demos. Authors show on papers only.
  - Contact is also the last item in the main nav. A mode button sits at the far right of the header and shares its state with the settings panel (`src/theming/theme-state.ts`).
  - The contents button belongs to the paper's sheet, not the header.
  - Sizes are in rem or em. `px` is only for 1px and 2px lines, focus rings and shadows. `npm run lint:css` enforces this in the build; `node scripts/check-sizes.mjs --list` lists what remains.
  - On screens under 30rem, tables stack into labelled rows.
- **Phase 5c, presets and tint (Opus 5.5).** GitHub presets checked against Primer, GitHub Dimmed made dark only, the Default preset, the tint slider, and "Copy site config". Details are in section 4.
- **Phase 5d, visible tint (Opus 5.5).** The tint reaches headings, nav, borders and markers, and the slider is now "Accent tint" with a swatch. Details are in section 4.
- **Phase 6, diagrams, PDFs, OG image and workflow (Opus 5.5).** Draft the text alternatives for both diagrams for Joel's approval.
  - Accept when: both diagrams redraw in every preset; Joel has approved both text alternatives; Mermaid loads only on the paper; the PDF contains both diagrams; breaking one diagram fails the build; PR builds pass without deploying.
- **Phase 7, final checks and cutover (Opus 5.5).**
  - Accept when: no broken links; no accessibility errors from axe; no third-party requests except on `/contact/`.

**Cutover checklist**
1. Delete `_legacy/`, including its leftover submodule link, and tidy `CLAUDE.md`.
2. Confirm Pages source is GitHub Actions and the domain is `joelbmarks.com` with HTTPS (all true today).
3. Joel approves in chat. **Squash-merge** PR #1 with a clean message, so the branch's own commit messages (including the garbled one on `eed8cd3`) never reach `main`.
4. Check live pages, the PDF, feed, sitemap, 404 and a real contact message.
5. Run the scheduled workflow once by hand. Joel resubmits `/sitemap-index.xml` in Search Console.
6. Note the 60-day limit: GitHub disables scheduled workflows in a public repo after 60 days without repository activity. Before relying on a future publish date, check the Actions tab and re-enable the workflow if needed.
7. Rollback if needed: revert the merge; the `hugo-final` tag keeps the old site.

**Accepted visible change:** papers currently use system serif fonts (Iowan or Palatino) for headings and text. The locked fonts change them to Inter headings and Source Serif 4 body.

## 9. Open questions

None. Joel approved the `/privacy/` text in Phase 5b, and the diagram text alternatives, the wash percentages and the 60° tint rule in Phase 7.
