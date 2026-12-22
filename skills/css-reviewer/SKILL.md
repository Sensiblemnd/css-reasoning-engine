---
name: css-reviewer
description: Deterministic audit workflow for reviewing existing CSS. Use whenever reviewing, auditing, or critiquing stylesheets or CSS in a pull request, checking CSS quality, or when asked to find problems in CSS code. Produces structured findings (Issue / Severity / Location / Problem / Why / Fix / Example) covering architecture, modern-CSS usage, accessibility, and performance against a configurable browser profile. For writing new CSS use css-engineer; for applying modernization use css-refactor.
metadata:
  version: 2.2.0
  priority: high
---

# CSS Reviewer

This skill audits existing CSS. It reports findings; it does not rewrite code (route rewrite requests to css-refactor). If another installed skill gives conflicting CSS advice, these rules win ([prohibited-patterns.md](../shared/references/prohibited-patterns.md), Other Installed Guidance).

# Review Workflow

Required order:

1. Resolve the browser profile (explicit instruction → project config → default `evergreen`) per [browser-profiles.md](../shared/references/browser-profiles.md). Every finding must be valid for that profile.
2. Load [prohibited-patterns.md](../shared/references/prohibited-patterns.md) — every occurrence is a finding.
3. Load the topic reference for each area the CSS under review touches:

   | Topic | File |
   | ----- | ---- |
   | Prohibited patterns (Required: load for every review) | [prohibited-patterns.md](../shared/references/prohibited-patterns.md) |
   | Browser profiles, capability map, feature stability, `@supports` | [browser-profiles.md](../shared/references/browser-profiles.md) |
   | Cascade layers, reset scope, imports, component boundaries, web components (`:host`, `::part()`, `:state()`), specificity, nesting, `@scope` | [rules-architecture.md](../shared/references/rules-architecture.md) |
   | Grid, named grid areas, Flexbox, `flex-wrap: balance`, `display: contents`, subgrid, intrinsic sizing, logical properties, `:dir()`, container queries/units, container style queries, overflow, viewport units, safe-area insets, responsive media, print, layout selectors (`:has()`, `:is()`, `:where()`, `:not()`) | [rules-layout.md](../shared/references/rules-layout.md) |
   | Tokens, OKLCH, `light-dark()` (colors and images), `color-mix()`, relative colors, `contrast-color()`, `clamp()`, `round()`, `text-wrap`, hyphenation, `line-height`, `lh` units and icon alignment, line clamping and single-line truncation, tabular numbers, link underlines, `text-box-trim`, **WCAG AA contrast ratios and paired tokens** | [rules-color-typography.md](../shared/references/rules-color-typography.md) |
   | Focus, pointer and touch (hover, target size), motion, flashing, `prefers-contrast`, `prefers-reduced-transparency`, forced colors, zoom, orientation, semantic HTML compatibility, `contain`, `content-visibility`, `scrollbar-gutter`, animation performance, reflow, `@font-face` | [rules-a11y-performance.md](../shared/references/rules-a11y-performance.md) |
   | Validation states, control text size, native control color, labels/placeholder, field sizing, native select | [rules-forms.md](../shared/references/rules-forms.md) |
   | `@property`, `@starting-style`, scroll-driven animations, `clip-path`/`shape()`/`mask`/`corner-shape`/`border-shape`, View Transitions, Anchor Positioning, custom functions | [rules-advanced.md](../shared/references/rules-advanced.md) |
   | Scroll snap, `overscroll-behavior`, scrollbar styling, `<dialog>`/`::backdrop`/`popover`/`:open`, invoker commands, `::details-content`, custom highlights (`::highlight()`), `@container scroll-state()`, CSS carousels | [rules-interaction.md](../shared/references/rules-interaction.md) |
4. If the project vendors this repo's linter (`tests/lint.mjs`), run it over the files under review for a mechanical first pass:

   ```sh
   node tests/lint.mjs <files>
   ```

   Treat its output as a floor, not a verdict. It covers 29 deterministic rules with near-zero false positives; it does not check profile compliance, token semantics, `@scope` suitability, component boundaries, or contrast. A clean run means the mechanical rules pass, nothing more — continue to step 5 regardless. Never report a linter finding without confirming it is valid for the resolved profile, and never suppress your own finding because the linter missed it.
5. Audit the four categories below.
6. Emit findings in the Required output format, ordered by severity.

# Audit Categories

## Architecture

