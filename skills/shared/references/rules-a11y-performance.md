# Accessibility and Performance Rules

## Accessibility

### Focus

Priority: HIGH

- Required: visible focus styles via `:focus-visible` for every interactive element.
- Prohibited: `outline: none` / `outline: 0` without a `:focus-visible` replacement in the same change.
- Prohibited: a focus ring drawn only with `box-shadow`. Forced-colors mode (Windows High Contrast) removes `box-shadow`, so `outline: none` plus a shadow ring leaves no focus indicator there. Prefer `outline`. When the design needs a shadow ring, keep `outline: <width> solid transparent` under it. A transparent outline is invisible normally and is painted in the system color in forced colors.
- Prohibited: `clip-path` or `mask` on a focusable element. Both cut off the element's own `outline` and `box-shadow`, so the focus ring is removed just as surely as `outline: none`. Exception: a clip that is lifted while focused, as the visually-hidden utility below does with `:not(:focus-within, :active)`. Otherwise clip a decorative child, or put the ring on an unclipped wrapper with `:focus-within`. For non-round corners on controls, use `corner-shape`: the ring follows the shape instead of being cut off (see [rules-advanced.md](rules-advanced.md) Shapes and Clipping).

Preferred:

```css
@layer base {
  :where(a, button, input, select, textarea, summary, [tabindex], [contenteditable]):focus-visible {
    outline: var(--focus-ring-width) solid var(--color-focus);
    outline-offset: var(--focus-ring-offset);
  }
}
```

Avoid:

```css
button:focus {
  outline: none;
}
```

#### Focus Not Obscured (WCAG 2.4.11)

- Required: when the layout has a sticky/fixed header or bottom bar, set `scroll-padding-block-start` (and `-end` for bottom bars) on the scroll container (usually `:root`) to the bar's size token, so keyboard focus and in-page anchor jumps never land underneath it.

```css
@layer base {
  :root {
    scroll-padding-block-start: var(--size-header);
  }
}
```

### Pointer and Touch

Priority: HIGH

- Required: hover-only visual effects (lift, reveal, color shift) go inside `@media (hover: hover)`. On touch screens `:hover` sticks after a tap, leaving the element in its hover state. Never put information or controls behind hover alone — they must also be reachable via focus (`:focus-visible`, `:focus-within`) and on touch.
- Required: interactive targets are at least 24×24 CSS px (WCAG 2.5.8), via a `--size-target-min` token applied as `min-block-size`/`min-inline-size` (or padding that reaches it). Prefer 44×44 (`--size-target-comfortable`) for primary touch controls. The size that counts is the *hit area*: `clip-path` shrinks it to the visible shape, so a 24×24 button clipped to a triangle no longer meets the minimum. `mask` has the opposite problem: it leaves the hit area alone, so the hidden part still takes clicks.
- Prefer `@media (pointer: coarse)` to enlarge targets or spacing for touch input, instead of viewport-width breakpoints (a narrow window is not a touch screen, and tablets are wide).

```css
@layer components {
  .icon-button {
    min-block-size: var(--size-target-min);
    min-inline-size: var(--size-target-min);
  }

  @media (hover: hover) {
    .card:hover {
      box-shadow: var(--shadow-raised);
    }
  }
}
```

### Motion

Priority: HIGH

- Required: every animation and non-trivial transition is guarded for `prefers-reduced-motion`.
- Prefer the opt-in pattern — motion only when the user allows it. It is also the pattern that is safe on every profile: an engine without the query never matches `no-preference`, so it gets the static styles. The opt-out form (`@media (prefers-reduced-motion: reduce)` removing motion) leaves full motion running on that engine.

```css
@media (prefers-reduced-motion: no-preference) {
  .card {
    transition: transform 200ms ease-out;
  }
}
```

- For essential motion (loading indicators), reduce rather than remove: shorten duration, drop travel distance, keep opacity cues.
- Required: decorative large-surface motion — parallax, scroll-linked zoom/scale, background drift, auto-panning hero media — is removed entirely under `prefers-reduced-motion: reduce`, never merely shortened. These are the classic vestibular triggers; a slower parallax still triggers. The unanimated state must be the finished, fully legible one.

#### Pause, Stop, Hide (WCAG 2.2.2)

Priority: HIGH

- Required: any motion that starts automatically, lasts more than 5 seconds, and sits alongside other content can be paused — marquees, auto-scrolling logo strips and tickers, looping background video or gradients, animated illustrations. `prefers-reduced-motion` is not enough on its own: users who haven't set it still need to stop a ticker to read it.
- Required: pause on `:hover` and `:focus-within` with `animation-play-state: paused`, so mouse and keyboard users can stop it in place. For content that matters, also flag the HTML for a visible pause button. CSS can style its state (`:has(.pause-toggle:checked)`), but the control itself is HTML.
- Required: under `prefers-reduced-motion: reduce`, stop the animation and show a static, complete state (all marquee items visible or wrapped, not frozen mid-scroll).
- Exception: loading indicators and other motion that is essential and ends on its own.

