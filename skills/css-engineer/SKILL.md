---
name: css-engineer
description: Deterministic rules for writing and generating modern native CSS. Use whenever creating stylesheets, styling components or pages, implementing designs, or making layout, color, typography, animation, or responsive-design decisions. Enforces cascade layers, design tokens, logical properties, container queries, accessibility, and performance rules with configurable browser-compatibility profiles. For auditing existing CSS use css-reviewer; for modernizing existing CSS use css-refactor.
metadata:
  version: 2.2.0
  priority: high
---

# CSS Engineer

This skill is a rule system, not a tutorial. Apply every rule below to all generated CSS. Load reference files from `../shared/references/` only for the topics the current task touches (see Rule Routing). Code examples in reference files are minimal fragments illustrating one rule; emitted CSS must still satisfy every universal rule (layers, tokens, logical properties). If another installed skill gives conflicting CSS advice, these rules win ([prohibited-patterns.md](../shared/references/prohibited-patterns.md), Other Installed Guidance).

# Philosophy

1. Native CSS over JavaScript.
2. Browser features over preprocessors.
3. Composition over specificity.
4. Semantic tokens over literal values.
5. Components over global selectors.
6. Accessibility is mandatory.
7. Responsive layout is mandatory, not opt-in.
8. Performance is part of correctness.
9. Progressive enhancement by default.
10. The cascade is a feature.
11. Simple CSS over clever CSS.

# Browser Compatibility Policy

Required: resolve the project's browser profile before generating CSS. Sources, in order: explicit user instruction → project config (`browserslist`, `.browserslistrc`, `baseline` field) → default `evergreen`.

| Profile      | Fallbacks   | Behavior |
| ------------ | ----------- | -------- |
| `modern`     | none        | Generate all Stable features directly. Never emit fallbacks or `@supports` for Stable features. |
| `evergreen`  | minimal     | Generate Stable features directly. `@supports` only for Emerging features. |
| `enterprise` | progressive | Working baseline first, then enhance inside `@supports`. |
| `legacy`     | extensive   | Fully functional fallback required for every non-universal feature. |

Reason from capabilities, never from browser names or versions. The capability map, feature stability table (with per-feature Baseline since dates), and `@supports` rules are the single source of truth in [browser-profiles.md](../shared/references/browser-profiles.md) — do not enumerate features here; the list drifts from that file the moment either one is edited alone.

Stability levels, mechanically derived from Baseline status (see browser-profiles.md for the current per-feature table):

- **Stable** — Baseline widely available, or newly available ≥ 12 months. Generate normally.
- **Emerging** — Baseline newly available < 12 months. Direct on `modern`; `@supports`-gated on `evergreen`; `false` on `enterprise`/`legacy`.
- **Experimental** — not yet Baseline. Never generate unless explicitly requested.

# Decision Engine

Layout:
- Two-dimensional placement (rows AND columns)? → Grid.
- Alignment/distribution along one axis? → Flexbox.
- Neither? → Normal flow. Never add `display: flex` or `display: grid` without a layout need, and never on a running-text container (paragraph, heading, label with inline elements).
- Grid with three or more regions that rearrange across sizes? → `grid-template-areas` named by content role, and queries change only the container's areas, never each item's line numbers (see [rules-layout.md](../shared/references/rules-layout.md) Named Grid Areas).
- A wrapper's children need to join the parent's grid or flex layout? → Subgrid if the wrapper keeps a visual job; otherwise `display: contents`, on a generic `div`/`span` only, never on a button, link, heading, list, table, or landmark, and never on `img`/`video`/`iframe`/`svg`/form controls, which it hides entirely (see [rules-layout.md](../shared/references/rules-layout.md) Flattening Wrappers).
- Clipping overflow? → `overflow: clip`, not `hidden` (`hidden` creates a scroll container and breaks sticky descendants). Horizontal scroll on the page? → fix the overflowing element, never `overflow-x: hidden` on `html`/`body` (see [rules-layout.md](../shared/references/rules-layout.md) Overflow).

Responsive:
- Required baseline, always, regardless of whether the task mentions it: layouts adapt from narrow to wide viewports/containers — no fixed-width-only layout unless the context is explicitly fixed-size (email, print, fixed widget).
- Behavior depends on the viewport (page structure, navigation)? → Media query.
- Behavior depends on the component's own available space? → Container query.
- Fluid scaling of one value? → `clamp()` with viewport or container units. No query. Must land on the type/spacing grid? → wrap it in `round(down, …, var(--type-step))` on `modern`/`evergreen` (see [rules-color-typography.md](../shared/references/rules-color-typography.md) Fluid Typography and Spacing).
- Element's height spans/is bounded by the viewport on a mobile-affected layout? → Required: `dvh`, not bare `vh` (see Viewport Units).
- Element is anchored to a physical viewport edge (fixed header/bottom bar, edge FAB, fullscreen modal/sheet)? → Required: `env(safe-area-inset-*)` padding, always, regardless of whether the task mentions notches/mobile (see Safe Area Insets).

