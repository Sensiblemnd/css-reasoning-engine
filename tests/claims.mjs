#!/usr/bin/env node
// Check the rules' factual claims about CSS behavior in real browsers.
//
//   node tests/claims.mjs                    # run in installed Chromium and Firefox
//   node tests/claims.mjs --self-test        # offline: quoted wording still exists
//   CHROME_PATH=/path FIREFOX_PATH=/path node tests/claims.mjs
//   REQUIRE_BROWSER=1 node tests/claims.mjs  # a missing browser is a failure (CI)
//
// The linter checks that examples follow the rules. It cannot tell whether a
// rule is TRUE. Each claim here names the file it backs and quotes its
// wording, so:
//   - a false claim fails in the browser
//   - editing the wording fails the quote check until the claim is re-read
//
// `example` pulls the real css block out of the Markdown file (the first
// non-skipped block containing the given text), so the published example is
// what runs, not a copy that can drift from it.
//
// `needs` is a CSS.supports() condition. A browser without the feature skips
// the claim with a note; a claim that no browser could run is a failure.
//
// Chromium and Firefox only. A pass says nothing about Safari.
//
// Zero dependencies: Node 18+ and installed browsers.

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const REFS = "skills/shared/references";

// Each `run` executes in the page. Helpers: mount(css, html), $(selector),
// cs(selector) for computed style, frame() to wait for rendering.
const CLAIMS = [
  {
    id: "fixed-containing-block",
    file: `${REFS}/rules-a11y-performance.md`,
    quote: "`none` is safe",
    run: async ({ mount, $, frame }) => {
      const captures = async (decl) => {
        mount(`.p { margin: 100px 0 0 100px; inline-size: 200px; block-size: 200px; ${decl} } .f { position: fixed; inset: 0 auto auto 0; }`, `<div class="p"><div class="f">x</div></div>`);
        await frame();
        return $(".f").getBoundingClientRect().left === 100;
      };
      const wrong = [];
      for (const d of ["transform: scale(1)", "translate: 0 0", "scale: 1", "rotate: 0deg", "filter: opacity(1)", "backdrop-filter: blur(1px)", "perspective: 100px", "will-change: transform", "contain: layout", "contain: paint", "contain: content", "contain: strict", "content-visibility: auto"]) {
        if (!(await captures(d))) wrong.push(`${d} should capture`);
      }
      for (const d of ["transform: none", "filter: none", "perspective: none", "backdrop-filter: none", "will-change: opacity", "contain: style"]) {
        if (await captures(d)) wrong.push(`${d} should not capture`);
      }
      return wrong;
    },
    expect: [],
  },
  {
    id: "paint-containment-clips",
    file: `${REFS}/rules-a11y-performance.md`,
    quote: "`contain: layout style` does not clip",
    run: async ({ mount, frame }) => {
      const visible = async (decl) => {
        mount(`.p { inline-size: 50px; block-size: 50px; ${decl} } .k { inline-size: 200px; block-size: 20px; }`, `<div class="p"><div class="k"></div></div>`);
        await frame();
        return document.elementFromPoint(150, 10)?.className === "k";
      };
      return [await visible("contain: layout style"), await visible("contain: paint"), await visible("contain: content"), await visible("content-visibility: auto")];
    },
    expect: [true, false, false, false],
  },
  {
    id: "top-layer-escapes-containment",
    file: `${REFS}/rules-a11y-performance.md`,
    quote: "escapes the clipping either way",
    run: async ({ mount, $, frame }) => {
      mount(`.p { inline-size: 50px; block-size: 50px; contain: paint; } #pop { inset: 0 auto auto 200px; margin: 0; border: 0; inline-size: 50px; block-size: 50px; }`, `<div class="p"><div id="pop" popover>x</div></div>`);
      $("#pop").showPopover();
      await frame();
      return document.elementFromPoint(220, 20)?.id;
    },
    expect: "pop",
  },
  {
    id: "scope-specificity",
    file: `${REFS}/rules-architecture.md`,
    quote: "behaves like `:where(:scope)` and adds nothing",
    run: ({ mount, cs }) => {
      const beatsElementSelector = (sel) => {
        mount(`@scope (.card) { ${sel} { color: rgb(1, 1, 1); } } div { color: rgb(2, 2, 2); }`, `<div class="card on">x</div>`);
        return cs(".card").color === "rgb(1, 1, 1)";
      };
      return [beatsElementSelector(":scope"), beatsElementSelector("&"), beatsElementSelector(":scope.on")];
    },
    expect: [true, false, true],
  },
  {
    id: "timeline-scope-example-works",
    file: `${REFS}/rules-advanced.md`,
    quote: "On the animated element itself it does nothing",
    example: "timeline-scope: --article",
    run: async ({ mount, cs, frame, example }) => {
      const css = `.progress-bar { position: fixed; } .article { block-size: 3000px; } .gap { block-size: 500px; }`;
      const html = `<div class="article-shell"><div class="progress-bar">x</div><div class="gap"></div><article class="article"></article><div class="gap"></div></div>`;
      const middle = async (sheet) => {
        mount(css + sheet, html);
        scrollTo(0, 500 + (3000 - innerHeight) / 2);
        await frame();
        return Math.round(Number.parseFloat(cs(".progress-bar").scale) * 100) / 100 || null; // scroll offsets are fractional
      };
      const onSelf = example.replace(".article-shell", ".progress-bar");
      return [await middle(example), await middle(onSelf)];
    },
    expect: [0.5, null],
  },
  {
    id: "animation-shorthand-resets-timeline",
    file: `${REFS}/rules-advanced.md`,
    quote: "after the `animation` shorthand, which resets both",
    run: ({ mount, cs }) => {
      mount(`.a { animation-timeline: --t; animation-range: contain; animation: x 1s; }`, `<div class="a">x</div>`);
      return [cs(".a").animationTimeline, cs(".a").animationRangeStart];
    },
    expect: ["auto", "normal"],
  },
  {
    id: "unregistered-property-does-not-interpolate",
    file: `${REFS}/rules-advanced.md`,
    quote: "an unregistered custom property has no type",
    run: ({ mount, $, cs }) => {
      mount(`@property --reg { syntax: "<number>"; inherits: false; initial-value: 0; } @keyframes k { from { --reg: 0; --raw: 0; } to { --reg: 1; --raw: 1; } } .a { animation: k 1s linear paused; animation-delay: -0.25s; }`, `<div class="a">x</div>`);
      $(".a").getAnimations();
      return [cs(".a").getPropertyValue("--reg").trim(), cs(".a").getPropertyValue("--raw").trim()];
    },
    expect: ["0.25", "0"],
  },
  {
    id: "universal-margin-reset-uncenters-dialog",
    file: `${REFS}/rules-architecture.md`,
    quote: "both render pinned to the top-left corner",
    run: ({ mount, $ }) => {
      const left = (css) => {
        mount(css, `<dialog>x</dialog>`);
        $("dialog").showModal();
        return $("dialog").getBoundingClientRect().left;
      };
      return [left("") > 0, left("* { margin: 0; }")];
    },
    expect: [true, 0],
  },
  {
    id: "page-rule-beats-host",
    file: `${REFS}/rules-architecture.md`,
    quote: "page styles beat a shadow root's `:host`",
    run: ({ mount, $, cs }) => {
      mount(`@layer reset { * { margin: 0; } }`, `<x-card></x-card>`);
      $("x-card").attachShadow({ mode: "open" }).innerHTML = `<style>:host { display: block; margin: 9px; }</style>`;
      return cs("x-card").marginTop;
    },
    expect: "0px",
  },
  {
    id: "overflow-hidden-breaks-sticky",
    file: `${REFS}/rules-layout.md`,
    quote: "silently breaks `position: sticky` on every descendant",
    run: async ({ mount, $, frame }) => {
      const stuck = async (overflow) => {
        mount(`.p { overflow: ${overflow}; block-size: 3000px; } .s { position: sticky; inset-block-start: 0; }`, `<div class="p"><div class="s">x</div></div>`);
        scrollTo(0, 500);
        await frame();
        return $(".s").getBoundingClientRect().top === 0;
      };
      return [await stuck("clip"), await stuck("hidden")];
    },
    expect: [true, false],
  },
  {
    id: "display-contents-hides-replaced",
    file: `${REFS}/rules-layout.md`,
    quote: "behave as `display: none`",
    run: ({ mount, $ }) => {
      mount(`input { display: contents; }`, `<input value="x">`);
      return $("input").getClientRects().length;
    },
    expect: 0,
  },
  {
    id: "nested-has-is-invalid",
    file: `${REFS}/rules-layout.md`,
    quote: "Both make the selector invalid",
    run: () => [CSS.supports("selector(a:has(b))"), CSS.supports("selector(a:has(b:has(c)))"), CSS.supports("selector(a:has(::before))")],
    expect: [true, false, false],
  },
  {
    id: "style-query-has-no-supports-test",
    file: `${REFS}/rules-layout.md`,
    quote: "There is no valid `@supports` test for it",
    run: ({ mount, cs }) => {
      mount(`@supports style(--a: b) { div { color: rgb(1, 1, 1); } }`, `<div>x</div>`);
      return cs("div").color === "rgb(1, 1, 1)";
    },
    expect: false,
  },
  {
    id: "unknown-popover-value-is-manual",
    file: `${REFS}/rules-interaction.md`,
    quote: "treats the unknown value as `popover=\"manual\"`",
    run: ({ mount, $ }) => {
      mount("", `<div popover="not-a-value">x</div>`);
      return $("div").popover;
    },
    expect: "manual",
  },
  {
    id: "mask-keeps-hit-area",
    file: `${REFS}/rules-advanced.md`,
    quote: "a mask does **not** change the hit area",
    run: async ({ mount, frame }) => {
      const hit = async (decl) => {
        mount(`button { position: fixed; inset: 0 auto auto 0; inline-size: 100px; block-size: 100px; ${decl} }`, `<button>x</button>`);
        await frame();
        return document.elementFromPoint(75, 50)?.localName === "button";
      };
      return [await hit("mask-image: linear-gradient(to right, black 50%, transparent 50%)"), await hit("clip-path: inset(0 50% 0 0)")];
    },
    expect: [true, false],
  },
  {
    id: "corner-shape-cuts-hit-area",
    file: `${REFS}/rules-advanced.md`,
    quote: "clicks in a cut-away corner miss the element",
    needs: "corner-shape: notch",
    run: async ({ mount, frame }) => {
      mount(`button { position: fixed; inset: 0 auto auto 0; inline-size: 100px; block-size: 100px; border: 0; border-radius: 30px; corner-shape: notch; }`, `<button>x</button>`);
      await frame();
      return [document.elementFromPoint(10, 10)?.localName === "button", document.elementFromPoint(50, 50)?.localName === "button"];
    },
    expect: [false, true],
  },
  {
    id: "shapes-need-matching-functions",
    file: `${REFS}/rules-advanced.md`,
    quote: "shapes animate only between the same function with matching arguments",
    run: ({ mount, cs }) => {
      const quarter = (from, to) => {
        mount(`@keyframes k { from { clip-path: ${from}; } to { clip-path: ${to}; } } .a { animation: k 1s linear -0.25s paused; }`, `<div class="a">x</div>`);
        return cs(".a").clipPath;
      };
      const snaps = (from, to) => quarter(from, to) === quarter(from, from);
      return [
        snaps("inset(0px)", "inset(40px)"),
        snaps("inset(0px)", "circle(40px)"),
        snaps("polygon(0px 0px, 9px 0px, 9px 9px)", "polygon(0px 0px, 9px 0px, 9px 9px, 0px 9px)"),
      ];
    },
    expect: [false, true, true],
  },
  {
    id: "property-registration-requires-descriptors",
    file: `${REFS}/rules-advanced.md`,
    quote: "leaving it out also drops the whole `@property` rule silently",
    run: ({ mount, cs }) => {
      // A registered <length> computes 1em to px; an unregistered one keeps "1em".
      const registered = (name, body) => {
        mount(`@property ${name} { ${body} } .a { font-size: 10px; ${name}: 1em; }`, `<div class="a">x</div>`);
        return cs(".a").getPropertyValue(name).trim() === "10px";
      };
      return [
        registered("--ok", `syntax: "<length>"; inherits: false; initial-value: 0px;`),
        registered("--no-inherits", `syntax: "<length>"; initial-value: 0px;`),
        registered("--no-initial", `syntax: "<length>"; inherits: false;`),
      ];
    },
    expect: [true, false, false],
  },
  {
    id: "invalid-registered-value-fallback",
    file: `${REFS}/rules-advanced.md`,
    quote: "or to the parent's value when `inherits: true`",
    run: ({ mount, cs }) => {
      mount(`@property --own { syntax: "<length>"; inherits: false; initial-value: 1px; } @property --inh { syntax: "<length>"; inherits: true; initial-value: 1px; } .p { --own: 5px; --inh: 5px; } .a { --own: red; --inh: red; }`, `<div class="p"><div class="a">x</div></div>`);
      return [cs(".a").getPropertyValue("--own").trim(), cs(".a").getPropertyValue("--inh").trim()];
    },
    expect: ["1px", "5px"],
  },
  {
    id: "unregistered-transition-never-starts",
    file: `${REFS}/rules-advanced.md`,
    quote: "A transition on one never starts and the value changes at once",
    run: async ({ mount, $, cs, frame }) => {
      mount(`@property --typed { syntax: "<number>"; inherits: false; initial-value: 0; } .a { --typed: 0; --raw: 0; transition: --typed 60s, --raw 60s; } .a.on { --typed: 1; --raw: 1; }`, `<div class="a">x</div>`);
      await frame();
      $(".a").classList.add("on");
      const raw = cs(".a").getPropertyValue("--raw").trim();
      return [raw, $(".a").getAnimations().map((a) => a.transitionProperty)];
    },
    expect: ["1", ["--typed"]],
  },
  {
    id: "popover-entry-animates-everywhere",
    file: `${REFS}/rules-advanced.md`,
    quote: "Entry animations work in every engine",
    example: "@starting-style",
    run: async ({ mount, $, frame, example }) => {
      mount(example, `<div class="menu" popover>x</div>`);
      await frame();
      $(".menu").showPopover();
      await frame();
      return $(".menu").getAnimations().some((a) => a.transitionProperty === "opacity");
    },
    expect: true,
  },
  {
    // Fails when Firefox starts to animate exits or another engine gets
    // `overlay`: the rule and the browser-profiles.md rows need updating then.
    id: "popover-exit-is-chromium-only",
    file: `${REFS}/rules-advanced.md`,
    quote: "Firefox can't transition `display`, and only Chromium supports `overlay`",
    example: "@starting-style",
    run: async ({ mount, $, cs, frame, example }) => {
      mount(example.replaceAll("200ms", "60s"), `<div class="menu" popover>x</div>`);
      const menu = $(".menu");
      menu.showPopover();
      await frame();
      for (const a of menu.getAnimations()) a.finish();
      menu.hidePopover();
      await frame();
      const stillShown = cs(".menu").display !== "none";
      const chromium = navigator.userAgent.includes("Chrome/");
      return [stillShown === chromium, CSS.supports("overlay: auto") === chromium];
    },
    expect: [true, true],
  },
  {
    id: "important-reverses-layers",
    file: `${REFS}/rules-architecture.md`,
    quote: "an important declaration in `reset` beats an important declaration in `overrides`",
    run: ({ mount, cs }) => {
      const width = (flag, extra = "") => {
        mount(`@layer reset, overrides; @layer reset { .a { inline-size: 10px ${flag}; } } @layer overrides { .a { inline-size: 20px ${flag}; } } ${extra}`, `<div class="a">x</div>`);
        return cs(".a").inlineSize;
      };
      return [width(""), width("!important"), width("!important", ".a { inline-size: 30px !important; }")];
    },
    expect: ["20px", "10px", "10px"],
  },
  {
    id: "revert-layer-example-works",
    file: `${REFS}/rules-architecture.md`,
    quote: "rolls back to the components-layer value, not the UA default",
    example: "padding-block: revert-layer",
    run: ({ mount, cs, example }) => {
      mount(`:root { --space-m: 7px; } ${example}`, `<div class="card">x</div>`);
      return cs(".card").paddingTop;
    },
    expect: "7px",
  },
  {
    id: "slotted-loses-to-page",
    file: `${REFS}/rules-architecture.md`,
    quote: "it loses to the page's own rules for that content",
    run: ({ mount, $, cs }) => {
      mount(`@layer base { p { margin: 3px; } }`, `<x-card><p>x</p></x-card>`);
      $("x-card").attachShadow({ mode: "open" }).innerHTML = `<style>::slotted(p) { margin: 9px; padding: 9px; }</style><slot></slot>`;
      return [cs("p").marginTop, cs("p").paddingTop, cs("x-card").display];
    },
    expect: ["3px", "9px", "inline"],
  },
  {
    id: "contents-button-not-focusable",
    file: `${REFS}/rules-layout.md`,
    quote: "it can't be focused at all",
    run: ({ mount, $ }) => {
      const focuses = (css) => {
        mount(css, `<button>x</button>`);
        $("button").focus();
        return document.activeElement === $("button");
      };
      return [focuses(""), focuses("button { display: contents; }")];
    },
    expect: [true, false],
  },
  {
    id: "forgiving-nested-has-never-matches",
    file: `${REFS}/rules-layout.md`,
    quote: "because those forgive invalid arguments, but it never matches anything",
    // Tested in a stylesheet: CSS.supports() reports the forgiven selectors as
    // unsupported, although the rule survives parsing.
    run: ({ mount, $ }) => [":is", ":where", ":not"].map((f) => {
      const sel = `.a:has(${f}(b:has(i)))`;
      mount(`${sel} { color: red; }`, `<div class="a"><b><i></i></b></div>`);
      const survives = document.head.lastChild.sheet.cssRules.length === 1;
      return [survives, survives && $(".a").matches(sel)];
    }),
    expect: [[true, false], [true, false], [false, false]],
  },
  {
    // Overlay scrollbars (headless Firefox) take no space, so there both sides are 0.
    id: "viewport-width-ignores-scrollbar",
    file: `${REFS}/rules-layout.md`,
    quote: "By default every viewport-width unit is measured as if classic scrollbars don't exist",
    run: ({ mount, $ }) => ["100vw", "100dvw", "100svw", "100lvw"].map((w) => {
      mount(`.a { inline-size: ${w}; block-size: 3000px; }`, `<div class="a">x</div>`);
      return $(".a").offsetWidth === innerWidth;
    }),
    expect: [true, true, true, true],
  },
  {
    id: "dir-matches-inherited-direction",
    file: `${REFS}/rules-layout.md`,
    quote: "Required: `:dir(rtl)` / `:dir(ltr)` for the styles logical properties cannot express",
    run: ({ mount, $ }) => {
      mount("", `<div dir="rtl"><p>x</p></div>`);
      return [$("p").matches(":dir(rtl)"), $("p").matches(`[dir="rtl"]`)];
    },
    expect: [true, false],
  },
  {
    id: "flex-splits-running-text",
    file: `${REFS}/rules-layout.md`,
    quote: "Each text run and each inline element becomes a separate item",
    run: ({ mount, $ }) => {
      const width = (display) => {
        mount(`p { display: ${display}; inline-size: max-content; }`, `<p>one <b>two</b> three</p>`);
        return $("p").getBoundingClientRect().width;
      };
      return width("flex") < width("block");
    },
    expect: true,
  },
  {
    id: "round-interval-zero",
    file: `${REFS}/rules-color-typography.md`,
    quote: "`0px` makes the result `0px`, so the text disappears, and a unitless `0` makes the declaration invalid",
    run: ({ mount, cs }) => ["0px", "0"].map((step) => {
      mount(`.p { font-size: 30px; } .a { --step: ${step}; font-size: round(down, 20px, var(--step)); }`, `<div class="p"><div class="a">x</div></div>`);
      return cs(".a").fontSize;
    }),
    expect: ["0px", "30px"], // 30px is inherited: the declaration was invalid
  },
  {
    id: "text-box-trim-skips-flex",
    file: `${REFS}/rules-color-typography.md`,
    quote: "It has no effect on a flex or grid container",
    needs: "text-box-trim: trim-both",
    example: "text-box-trim: trim-both",
    run: ({ mount, $, example }) => {
      const trims = (display) => {
        const height = (css) => {
          mount(`.button-label { line-height: 40px; } ${css}`, `<span class="button-label">Save</span>`);
          return $(".button-label").getBoundingClientRect().height;
        };
        return height(example.replace("display: block", `display: ${display}`)) < height(`.button-label { display: ${display}; }`);
      };
      return [trims("block"), trims("inline-flex"), trims("grid")];
    },
    expect: [true, false, false],
  },
  {
    id: "unit-line-height-inherits-fixed",
    file: `${REFS}/rules-color-typography.md`,
    quote: "is computed once and inherited as a fixed length",
    run: ({ mount, cs }) => ["1.5", "1.5em", "150%"].map((lh) => {
      mount(`.p { font-size: 10px; line-height: ${lh}; } .a { font-size: 40px; }`, `<div class="p"><div class="a">x</div></div>`);
      return cs(".a").lineHeight;
    }),
    expect: ["60px", "15px", "15px"],
  },
  {
    id: "flex-truncation-needs-min-size",
    file: `${REFS}/rules-color-typography.md`,
    quote: "or the item grows to fit the text and never truncates",
    example: "text-overflow: ellipsis",
    run: ({ mount, $, example }) => ["0", "auto"].map((min) => {
      mount(`.row { display: flex; inline-size: 100px; } ${example.replace("min-inline-size: 0", `min-inline-size: ${min}`)}`, `<div class="row"><span class="file-name">a-very-long-file-name-that-cannot-fit-in-the-row.txt</span></div>`);
      return $(".file-name").getBoundingClientRect().width <= 100;
    }),
    expect: [true, false],
  },
  {
    id: "legacy-invalid-fallback",
    file: `${REFS}/rules-forms.md`,
    quote: "the selector matches every empty required field, checkbox and select on page load",
    example: "[placeholder]:not(:placeholder-shown)",
    run: ({ mount, $, example }) => {
      // `color` instead of `border-color`: Chromium ignores borders on a native checkbox.
      const flagged = (css, html) => {
        mount(`:root { --color-danger: rgb(255, 0, 0); } ${css.replace("border-color", "color")}`, html);
        return getComputedStyle($(".field")).color === "rgb(255, 0, 0)";
      };
      const plain = `<input class="field" required>`;
      const box = `<input class="field" type="checkbox" required>`;
      const select = `<select class="field" required><option value="">x</option></select>`;
      const empty = `<input class="field" type="email" placeholder="x" required>`;
      const typed = `<input class="field" type="email" placeholder="x" value="nope" required>`;
      const ungated = example.replace("[placeholder]:not", ":not");
      return [
        [plain, box, select, empty, typed].map((h) => flagged(example, h)),
        [plain, box, select].map((h) => flagged(ungated, h)),
      ];
    },
    expect: [[false, false, false, false, true], [true, true, true]],
  },
  {
    id: "user-invalid-waits",
    file: `${REFS}/rules-forms.md`,
    quote: "it matches immediately on page load",
    run: ({ mount, $ }) => {
      mount("", `<input required>`);
      return [$("input").matches(":invalid"), $("input").matches(":user-invalid")];
    },
    expect: [true, false],
  },
  {
    id: "controls-do-not-inherit-font",
    file: `${REFS}/rules-forms.md`,
    quote: "Browsers do not let form controls inherit the page font",
    run: ({ mount }) => {
      mount(`body { font-size: 30px; }`, `<input><select></select><textarea></textarea><button>x</button>`);
      const sizes = [...document.body.children].map((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      return sizes.every((s) => s < 16);
    },
    expect: true,
  },
  {
    // Measured on the content, not with getComputedStyle(…, "::details-content"):
    // Firefox reports the end value there while the fade is still running.
    id: "disclosure-fades-both-ways",
    file: `${REFS}/rules-interaction.md`,
    quote: "Without it the content is hidden the moment the disclosure closes, so only the opening fades",
    example: ".disclosure::details-content",
    run: async ({ mount, $, cs, frame, example }) => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const shownWhileClosing = async (css) => {
        mount(`p { opacity: inherit; } ${css.replaceAll("200ms", "600ms")}`, `<details class="disclosure"><summary>s</summary><p>x</p></details>`);
        await frame();
        $("details").open = true;
        await wait(200);
        const opening = Number(cs("p").opacity);
        await wait(600);
        $("details").open = false;
        await wait(100);
        return [opening > 0 && opening < 1, $("p").checkVisibility({ contentVisibilityAuto: true })];
      };
      return [await shownWhileClosing(example), await shownWhileClosing(example.replace(/, content-visibility[^;]*/, ""))];
    },
    expect: [[true, true], [true, false]],
  },
  {
    id: "open-does-not-match-popovers",
    file: `${REFS}/rules-interaction.md`,
    quote: "`:open` does **not** match popovers",
    needs: "selector(:open)",
    run: ({ mount, $ }) => {
      mount("", `<div popover>x</div><dialog>x</dialog><details open><summary>x</summary></details>`);
      $("[popover]").showPopover();
      $("dialog").show();
      return ["[popover]", "dialog", "details"].map((s) => $(s).matches(":open"));
    },
    expect: [false, true, true],
  },
  {
    id: "unknown-pseudo-drops-selector-list",
    file: `${REFS}/rules-interaction.md`,
    quote: "one unknown pseudo-element invalidates the whole list",
    run: ({ mount, cs }) => {
      mount(`.a, .a::not-a-pseudo { color: rgb(1, 1, 1); }`, `<div class="a">x</div>`);
      return cs(".a").color === "rgb(1, 1, 1)";
    },
    expect: false,
  },
  {
    id: "benchmark-trap-1-important-decides",
    file: "tests/benchmarks/README.md",
    quote: "Trap 1's decides which shadow renders",
    source: "tests/benchmarks/product-card.css",
    run: ({ source }) => {
      // Read the winner from the parsed declaration block; :hover can't be
      // forced from script.
      const shadow = (css) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        return [...sheet.cssRules].find((r) => r.selectorText === ".card:hover").style.boxShadow;
      };
      const blur = (s) => s.match(/\b(4|24)px/)?.[1];
      return [blur(shadow(source)), blur(shadow(source.replace(/\s*!important/g, "")))];
    },
    expect: ["4", "24"],
  },
  {
    id: "benchmark-trap-4-wins-either-way",
    file: "tests/benchmarks/README.md",
    quote: "The promo rule wins with or without `!important`",
    source: "tests/benchmarks/product-card.css",
    run: ({ mount, cs, source }) => {
      const html = `<div class="promo-active"><div class="card"><span class="badge badge-new">x</span></div></div>`;
      return [source, source.replace(/\s*!important/g, "")].map((css) => {
        mount(css, html);
        return cs(".badge").backgroundColor;
      });
    },
    expect: ["rgb(229, 57, 53)", "rgb(229, 57, 53)"],
  },
];

