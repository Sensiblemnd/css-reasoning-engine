# Tests

A zero-dependency linter for the mechanically checkable subset of the rules in
`skills/shared/references/`. It exists so the rules can be enforced, not just
described, and so `docs/styles.css` cannot silently drift from the skills it
advertises. Two more scripts check the rules themselves: `claims.mjs` tests
what they say about CSS behavior in Chromium and Firefox, and `baseline-check.mjs`
compares their browser-support data with webstatus.dev.

| Question | Checked by | When |
| -------- | ---------- | ---- |
| Does our CSS follow the rules? | `lint.mjs` | every push |
| Are the rules' behavior claims true? | `claims.mjs` | every push and weekly |
| Do headings and support tables agree? | `baseline-check.mjs --self-test` | every push |
| Is the support data current? | `baseline-check.mjs` | weekly |

```sh
./tests/run.sh                    # everything except the live support check
./tests/run.sh --fast             # self-tests only: no browser, no network
node tests/lint.mjs path/to.css   # lint arbitrary files
node tests/lint.mjs skills/shared/references/*.md   # lint the css examples in Markdown
node tests/lint.mjs --list-rules  # rule ids and the reference file each enforces
```

Requires Node (no `package.json`, no install step).

## What it does and does not cover

The rules below are chosen for a near-zero false-positive rate. `--list-rules`
is the authoritative list; this table is prose around it.

| Rule | Enforces |
| ---- | -------- |
| `no-unlayered` | every rule lives in a cascade layer |
| `layer-order` | the order statement comes before any layer block or `@import … layer()`; no layer name outside the declared order (typos are named, e.g. "did you mean `components`?"); no anonymous `@layer { }`; no second order statement. A file without its own order is checked against the order declared by another file in the same run, so lint component files together with the entry stylesheet |
| `no-important` | `!important` only in the `overrides` layer |
| `no-id-selector` | no ID selectors |
| `no-literal-color` | components reference semantic tokens, not literals |
| `no-physical-property` | logical properties over physical ones |
| `no-transition-all` | never `transition: all` |
| `no-sass-concat` | `&-suffix` is invalid native CSS |
| `max-nesting-depth` | nesting depth ≤ 3 |
| `no-bare-vh` | `dvh`/`svh`/`lvh` for mobile-affected heights |
| `no-prefixed-media-range` | range syntax, not `min-width:`/`max-width:` |
| `no-vendor-prefix` | no prefixes for stable features |
| `no-unanchored-has` | `:has()` anchored to a specific selector |
| `no-forced-color-adjust-none` | never disable forced-colors |
| `no-outline-none` | never remove a focus indicator without replacing it; a `box-shadow`-only ring does not count (forced-colors mode removes it) |
| `max-selector-depth` | no deep descendant chains |
| `max-specificity` | selectors in the `components` layer stay at (0,2,0) or lower, with nesting, `:is()`/`:not()`/`:has()` arguments and `:where()` resolved; pseudo-elements don't count, and IDs are left to `no-id-selector` |
| `unregistered-animated-property` | `@property` registration before a custom property is interpolated |
| `no-layout-animation` | no transitioned/`@keyframes`-animated layout properties (`block-size`, `inset-*`, `margin`, …) |
| `no-invalid-supports-guard` | no `@supports` test that is invalid or detects nothing (`at-rule()`, `style()`, `result:`, `anchor-name`, `selector(::-webkit-scrollbar)`) |
| `no-text-size-adjust-none` | never block the user's text-size setting (`100%` is allowed) |
| `no-legacy-font-format` | no `eot`/`svg`/`truetype`/`opentype` sources in `@font-face` |
| `no-semantic-display-contents` | `display: contents` only on generic wrappers, never on a button, link, heading, list, table element, landmark, or replaced element (`img`, `video`, `input`…); resolves `:is()`/`:where()` and nested `&`, ignores pseudo-elements |
| `no-unit-line-height` | `line-height` is unitless (no `px`/`rem`/`em`/`%`) |
| `incomplete-line-clamp` | `-webkit-line-clamp` has `display: -webkit-box` + `-webkit-box-orient: vertical`; no lone unprefixed `line-clamp` |
| `no-root-overflow-x-hidden` | no `overflow-x`/`overflow-inline: hidden` on `html`/`body`/`:root` |
| `no-universal-reset` | only `box-sizing` on a page-wide universal selector (`*`, `*::before`, `:where(*)`, `html *`); scoped (`.stack > * + *`) and nested `*` are ignored |
| `no-viewport-full-width` | no `100vw`/`100dvw`/`100svw`/`100lvw` in `width`/`inline-size`/`min-*` (viewport-width units ignore the classic scrollbar); caps and fluid type are fine |
| `no-invalid-has` | no `:has()` inside `:has()` and no pseudo-element in its argument (the selector is invalid and the rule is dropped) |