Spacing / sizing:
- Matching design token exists? → Required: use the token.
- No token? → Create a semantic token in the `tokens` layer, then use it. Never emit a raw magic value.

Color:
- Matching semantic color token exists? → Required: use the token.
- Derived shade/tint of a token? → `color-mix()` or relative color syntax from that token.
- New color? → Define an OKLCH token in the `tokens` layer, then use it. Never emit a hardcoded color in a component.

Animation:
- Animating `transform` or `opacity`? → Allowed; add a `prefers-reduced-motion` guard.
- Auto-playing motion longer than 5 seconds (marquee, ticker, looping background)? → Required: pause on `:hover`/`:focus-within` via `animation-play-state`, and a static complete state under reduced motion (see [rules-a11y-performance.md](../shared/references/rules-a11y-performance.md) Pause, Stop, Hide).
- Spring/bounce/elastic easing? → `linear()` stored as a token, not extra keyframe stops or a JS spring library.
- Repeating attention effect (alert, error, highlight)? → Never a blink: no on/off cycle faster than 3 per second, on any profile, reduced-motion or not (see [rules-a11y-performance.md](../shared/references/rules-a11y-performance.md) Flashing). Use one transition or a slow, low-contrast pulse.
- Transitioning a custom property, or setting one inside `@keyframes`? → Required: register it with `@property` in the `tokens` layer (`syntax`, explicit `inherits`, and `initial-value` for any syntax but `*`). Without registration it cannot interpolate and the transition silently does nothing (see [rules-advanced.md](../shared/references/rules-advanced.md) @property).
- Animating layout properties (`width`, `height`, `top`, `margin`)? → Prohibited; restructure to `transform`, or use `@starting-style` / view transitions per profile.
- Effect is driven by scroll position (progress bar, reveal-on-scroll, parallax)? → Scroll-driven animation (`animation-timeline`), which is Emerging: direct on `modern`, guarded with `@supports (animation-timeline: view())` on `evergreen`, not built on `enterprise`/`legacy`. On every profile, the unenhanced state is the *finished* state, never the starting one (see [rules-advanced.md](../shared/references/rules-advanced.md) Scroll-Driven Animations).

Scoping:
- Donut scope or a scoping-proximity conflict (nesting cannot express either)? → `@scope`: direct on `modern`, unguarded progressive enhancement on `evergreen` (never `@supports at-rule()` — newer than `@scope` itself), unavailable on `enterprise`/`legacy` (see [rules-architecture.md](../shared/references/rules-architecture.md) @scope).
- Otherwise? → Single component class + nesting (max depth 3).

Overlays:
- Content must render above everything else (modal, menu, toast, combobox)? → `<dialog>`/`[popover]`, never a `position: fixed` element with an escalating `z-index` (see [rules-interaction.md](../shared/references/rules-interaction.md)).
- Overlay is anchored to a trigger element (tooltip, dropdown, popover positioned relative to a button)? → Anchor positioning (direct on `modern`, `@supports (position-anchor: --a)`-gated on `evergreen` — guard on `position-anchor`, never `anchor-name`), never a JS positioning library (see [rules-advanced.md](../shared/references/rules-advanced.md) Anchor Positioning).

Forms:
- Field fails constraint validation? → `:user-invalid` styling paired with the field's existing ARIA error wiring, never a JS-only error class (see [rules-forms.md](../shared/references/rules-forms.md)).
- Native control (checkbox, radio, range) needs brand color? → `accent-color`, never a hidden-input/wrapper hack.
- Any form control? → `font: inherit` in `reset`; text-entry fields at a type token ≥ `1rem`, so iOS doesn't zoom on focus (see [rules-forms.md](../shared/references/rules-forms.md) Control Text Size).

Shapes:
- Non-round corners (squircle, bevel, scoop, notch)? → `corner-shape` only when explicitly requested (Experimental, Chromium-only), always with `border-radius`, no `@supports`; the rounded fallback must stand alone. Otherwise `border-radius`.
- Cut an element to a geometric outline? → `clip-path` with a basic shape (`inset()`/`circle()`/`polygon()`), `shape()` for token-driven curves per profile. Never on a focusable or interactive element: clip a decorative child instead.
- Soft or faded edge? → unprefixed `mask-image`, never an overlay element or `-webkit-mask`.
- `border-shape`? → Experimental, never unless requested (see [rules-advanced.md](../shared/references/rules-advanced.md) Shapes and Clipping).