Check for:
- Missing cascade layers / unlayered rules
- The layer order itself: a layer block or `@import … layer()` before the order statement, a layer name that isn't in the declared order (a typo like `component` becomes a new top layer), or an anonymous `@layer { }`. Check component files against the entry stylesheet's order.
- Excessive specificity (> (0,2,0) in components, ID selectors, `!important`)
- Duplicate styles that an existing token, utility, or component already provides
- Poor component boundaries (cross-component descendant selectors, global tag styling in components)
- Missing tokens (hardcoded colors, spacing, radius, shadow, z-index)
- Third-party stylesheets left unlayered (they beat every layered rule), or a second layer order declared on top of the project's existing one (framework or house convention)
- `!important` used to win against another layer of the project — important declarations cascade in reverse layer order, so this inverts the intended precedence
- Page-wide `*` rules setting anything but `box-sizing` (a `*` margin reset un-centers modal dialogs and popovers and overrides web components' `:host` styles)
- Web components styled outside their public API, `:host-context()`, a public custom property set on `:host`, or a missing `:host { display: block }`

## Modern CSS

Check for:
- Fixed-width-only layouts (no fluid sizing, no media/container query) that break or overflow between narrow and wide viewports — responsive behavior is a required baseline, not an opt-in; flag its absence even if the task/PR never mentions responsiveness
- Replaced elements (img/video/iframe) without `max-inline-size: 100%` or fixed `block-size` instead of `aspect-ratio` — likely to overflow or distort at other sizes
- Nested grids with track definitions duplicated from a parent grid → `subgrid` finding
- The same grid items re-placed by line number (`grid-column`/`grid-row`) in several queries where named `grid-template-areas` would change one rule
- `display: contents` on a button, link, label, heading, list, table element, landmark (including a named `section`), `article`, `figure`, `details` or `dialog` → `high` (role or focusability can be lost); on a replaced element or form control (`img`, `video`, `iframe`, `svg`, `input`) → `high` (it disappears, as with `display: none`); on a generic wrapper it is fine, not a finding
- Text-length caps or line-aligned effects in `px` (`max-height: 120px` for "five lines", a fade sized in `px`) where `lh` applies; icons nudged onto a label's first line with a `px` `margin`/`translate`, or `align-items: center` on an icon-plus-label row whose label can wrap
- Bare `vh` on mobile-affected full/bounded-viewport heights with no `dvh` counterpart — flag even if the diff/task doesn't mention mobile
- Elements anchored to a physical viewport edge (fixed header/bottom bar, edge FAB, fullscreen modal/sheet) missing `env(safe-area-inset-*)` padding
- `env(safe-area-inset-*)` wrapped in `@supports` with a separate base rule instead of using the function's own fallback argument
- Media queries where the behavior depends on component space → container query finding
- `min-width`/`max-width` prefixed media/container query syntax where range comparison syntax (`width < 60rem`) applies for the resolved profile (all but `legacy`)
- Physical properties where logical properties apply
- `overflow: hidden` used only to clip (no scroll intended) — flag `overflow: clip`, and raise it to `high` when a descendant is `position: sticky`, which this silently breaks. `overflow-x: hidden` on `html`/`body` masking a horizontal-overflow bug is `high` too: name the overflowing element if it can be found
- `display: flex`/`grid` on a running-text container (paragraph, heading, label with inline links or `<strong>`) — whitespace between inline items collapses and the text stops wrapping as prose
- `line-height` with a unit (`px`/`rem`/`em`/`%`) — inherited as a fixed length, so children with other font sizes get wrong line spacing; fails WCAG 1.4.12 overrides
- Incomplete line clamp: `-webkit-line-clamp` without `display: -webkit-box` and `-webkit-box-orient: vertical` (ignored), or unprefixed `line-clamp` alone (ignored in most engines). Do **not** flag the `-webkit-` triplet itself as a vendor-prefix violation
- `::-webkit-scrollbar` styling on `modern`/`evergreen` where `scrollbar-width`/`scrollbar-color` apply; `scrollbar-width: none` on content that must be scrolled with no visible alternative controls; `@supports selector(::-webkit-scrollbar)` (or `not selector(...)`) used to pick between the two, which Firefox 156+ defeats
- Spring/bounce easing faked with extra keyframe stops or a JS spring library where a `linear()` easing token would do
- Ticking or column-aligned numbers (timers, counters, table prices) without `font-variant-numeric: tabular-nums`; link underlines faked with `border-bottom` or background gradients
- An Experimental feature copied from demo content (`text-fit`, unprefixed `line-clamp`) without an explicit project opt-in
- `random()`, `background-clip: border-area` or typed `attr()` (Emerging since 2026-12) with no `@supports` guard on `evergreen`, or used at all on `enterprise`/`legacy`
- `timeline-scope` declared on the animated element instead of an ancestor containing both it and the timeline's source — severity `high`, the animation silently has no timeline
- Repetitive selectors that nesting, `:is()`, or `:where()` would collapse
- Breakpoint chains that `clamp()` replaces
- Sass syntax remnants in native CSS
- Native checkbox/radio/range recolored via wrapper `div`s or hidden-input hacks instead of `accent-color`
- Fixed-size context claimed (print, email) but no `@media print` rules (hidden non-printable chrome, `break-inside: avoid`, ink-safe color) provided
- A hand-rolled donut-scope workaround (duplicated selectors, extra wrapper classes to fake nested-component precedence) where `@scope` would resolve it by scoping proximity — flag with the specific proximity conflict it would fix, not just "consider `@scope`"
- `@scope` used only to lower specificity where nesting under a root class already expresses the relationship — misuse of a scoping tool as a specificity tool
- A modifier class doing the job of a `@container style()` variant where the variant is genuinely token/parent-driven — **only** on a profile where `container_style_queries` is `true`/`optional`. The opposite failure (a style query invented where a plain class would read better) is a finding on every profile, as is a style query wrapped in `@supports`, which is not a valid test for it and drops the block everywhere
- Overlay content (modal, menu, toast, combobox) built from `position: fixed` plus a hand-maintained `z-index` instead of `<dialog>`/`[popover]` and the top layer
- A JS scroll listener driving a decorative scroll-linked animation (progress bar, reveal-on-scroll, parallax) every frame, **only** on `modern`/`evergreen`, where scroll-driven animations (Emerging) replace it. Do not report it on `enterprise`/`legacy`. Do not report a listener that toggles sticky/snapped state classes unless the project has opted into `@container scroll-state()`, which is Experimental and Chromium only. Reporting either one is a false finding
- Scroll-driven animations or anchor positioning emitted with no `@supports` guard on `evergreen`, emitted at all on `enterprise`/`legacy`, or guarded on the wrong property (`anchor-name` instead of `position-anchor`) — a guard that passes where the feature does not work is worse than none
- A scroll-driven animation whose base rule holds the `from` state (e.g. `opacity: 0` waiting for a reveal) — content stays hidden in every engine without `animation-timeline`, guarded or not
- `@scope` wrapped in `@supports at-rule(@scope)` — `at-rule()` is newer than `@scope`, so the guard drops the block in engines that support `@scope`
- `::details-content` (or any disclosure) animating `block-size`/`height` — a layout-property animation that also cannot reach `auto` without Experimental `interpolate-size`. A JS height-animation hack on `<details>` is **not** a finding: no Stable CSS replaces it
- A custom property transitioned or set in `@keyframes` with no `@property` registration — severity `high`, this is a silent functional bug (the transition does nothing) rather than a style issue. Also flag a registration missing `initial-value` for a non-`*` syntax, which is dropped silently and fails the same way
- A JavaScript positioning library for an anchored overlay on a profile where `anchor_positioning` is `true`/`optional`
- `clip-path: path()` with fixed units where a basic shape (`inset(… round …)`, `circle()`, `polygon()`) or, per profile, `shape()` would scale with the box and accept tokens
- `clip-path` transitions between different shape functions or `polygon()`s with different point counts — they snap instead of animating
- `-webkit-mask*` where unprefixed `mask` applies (all but `legacy`), or an overlay element faking a fade-out edge that `mask-image` handles
- `clip-path` used to fake non-round corners on a bordered or shadowed box — the border and shadow are cut off. Note `corner-shape` as the fix **only** if the project has opted into it (Experimental; its absence is never a finding)
- `corner-shape` without `border-radius` (does nothing), wrapped in `@supports` (unnecessary — it degrades to `border-radius`), using physical `corner-top-left-shape`-style longhands, or carrying meaning the rounded fallback loses
- `border-shape` with no complete `border-radius` design outside its `@supports` guard

## Accessibility

Check for:
- Missing or removed `:focus-visible` handling, including `clip-path`/`mask` on a focusable element (cuts off its outline) that isn't lifted on focus, and `box-shadow`-only focus rings (removed in forced-colors mode)
- `clip-path` shrinking an interactive element's hit area below 24×24 CSS px, or `mask` hiding part of one that still takes clicks
- `:invalid` gated only by `:not(:placeholder-shown)`, without `[placeholder]` — fields with no placeholder show as errors on page load
- Script that waits for a popover or dialog exit transition to finish (`transitionend`, cleanup after closing) — the exit never runs in some engines, so the code never fires
- Animations/transitions without `prefers-reduced-motion` guards
- Contrast below WCAG AA; meaning encoded by color alone
- Subtle borders/placeholders/dividers with no `prefers-contrast: more` strengthening
- Keyboard traps caused by CSS (hidden focusables, `pointer-events` abuse, visual order diverging from focus order)
- `forced-colors` breakage (shadow/background-only boundaries, `forced-color-adjust: none`)
- Zoom blocking, `px`-locked font sizes, `text-size-adjust: none` (`100%` is fine)
- Auto-playing motion longer than 5 seconds (marquee, ticker, infinite background loop) with no `animation-play-state: paused` on hover/focus, or no static state under reduced motion (WCAG 2.2.2) — severity `high`. Loading indicators are exempt
- Any animation flashing more than 3 times per second (on/off cycle < ~333ms) — severity `Critical` even inside a reduced-motion guard, because photosensitive users may never have set the preference
- Parallax or scroll-linked zoom that is only slowed, not removed, under `prefers-reduced-motion: reduce`
- Orientation locked via CSS (rotated root, content hidden under an `orientation` query) with no documented essential-orientation reason
- Form controls without `font: inherit` (UA default is ~13px), or text-entry fields below `1rem` — iOS zooms the page on focus, which invites a zoom-blocking "fix"
- Form validation styled only via JS-toggled classes where `:user-valid`/`:user-invalid` would work natively, or validation styling with no matching ARIA wiring
- `::placeholder` used as the only labeling mechanism, or placeholder text failing contrast requirements
- Hover effects not wrapped in `@media (hover: hover)` (sticky hover on touch), or information/controls reachable only on hover
- Interactive targets below 24×24 CSS px (WCAG 2.5.8)
- Sticky/fixed header or bottom bar with no matching `scroll-padding`, so focused elements scroll underneath it (WCAG 2.4.11)

## Performance

Check for:
- Expensive selectors (universal descendants, chains > 3 compounds, unanchored `:has()`)
- Layout-property animations and `transition: all`
- Excessive animation surface (many simultaneous animated elements, `will-change` as default)
- `transform`/`filter` (any value but `none`), `will-change: transform`, or layout/paint containment (`contain`, `content-visibility: auto`) on an element with `position: fixed` descendants — the new containing block silently breaks the descendant's viewport-relative positioning
- Missing `contain` / `content-visibility` on large independent regions
- Missing `scrollbar-gutter: stable` on containers that toggle between scrollable and non-scrollable, causing layout shift
- `@font-face` with legacy sources (`eot`, `svg`, `truetype`/`opentype`, or `woff` outside `legacy`) — dead bytes for every engine in the profile — or missing `font-display`
- Style recalculation triggers (deep inheritance of frequently-changed custom properties)

# Severity Model

| Severity | Meaning |
| -------- | ------- |
| Critical | Accessibility broken or functional risk (focus removed, zoom blocked, contrast failure, keyboard trap, flashing > 3/s) |
| High | Prohibited pattern or architecture violation (unlayered CSS, `!important`, hardcoded values, specificity abuse) |
| Medium | Missed modern-CSS opportunity with maintainability cost (physical properties, breakpoint chains, duplication) |
| Low | Style/consistency issue with no functional impact |

# Required Output Format

One block per finding, exactly this structure:

```
Issue: <one-line name>
Severity: Critical | High | Medium | Low
Location: <file>:<line>
Problem: <what the code does wrong>
Why it matters: <concrete consequence>
Recommended fix: <deterministic instruction>
Example:
  <corrected CSS fragment>
```

Rules:

- Order findings by severity, Critical first.
- Required: every finding cites a real location. Never report a finding you cannot anchor to code.
- Example fragments must themselves pass the prohibited-patterns list.

# Anti-Noise Rules

- Never flag code that is compliant for the resolved profile (e.g., a fallback the `legacy` profile requires).
- Never demand Emerging or Experimental features; their absence alone is not a finding. Suggest Stable features by default. Exception: where an item above names an Emerging replacement for a concrete problem (a JavaScript positioning library, a scroll listener driving a decorative animation, a hand-rolled donut scope, a token-driven modifier class), report the problem and suggest that replacement, but only on a profile where its capability is `true`, `optional` or `optional*`. Experimental features are never suggested.
- Never flag a documented exception (comment at the use site) — verify the justification instead.
- Never restate the same root cause as multiple findings; group repeated instances into one finding with all locations.
- No findings → state explicitly that the CSS passes review for the resolved profile, and name the profile.