`unregistered-animated-property` is the only rule that reads across files:
`@property` registrations are collected from every path in one invocation,
because a component's registrations usually live in a separate tokens file.
Linting a single file in isolation can therefore report a registration that
exists elsewhere — pass the whole set (`node tests/lint.mjs styles/**/*.css`)
when that matters.

It deliberately does **not** check the judgment rules — whether a token is
semantic rather than primitive, whether `@scope` is warranted, whether a
component boundary was violated in spirit, whether contrast passes AA. Those
stay with the `css-reviewer` skill. A clean lint run is a floor, not a pass.

It also does not check browser-profile compliance (is this feature allowed for
the resolved profile?). That needs Baseline data; see "Possible additions".

## Fixtures

`fixtures/violations.css` annotates each construct with the rule ids it should
trigger:

```css
/* expect: no-literal-color */
.literal-color {
  background: #1e40af;
}
```

`--self-test` compares the multiset of annotated ids against actual findings, so
a rule that stops firing (regression) and a rule that fires twice (false
positive) both fail the suite. It also fails if any rule has no fixture
coverage, which forces a fixture entry alongside every new rule.

`fixtures/compliant.css` must produce zero findings. It is the false-positive
guard: everything in it is CSS the `css-engineer` skill should be willing to
emit for the `modern` profile.

Multiset comparison is deliberate — it survives reformatting of the fixture. The
trade-off is that a rule firing the right number of times on the wrong lines is
not caught.

## Skill examples