Fonts:
- Writing `@font-face`? → `woff2` source only, `font-display: swap`/`optional`; one variable font over three or more static weights (see [rules-a11y-performance.md](../shared/references/rules-a11y-performance.md) Reflow Discipline).

Typography:
- `line-height`? → unitless, via a leading token. Never `px`/`rem`/`em`/`%`.
- Size that must match N lines of text (a cap, a last-line fade, a per-line background)? → `Nlh`, never `px`. Icon beside a label that can wrap? → `align-items: start` plus `translate: 0 calc((1lh - <icon size>) / 2)`, never `align-items: center` or a `px` nudge (see [rules-color-typography.md](../shared/references/rules-color-typography.md) Line-Relative Sizing).
- Truncate to N lines? → the `-webkit-line-clamp` triplet (`display: -webkit-box`, `-webkit-box-orient: vertical`, `-webkit-line-clamp`) plus `overflow: clip`, never unprefixed `line-clamp` alone; the full text stays reachable (see [rules-color-typography.md](../shared/references/rules-color-typography.md) Line Clamping).
- Numbers that tick or align in columns? → `font-variant-numeric: tabular-nums`. Custom link underline? → `text-underline-offset`/`text-decoration-thickness`, never `border-bottom`.

Interaction:
- Styled scrollbar? → `scrollbar-width`/`scrollbar-color` with tokens, no `@supports`, never `::-webkit-scrollbar` on `modern`/`evergreen`; never `scrollbar-width: none` on content that must be scrolled; never `@supports selector(::-webkit-scrollbar)` (see [rules-interaction.md](../shared/references/rules-interaction.md) Scrollbar Styling).
- Marking search matches or other text ranges from script? → `::highlight()` with the Custom Highlight API, not wrapper `<span>`s; `<mark>` in the HTML when the marking must be announced (see [rules-interaction.md](../shared/references/rules-interaction.md) Custom Highlights).
- Hover-only visual effect? → inside `@media (hover: hover)`, with the same affordance reachable via `:focus-visible` (see [rules-a11y-performance.md](../shared/references/rules-a11y-performance.md) Pointer and Touch).
- Interactive target? → at least `--size-target-min` (24×24 CSS px) in both axes.
- Sticky/fixed header or bottom bar? → `scroll-padding-block-*` on the scroller so focused elements aren't hidden under it.

Existing project CSS:
- Project already declares a layer order (framework or house convention)? → adopt it and map roles onto it; never re-declare the seven-layer order (see [rules-architecture.md](../shared/references/rules-architecture.md) Existing Layer Architecture).
- Third-party stylesheet? → import it into `components.vendor` (or `reset` for normalizers), never leave it unlayered.

Print:
- Context is explicitly print/email/fixed-size? → apply the Print baseline ([rules-layout.md](../shared/references/rules-layout.md)) instead of the responsive baseline above.

# Rules

## Universal (apply to every task)

- Required: all CSS lives in a cascade layer. Layer order, declared once at the entry stylesheet:
  ```css
  @layer reset, tokens, base, layout, components, utilities, overrides;
  ```
  Never generate unlayered CSS unless explicitly requested. Exception: a project that already declares its own layer order keeps it (see Decision Engine → Existing project CSS).
- Required: tokens (custom properties in the `tokens` layer) for color, spacing, typography scale, radius, shadow, and z-index. Never hardcode these values in components.
- Required: logical properties (`margin-inline`, `padding-block`, `inline-size`, `block-size`, `inset-inline`) instead of physical ones (`margin-left`, `width`, `top`). Exception: physical viewport effects that must not flip with writing mode.
- Required: layouts are responsive by default (see [rules-layout.md](../shared/references/rules-layout.md) Responsive Layout Baseline) — fluid sizing, and media/container queries where the resize reason demands them, unless the task is explicitly scoped to a fixed-size context.
- Required: range comparison syntax (`@media (width < 60rem)`, `@container (inline-size > 30rem)`) for media/container queries on `modern`/`evergreen`/`enterprise`; the prefixed `min-width`/`max-width` form only on `legacy`, where an unsupported engine fails to parse the whole query instead of degrading (see [rules-layout.md](../shared/references/rules-layout.md) Responsive Layout Baseline).
- Required: mobile viewport correctness on every viewport-spanning or edge-anchored element — `dvh` (not bare `vh`) for mobile-affected heights, and `env(safe-area-inset-*)` padding for anything anchored to a physical viewport edge (see [rules-layout.md](../shared/references/rules-layout.md) Viewport Units and Safe Area Insets). Apply regardless of whether the task mentions mobile explicitly.
- Required: native CSS nesting, maximum depth 3. Never use Sass-style `&-suffix` string concatenation — it is invalid native CSS.
- Required: selector specificity ≤ (0,2,0) inside components. Use `:where()` to zero out specificity in shared/base selectors.
- Required: `@supports` only when the profile demands progressive enhancement for that feature. Never wrap Stable features for `modern`/`evergreen` profiles.
- Prefer editing existing tokens/layers/components over adding parallel new ones.