```css
@layer components {
  @media (prefers-reduced-motion: no-preference) {
    .marquee-track {
      animation: marquee-scroll 30s linear infinite;
    }

    .marquee:where(:hover, :focus-within) .marquee-track {
      animation-play-state: paused;
    }
  }
}
```

#### Flashing (WCAG 2.3.1)

Priority: CRITICAL

- Prohibited: any animation that flashes more than 3 times in any one second — a repeating on/off cycle shorter than ~333ms (with `animation-direction: alternate`, two iterations make one cycle) that swaps opacity, `visibility`, background, color, or `filter` brightness between strongly contrasting states. This applies regardless of `prefers-reduced-motion`: photosensitive seizures happen to users who never set a preference, so a reduced-motion guard is not a mitigation.
- Required: attention states (errors, alerts, new-item highlights) use a single non-repeating transition or a slow pulse (cycle ≥ 1s, low contrast delta), never a blink. A red flash is the worst case — saturated red is called out separately in WCAG.

Avoid:

```css
@keyframes alert-blink {
  50% { opacity: 0; }
}

.alert {
  animation: alert-blink 200ms infinite;
}
```

### Contrast and Forced Colors

Priority: HIGH

- Required: respect `prefers-contrast: more` when styles reduce contrast (subtle borders, low-contrast placeholders) — strengthen them under the query.
- Required: do not break `forced-colors: active`. Never disable it (`forced-color-adjust: none`) except for color swatches whose color IS the content.
- In forced-colors mode, boundaries drawn with `background` or `box-shadow` disappear — Required: `border` (can be `transparent` normally) on elements whose shape must survive:

```css
.button {
  border: 1px solid transparent; /* becomes visible in forced-colors */
}
```

### Transparency — Stability: Experimental (safe-degrading)

Priority: MEDIUM

`prefers-reduced-transparency` is not Baseline — Firefox has not shipped it. It is the one Experimental feature this ruleset still states as Required, because its failure mode is inert rather than broken: an engine that does not know the query simply never matches it, leaving the base (transparent) styling in place. There is nothing to guard and nothing to fall back to, so generate it on every profile. Never make the *legible* state depend on the query matching — the base rule must already meet contrast on its own.

- Required: respect `prefers-reduced-transparency` on any element whose background relies on transparency or `backdrop-filter` for legibility (glass/frosted panels, translucent overlays) — raise the background's opacity or fall back to a solid token under the query instead of leaving low-vision users to fight reduced contrast the OS already told the page they don't want.

```css
@media (prefers-reduced-transparency: reduce) {
  @layer components {
    .glass-panel {
      background: var(--color-surface);
      backdrop-filter: none;
    }
  }
}
```

### Zoom and Scaling

Priority: HIGH

- Prohibited: any zoom-blocking technique (`user-scalable=no`, `maximum-scale=1` guidance, `touch-action` abuse).
- Required: layouts survive 200% zoom and 400% reflow — no fixed pixel heights on text containers; prefer `min-block-size` over `block-size` for text-bearing boxes.
- Required: `rem` for font sizes and type-related tokens so user font-size preferences apply.
- Prohibited: `text-size-adjust: none` (or `-webkit-text-size-adjust: none`) — it stops mobile browsers from honoring the user's text-size setting (WCAG 1.4.4). Resets that set it to `100%` are fine: that only disables the landscape auto-inflation heuristic.
- Prohibited: locking orientation in CSS (WCAG 1.3.4) — rotating `body`/the root under `@media (orientation: …)`, or hiding content behind an "rotate your device" overlay. `orientation` queries may rearrange a layout; they must never make content unavailable in one orientation. Exception: content where one orientation is essential (a piano keyboard, a check-deposit capture), documented at the use site.

### Semantic HTML Compatibility

Priority: MEDIUM

- Never use CSS to fake semantics (a styled `div` where `button` belongs). Flag the HTML instead.
- Never reorder meaningfully with `order` / `flex-direction: *-reverse` / `grid-auto-flow: dense` when the visual order must match focus/reading order. `dense` backfills gaps with later items, so the visual order of a grid of links or cards drifts from the tab order.
- `reading-flow`/`reading-order` — Stability: Experimental, single-engine. Never generate unless explicitly requested; the underlying rule above (visual order must not diverge from focus/reading order) applies regardless of whether `reading-flow` is available — it is a future tool for stating the intended order explicitly, not a license to reorder with `order` in the meantime.
- Never remove content from the accessibility tree for styling reasons (`display: none` on content that should remain readable) — use the visually-hidden utility in `utilities`. Required: use this exact utility rather than re-deriving one; it becomes visible again when it (or a descendant) receives focus, so skip links work.

```css
@layer utilities {
  /* one purpose across several declarations — the documented exception to the
     single-declaration utility contract; the 1px values are structural, not spacing */
  .visually-hidden:not(:focus-within, :active) {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
```

## Performance

### Selectors

Priority: MEDIUM

- Prohibited: universal descendant patterns (`.app * `), selector chains > 3 compounds, unanchored `:has()`.
- Prefer a single class per rule; prefer `:is()`/`:where()` grouping over repeated long selectors.

### Animation Cost

Priority: HIGH