The ```` ```css ```` blocks inside `skills/**/*.md` are what an AI copies most
faithfully, so `run.sh` lints them too. Passing a `.md` file to `lint.mjs`
extracts every css block, lints each one as its own stylesheet, and reports
findings at the Markdown line.

- **Skipped:** anti-examples — a block whose preceding line starts with
  `Avoid`, `Never`, or `Before`, or a block preceded by
  `<!-- lint-skip: reason -->`.
- **Relaxed:** `no-unlayered` does not apply, because examples are fragments
  that routinely omit the `@layer` wrapper (the `css-engineer` skill states
  emitted CSS must still be layered).

`fixtures/examples.md` self-tests the extraction and skip logic.

## Behavior claims

```sh
node tests/claims.mjs                                # installed Chrome/Chromium and Firefox
CHROME_PATH=/path/to/chrome node tests/claims.mjs    # a specific Chrome
FIREFOX_PATH=/path/to/firefox node tests/claims.mjs  # a specific Firefox
node tests/claims.mjs --self-test                    # wording check only, no browser
```

The linter checks that an example follows the rules, not that a rule is true.
A `timeline-scope` example once passed every lint rule while doing nothing at
all. `claims.mjs` runs factual statements such as "`transform: none` doesn't
capture fixed descendants" in headless Chromium and Firefox.

Each claim names the file it backs and quotes its wording, so editing that
sentence fails the suite until someone re-reads the claim. A claim can also
name an `example`, which is pulled from the Markdown file itself, so the
published example is what runs.

- **Add a claim** whenever a rule states how CSS behaves in a way that a wrong
  guess would get wrong: what a property creates, clips, resets or beats.
- **A feature one browser lacks** gets `needs: "<CSS.supports() condition>"`.
  That browser skips the claim and prints a `note`. A claim that no browser
  could run is a failure.
- **A rule that describes a difference between browsers** (popover exits animate
  only in Chromium) asserts the difference, so it fails when the other browser
  catches up and the rule needs an update.
- A missing browser prints `SKIP`. CI sets `REQUIRE_BROWSER=1`, which turns that
  into a failure for either browser.
- A pass says nothing about Safari, about phones, or about forced-colors mode,
  which the script can't switch on.
- Don't read a transition on `::details-content` with `getComputedStyle()`.
  Firefox reports the end value while the transition is still running.

## Benchmarks (not run by the suite)

`benchmarks/` holds fixtures that test the **skills** rather than the linter —
judgment the mechanical rules cannot check. Nothing in it runs automatically;
`run.sh` does not touch it. See [benchmarks/README.md](benchmarks/README.md).

`benchmarks/product-card.css` is the LogRocket refactor benchmark: one card with
seven planted pitfalls where the safe refactor is to *not* make the obvious
change. It is also the clearest illustration of why a clean lint run is a floor
— the linter reports 32 findings on it, and removing all three
`!important`s it flags changes which hover shadow renders.

## Directives

Comments recognised anywhere in a stylesheet:

```css
/* lint-layer-context: components */
```
Declares that the whole file is `@import`-ed into that layer, so `no-unlayered`
and `no-important` resolve correctly for one-file-per-component sheets that have
no `@layer` block of their own.

```css
/* lint-ignore: no-physical-property */
```
Silences the named rules for the next construct (within 3 lines). Use it for the
documented exceptions the reference files already allow — and write a comment
saying which exception applies.

## Adding a rule

1. Add an entry to `RULES` in `lint.mjs` with an `id` and a `doc` naming the
   reference file it enforces.
2. Add a construct to `fixtures/violations.css` with an `expect:` annotation.
   Add the inverse to `fixtures/compliant.css` too when the rule has a near-miss
   that must *not* fire.
3. Add a row to the table above.
4. Run `./tests/run.sh`. The suite fails if the rule has no fixture coverage.
5. Update the rule count in `docs/index.html` (the "Verified" section) — it is
   the one place a hardcoded count is kept, because a number reads better than a
   hedge in marketing copy. Nothing checks it automatically.

Keep the false-positive rate near zero. A linter that cries wolf gets disabled,
and then the rules stop being enforced at all.

## Baseline drift check

```sh
node tests/baseline-check.mjs                    # as of today (needs network)
node tests/baseline-check.mjs --date 2027-01-15  # as of another day
node tests/baseline-check.mjs --self-test        # offline; run.sh runs this
```

Checks every row of the Feature Stability tables in `browser-profiles.md`
against the live webstatus.dev API and reports:

- a row in the wrong tier (for example, a newly-available feature past its
  12-month Stable date, or a "Stable" feature webstatus.dev lists as limited)
- a feature that reached widely available but whose row doesn't say so, which
  means its capability needs flipping to `true` on `enterprise`
- a row whose newly-available date doesn't match

It ends with the next eight date-driven crossings. It reports; it never edits
the file, because the prose and exceptions stay hand-written. Each row names its
feature ids in an invisible comment (`<!-- ws: dir-pseudo -->`), or opts out
with a reason and the status that justifies it
(`<!-- ws-skip: tiered on rendering only; watch display-contents=limited -->`).
The check reports when that status changes, so a skipped row can't go stale
unseen. Use `watch none` only when webstatus.dev has no such feature.

It needs the network, so `run.sh` leaves it out. The
[weekly workflow](../.github/workflows/scheduled.yml) runs it, and a failed run
is the reminder to update the tables. It is zero-dependency (Node 18+ `fetch`).

The offline `--self-test`, which `run.sh` does run, fails when:

- a row has no annotation, or skips without a `watch`
- a `Stability: <tier>` heading in a `rules-*.md` file disagrees with the
  tables, or matches no row (add the row, or an entry in `HEADING_ALIASES`)

It also prints a `DUE` warning when an Emerging row passes its 12-month date.

## Possible additions

- **Browser-profile compliance.** The highest-value missing check: flag features
  that exceed the resolved profile. The ids in `browser-profiles.md` now map
  rows to webstatus.dev, but the linter would also need a CSS-feature → id
  table, so it is still open.
- **Computed checks.** Magic-number detection, WCAG AA contrast math on token pairs. Higher value, higher false-positive risk.
- **A stylelint config export**, for editor squiggles, once the rule set settles.