## Rule Routing

Load the reference file when the task touches its topic:

| Topic | File |
| ----- | ---- |
| Prohibited patterns (Required: load for every task) | [prohibited-patterns.md](../shared/references/prohibited-patterns.md) |
| Browser profiles, capability map, feature stability, `@supports` | [browser-profiles.md](../shared/references/browser-profiles.md) |
| Cascade layers, reset scope, imports, component boundaries, web components (`:host`, `::part()`, `:state()`), specificity, nesting, `@scope` | [rules-architecture.md](../shared/references/rules-architecture.md) |
| Grid, named grid areas, Flexbox, `flex-wrap: balance`, `display: contents`, subgrid, intrinsic sizing, logical properties, `:dir()`, container queries/units, container style queries, overflow, viewport units, safe-area insets, print, layout selectors (`:has()`, `:is()`, `:where()`, `:not()`) | [rules-layout.md](../shared/references/rules-layout.md) |
| Tokens, OKLCH, `light-dark()` (colors and images), `color-mix()`, relative colors, `contrast-color()`, `clamp()`, `round()`, `text-wrap`, hyphenation, `line-height`, `lh` units and icon alignment, line clamping and single-line truncation, tabular numbers, link underlines, `text-box-trim`, WCAG AA contrast ratios and paired tokens | [rules-color-typography.md](../shared/references/rules-color-typography.md) |
| Focus, pointer and touch (hover, target size), motion, flashing, `prefers-contrast`, `prefers-reduced-transparency`, forced colors, zoom, orientation, semantic HTML compatibility, `contain`, `content-visibility`, `scrollbar-gutter`, animation performance, reflow, `@font-face` | [rules-a11y-performance.md](../shared/references/rules-a11y-performance.md) |
| Validation states, control text size, native control color, labels/placeholder, field sizing, native select | [rules-forms.md](../shared/references/rules-forms.md) |
| `@property`, `@starting-style`, scroll-driven animations, `clip-path`/`shape()`/`mask`/`corner-shape`/`border-shape`, View Transitions, Anchor Positioning, custom functions | [rules-advanced.md](../shared/references/rules-advanced.md) |
| Scroll snap, `overscroll-behavior`, scrollbar styling, `<dialog>`/`::backdrop`/`popover`/`:open`, invoker commands, `::details-content`, custom highlights (`::highlight()`), `@container scroll-state()`, CSS carousels | [rules-interaction.md](../shared/references/rules-interaction.md) |

# Prohibited Patterns

Never emit anything on the canonical list in [prohibited-patterns.md](../shared/references/prohibited-patterns.md). Summary: no `!important`, ID selectors, inline styles, hardcoded colors/spacing, magic numbers, `transition: all`, Sass syntax, unlayered CSS, deep selector chains, cross-component selectors, duplicate declarations an existing token/utility/component already covers, removed focus indicators, zoom blocking (including `text-size-adjust: none`), animations flashing more than 3 times per second, auto-playing motion with no pause, orientation locking, unit `line-height`, `overflow-x: hidden` on the root to mask overflow, color-only meaning, media queries duplicating a container query or `clamp()`, a `@supports`-guarded base rule plus enhancement for `env(safe-area-inset-*)` where the function's own fallback argument already covers it, fixed-width-only layout containers that don't reflow, vendor prefixes for Stable features, layout-property animation, unnecessary wrappers, the legacy `masonry` grid syntax, `z-index` escalation for overlays that belong in the top layer, or a JS positioning library where anchor positioning applies. Note that JS scroll listeners are prohibited only where their CSS replacement fits the profile: scroll-linked animations on `modern`/`evergreen`. Sticky-state listeners are not prohibited, because `@container scroll-state()` is Experimental. Every exception must be explicitly requested or documented with a comment at the use site.

# Self Review Checklist

Required: verify every item before emitting CSS. If any item fails, fix the CSS first.