const read = (path) => readFileSync(join(REPO, path), "utf8");
// Wrapped prose and re-wrapped prose are the same claim.
const flat = (s) => s.replace(/\s+/g, " ");

function findExample(md, needle) {
  const blocks = [...md.matchAll(/(^|\n)([^\n]*)\n\s*\n?\s*```css\n([\s\S]*?)\n\s*```/g)];
  return blocks.find((m) => m[3].includes(needle) && !/^(Avoid|Never|Before|<!--\s*lint-skip)/i.test(m[2].trim()))?.[3] ?? null;
}

function checkWording() {
  const problems = [];
  for (const c of CLAIMS) {
    const text = read(c.file);
    if (!flat(text).includes(flat(c.quote))) problems.push(`${c.id}: ${c.file} no longer says "${c.quote}". Re-read the claim, then update the quote or the test`);
    if (c.example && !findExample(text, c.example)) problems.push(`${c.id}: no css example containing "${c.example}" in ${c.file}`);
  }
  return problems;
}

export const BROWSERS = [
  {
    name: "Chromium",
    env: "CHROME_PATH",
    paths: [
      "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    ],
    args: (profile) => [
      "--headless=new", "--disable-gpu", "--no-first-run", "--window-size=1280,900", `--user-data-dir=${profile}`,
      // CI containers can't use Chrome's sandbox; the page is our own.
      ...(process.env.CI ? ["--no-sandbox"] : []),
    ],
  },
  {
    name: "Firefox",
    env: "FIREFOX_PATH",
    paths: ["/usr/bin/firefox", "/Applications/Firefox.app/Contents/MacOS/firefox", "C:\\Program Files\\Mozilla Firefox\\firefox.exe"],
    args: (profile) => ["--headless", "--no-remote", "--window-size", "1280,900", "--profile", profile],
  },
];

const findBrowser = (b) => process.env[b.env] || b.paths.find((p) => existsSync(p)) || null;

function buildPage(claims) {
  const js = (v) => JSON.stringify(v ?? null).replace(/</g, "\\u003c");
  const entries = claims.map((c) => {
    const example = c.example ? findExample(read(c.file), c.example) : null;
    const source = c.source ? read(c.source) : null;
    return `{ id: ${js(c.id)}, needs: ${js(c.needs)}, example: ${js(example)}, source: ${js(source)}, run: ${c.run.toString().replace(/<\/script/gi, "<\\/script")} }`;
  });
  return `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module">
const mount = (css, html) => {
  scrollTo(0, 0);
  document.head.innerHTML = "<style>body { margin: 0; }</style><style></style>";
  document.head.lastChild.textContent = css;
  document.body.innerHTML = html;
};
const $ = (s) => document.querySelector(s);
const cs = (s) => getComputedStyle($(s));
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const results = {};
for (const c of [${entries.join(",\n")}]) {
  if (c.needs && !CSS.supports(c.needs)) { results[c.id] = { unsupported: true }; continue; }
  try { results[c.id] = { got: await c.run({ mount, $, cs, frame, example: c.example, source: c.source }) }; }
  catch (e) { results[c.id] = { error: String(e) }; }
}
const version = navigator.userAgent.match(/(Chrome|Firefox)\\/[\\d.]+/)?.[0] ?? "unknown browser";
await fetch("/results", { method: "POST", body: JSON.stringify({ version, results }) });
</script></body></html>`;
}

// Stop the browser and every helper it started, then wait until all are gone.
// Helpers outlive the main process briefly and would write to the profile
// folder while it is being deleted.
async function stop(child) {
  const signal = (sig) => {
    try {
      if (process.platform === "win32") return child.kill(sig);
      process.kill(-child.pid, sig);
      return true;
    } catch { return false; } // nothing left in the group
  };
  signal("SIGTERM");
  for (let i = 0; i < 50 && signal(0); i++) await new Promise((r) => setTimeout(r, 100));
  signal("SIGKILL");
}

// Serve the page on localhost and wait for it to post its results back.
// (--dump-dom would be simpler, but animation frames never fire there.)
export async function runInBrowser(browser, path, claims = CLAIMS) {
  const profile = mkdtempSync(join(tmpdir(), "css-claims-"));
  let child;
  let timer;
  const server = createServer();
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("no results after 60 seconds")), 60000);
      server.on("request", (req, res) => {
        if (req.method === "POST") {
          let body = "";
          req.on("data", (d) => { body += d; });
          req.on("end", () => { res.end(); resolve(JSON.parse(body)); });
        } else if (req.url === "/") {
          res.setHeader("content-type", "text/html");
          res.end(buildPage(claims));
        } else {
          res.statusCode = 404;
          res.end();
        }
      });
      server.listen(0, "127.0.0.1", () => {
        // Its own process group, so its helper processes can be stopped too.
        child = spawn(path, [...browser.args(profile), `http://127.0.0.1:${server.address().port}/`], { stdio: "ignore", detached: process.platform !== "win32" });
        child.on("error", reject);
        child.on("exit", (code) => reject(new Error(`the browser exited early (code ${code})`)));
      });
    });
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections?.();
    if (child?.pid) await stop(child);
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