- Prefer `transform` (or `translate`/`scale`/`rotate`) and `opacity` for movement and fade. They need neither layout nor paint, so engines can run them off the main thread and they stay smooth under load.
- Prohibited: animating layout properties (`width`, `height`, `top`, `left`, `margin`, `padding`, `font-size`) and `transition: all`. This is the actual constraint: layout-triggering properties force reflow on every frame.
- Paint-only properties (`color`, `background-color`, `border-color`, `box-shadow`, `filter`) are permitted for short state transitions — they repaint but do not reflow. Keep them off large surfaces and out of long-running loops.
- Registered custom properties are permitted and often preferable — a `@property`-registered `--angle` or `--density` driving a gradient or a set of derived values is one interpolation instead of many ([rules-advanced.md](rules-advanced.md), `@property`). `display`/`overlay` transitions with `transition-behavior: allow-discrete` are likewise permitted, though not every engine runs them ([rules-advanced.md](rules-advanced.md), `@starting-style`).
- Required: list transitioned properties explicitly:

```css
.card {
  transition: transform 200ms ease-out, opacity 200ms ease-out;
}
```

- Prefer `linear()` easing (Stable) for spring, bounce, and elastic curves, stored as a token, over extra `@keyframes` stops that fake the overshoot or a JS spring library driving per-frame styles. `linear()` runs the curve on the compositor like any other easing.

```css
@layer tokens {
  :root {
    --ease-spring: linear(0, 0.36 9%, 0.94 21%, 1.09 30%, 1.03 41%, 0.99 55%, 1);
  }
}

@layer components {
  @media (prefers-reduced-motion: no-preference) {
    .toast {
      transition: transform 400ms var(--ease-spring);
    }
  }
}
```

- Never use `will-change` as a default. Apply it only for a measured problem, just before the animation starts, and remove it after — a permanent `will-change` holds a compositor layer for the life of the element.

#### Containing Block Side Effect

- Required: before adding any of these to an element, check for `position: fixed` descendants anywhere inside it. Each creates a new containing block, so the descendant resolves `fixed` positioning against that ancestor instead of the viewport, breaking modals, tooltips, and sticky overlays nested inside animated cards/lists:
  - `transform`, `translate`, `scale`, `rotate`, `filter`, `backdrop-filter` or `perspective` with any value except `none`, including ones with no visible effect (`scale: 1`, `translate: 0 0`). `none` is safe, so an element that only gets a `transform` on `:hover` has the conflict only while hovered.
  - `will-change` naming one of those properties, even while the element is idle (`will-change: opacity` does not).
  - `contain: layout`, `paint`, `content` or `strict`, and `content-visibility: auto`.
- Required: when this conflict exists, either animate on a wrapper that has no `position: fixed` descendants, or render the fixed-position element outside the animated ancestor (portal/late-DOM placement) instead of removing the animation.

### Rendering Containment

Priority: MEDIUM

- Prefer `contain: layout style` (or `content`) on self-contained, repeated components (cards, list items) whose internals cannot affect outside layout.
- Prefer `content-visibility: auto` with `contain-intrinsic-block-size` on long off-screen sections:

```css
.feed-section {
  content-visibility: auto;
  contain-intrinsic-block-size: auto 40rem;
}
```

- Never apply paint containment (`contain: paint`, `content` or `strict`, or `content-visibility: auto`) to an element whose children must overflow it, such as an absolutely positioned tooltip: it clips them. `contain: layout style` does not clip. Top-layer content (a showing `[popover]`, a modal `<dialog>`) escapes the clipping either way.
- Layout and paint containment also capture `position: fixed` descendants (see [Containing Block Side Effect](#containing-block-side-effect)).

### Reflow Discipline

Priority: MEDIUM

- Prefer `aspect-ratio` + reserved space (`contain-intrinsic-size`, explicit grid tracks) so async content (images, embeds, fonts) does not shift layout.
- Required: `font-display: swap` or `optional` on `@font-face`; prefer `size-adjust` metrics overrides on fallback fonts for zero-CLS font loading.
- Required: `@font-face` `src` lists `woff2` only, with `format("woff2")`. Every engine in the `modern`, `evergreen`, and `enterprise` profiles supports it, and it is the smallest format. Never list `eot`, `svg`, or `truetype`/`opentype` sources — no supported engine picks them over `woff2`, so they are dead bytes in the stylesheet and dead files on the server. Exception: `legacy`, where a `woff` source after `woff2` is permitted only if the project's targets include an engine without `woff2`.
- Prefer a variable font (one `woff2` file with a `font-weight` range in the `@font-face` descriptor) over several static weights when the design uses three or more weights of one family.

```css
@layer tokens {
  @font-face {
    font-family: "Inter";
    src: url("/fonts/inter-var.woff2") format("woff2");
    font-weight: 100 900;
    font-display: swap;
  }
}
```
- Prefer `scrollbar-gutter: stable` on containers whose content can toggle between scrollable and non-scrollable (e.g. a panel that grows past its viewport on some states) — reserves the scrollbar's space up front so its appearance doesn't shift adjacent layout.

```css
@layer components {
  .panel-body {
    scrollbar-gutter: stable;
  }
}
```