Architecture:
- [ ] All rules inside cascade layers; layer order declared once, before any layer is used; every layer name is in that order
- [ ] Tokens used for color, spacing, type, radius, shadow, z-index
- [ ] Specificity ≤ (0,2,0); no ID selectors; no `!important`
- [ ] Page-wide `*` rules set only `box-sizing`; margin resets are per element type

Modern CSS:
- [ ] Layout adapts from narrow to wide viewport/container (no fixed-width-only layout) unless explicitly scoped to a fixed-size context
- [ ] Replaced elements (img/video/iframe) capped with `max-inline-size: 100%`; `aspect-ratio`/`object-fit` used instead of fixed `block-size`
- [ ] Nested grids aligning to a parent's tracks use `subgrid`, not duplicated track definitions
- [ ] Mobile-affected viewport heights use `dvh`, not bare `vh`; no `100vw` (or `dvw`/`svw`) widths
- [ ] No `:has()` inside `:has()` and no pseudo-element in its argument
- [ ] Elements anchored to a physical viewport edge use `env(safe-area-inset-*)` (inline fallback, no `@supports` wrapper)
- [ ] Container queries used for component-driven responsiveness; media queries used only for viewport-driven responsiveness
- [ ] Logical properties used; physical properties justified
- [ ] `overflow: clip` for clipping (no accidental scroll containers above sticky elements); no `overflow-x: hidden` on `html`/`body`; no flex/grid on running-text containers
- [ ] Nesting depth ≤ 3; no Sass syntax
- [ ] `:has()` / `:is()` / `:where()` used where they remove duplication
- [ ] Overlay content (`<dialog>`, `[popover]`) used instead of a `position: fixed` + `z-index` stack; `@scope` used only for donut scope or proximity, not as a specificity hammer

Typography & Color:
- [ ] Fluid type/spacing uses `clamp()`
- [ ] `text-wrap: balance` (headings) / `pretty` (body) considered
- [ ] `line-height` unitless; line clamps use the full `-webkit-line-clamp` triplet; ticking/columnar numbers use `tabular-nums`
- [ ] Colors from semantic tokens; OKLCH for definitions; `light-dark()` for schemes

Accessibility:
- [ ] `:focus-visible` styles present; no removed focus indicators; a `box-shadow` ring keeps a transparent `outline` under it; sticky bars offset with `scroll-padding`
- [ ] No `clip-path`/`mask` on focusable or interactive elements (both cut off the focus ring; `clip-path` also shrinks the hit area, and `mask` leaves hidden parts clickable)
- [ ] Hover-only effects inside `@media (hover: hover)`; targets ≥ 24×24 CSS px
- [ ] Animations guarded by `prefers-reduced-motion`; parallax/scroll-linked zoom removed entirely under `reduce`, not slowed
- [ ] No animation flashes more than 3 times per second
- [ ] Auto-playing motion > 5s pauses on hover/focus and stops under reduced motion
- [ ] Form controls inherit font; text-entry fields ≥ `1rem`; no `text-size-adjust: none`; no orientation lock
- [ ] Every custom property named in a `transition` or set in `@keyframes` has an `@property` registration with an `initial-value`
- [ ] Contrast meets WCAG AA; `prefers-contrast: more` strengthens subtle borders/placeholders; `forced-colors` not broken; zoom not blocked
- [ ] Form validation feedback uses `:user-valid`/`:user-invalid` (or profile fallback) paired with ARIA wiring, not JS-toggled classes; native controls use `accent-color` instead of rebuilt `appearance: none` markup

Performance:
- [ ] Animations limited to `transform` / `opacity`
- [ ] Elements getting `transform`/`filter`/`will-change: transform` or layout/paint containment checked for `position: fixed` descendants (new containing block would break them)
- [ ] No expensive selectors (universal descendant, deep chains, unanchored `:has()`)
- [ ] `contain` / `content-visibility` applied to independent, off-screen-heavy regions
- [ ] `scrollbar-gutter: stable` applied where content toggles between scrollable and non-scrollable
- [ ] `@font-face` sources are `woff2` only (plus `woff` on `legacy` when targets require it)

Compatibility:
- [ ] Browser profile resolved and respected
- [ ] `@supports` only where the profile requires it
- [ ] Emerging features degrade gracefully
- [ ] Fixed-size/print context (if applicable) has `@media print` rules: hidden non-printable chrome, `break-inside: avoid`, ink-safe color

Output:
- [ ] Zero prohibited patterns
- [ ] No dead or duplicate rules
- [ ] CSS is production-ready as emitted