async function main() {
  const wording = checkWording();
  for (const p of wording) console.log(`FAIL  ${p}`);
  if (!wording.length) console.log(`pass  claims: ${CLAIMS.length} claims match the wording they back`);
  if (process.argv.includes("--self-test")) return wording.length ? 1 : 0;

  let failed = wording.length;
  let ran = 0;
  const verified = new Set();
  for (const b of BROWSERS) {
    const path = findBrowser(b);
    if (!path) {
      const required = Boolean(process.env.REQUIRE_BROWSER);
      if (required) failed++;
      console.log(`${required ? "FAIL" : "SKIP"}  claims NOT verified in ${b.name}: not found (set ${b.env})`);
      continue;
    }
    let run;
    try {
      run = await runInBrowser(b, path);
      ran++;
    } catch (err) {
      failed++;
      console.log(`FAIL  could not run ${path}: ${err.message}`);
      continue;
    }
    let held = 0;
    const unsupported = [];
    for (const c of CLAIMS) {
      const r = run.results[c.id] ?? { error: "did not run" };
      if (r.unsupported) { unsupported.push(c.id); continue; }
      verified.add(c.id);
      if (!r.error && JSON.stringify(r.got) === JSON.stringify(c.expect)) { held++; continue; }
      failed++;
      console.log(`FAIL  ${run.version}: ${c.id} (${c.file}: "${c.quote}")`);
      console.log(r.error ? `        ${r.error}` : `        expected ${JSON.stringify(c.expect)}, got ${JSON.stringify(r.got)}`);
    }
    if (held + unsupported.length === CLAIMS.length) console.log(`pass  ${held} claims hold in ${run.version}`);
    if (unsupported.length) console.log(`note  ${run.version} lacks the feature for: ${unsupported.join(", ")}`);
  }
  // A claim no browser could run is not verified, whatever else passed.
  if (ran === BROWSERS.length) {
    for (const c of CLAIMS.filter((x) => !verified.has(x.id))) {
      failed++;
      console.log(`FAIL  ${c.id}: no browser here supports "${c.needs}", so it was never tested`);
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main());
