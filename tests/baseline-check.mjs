#!/usr/bin/env node
// Check the Feature Stability tables in browser-profiles.md against live
// Baseline data from webstatus.dev, and report every row that has drifted.
//
//   node tests/baseline-check.mjs                    # check as of today
//   node tests/baseline-check.mjs --date 2027-01-15  # check as of another day
//   node tests/baseline-check.mjs --self-test        # offline; run by run.sh
//
// The live check needs the network, so run.sh runs only the offline half.
// .github/workflows/scheduled.yml runs the live check every week. It reports;
// it never rewrites the file. The dates and prose stay hand-written.
//
// The offline half also checks that every "Stability: <tier>" heading in the
// rules files agrees with the tables, and warns when an Emerging row has
// passed its 12-month Stable date.
//
// Each table row names its webstatus.dev feature ids in an HTML comment at
// the end of the Feature cell. Comments are invisible when rendered:
//
//   | `:dir()` <!-- ws: dir-pseudo --> | widely available (2026-06-07; ...) |
//   | `display: contents` <!-- ws-skip: tiered on rendering only; watch display-contents=limited --> | ... |
//
// A row with neither comment is reported as untracked. A skip is not a blind
// spot: `watch <id>=<status>` records the status that justified it, and the
// live check reports when webstatus.dev no longer says that. Where there is no
// feature to watch, write `watch none`.
//
// Zero dependencies: Node 18+ (global fetch).

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REFS = join(dirname(fileURLToPath(import.meta.url)), "../skills/shared/references");
const FILE = join(REFS, "browser-profiles.md");
const API = "https://api.webstatus.dev/v1/features?q=";
const STABLE_MONTHS = 12;

function parseArgs(argv) {
  const i = argv.indexOf("--date");
  const date = i >= 0 ? argv[i + 1] : new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) throw new Error("--date expects YYYY-MM-DD");
  return { date };
}

function addMonths(iso, months) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

// Rows of the three tables under "## Feature Stability", tagged by tier.
export function parseRows(md) {
  const rows = [];
  let tier = null;
  let inStability = false;
  md.split("\n").forEach((line, idx) => {
    if (/^## /.test(line)) inStability = /^## Feature Stability/.test(line);
    if (!inStability) return;
    const h = line.match(/^### (Stable|Emerging|Experimental)\b/);
    if (h) { tier = h[1]; return; }
    if (!tier || !line.startsWith("|") || /^\|\s*-+/.test(line) || /^\|\s*Feature\s*\|/.test(line)) return;
    const ws = line.match(/<!--\s*ws:\s*([^>]*?)\s*-->/);
    const skip = line.match(/<!--\s*ws-skip:\s*([^>]*?)\s*-->/);
    const label = line.split("|")[1].replace(/<!--.*?-->/g, "").trim();
    rows.push({
      line: idx + 1,
      tier,
      label,
      text: line,
      ids: ws ? ws[1].split(/[\s,]+/).filter(Boolean) : [],
      skip: skip ? skip[1] : null,
      watch: skip?.[1].match(/;\s*watch\s+([\w-]+)=(limited|newly|widely)\s*$/)?.slice(1) ?? null,
      watchNone: /;\s*watch none\s*$/.test(skip?.[1] ?? ""),
    });
  });
  return rows;
}

// Headings that name their feature differently from its table row.
const HEADING_ALIASES = {
  "Transparency": "prefers-reduced-transparency",
  "Web Components (Shadow DOM)": ":host",
  "Custom CSS Functions (@function)": "@function",
  "Single-Line Truncation": "text-overflow",
  "Container Style Queries": "@container style()",
  "Field Sizing": "field-sizing",
  "Direction-Dependent Styling: `:dir()`": ":dir()",
  "CSS Carousels: `::scroll-marker`, `::scroll-marker-group`, `::scroll-button()`": "::scroll-marker",
};

// Every "## Name — Stability: Tier" heading must match a table row in that
// tier. A heading that matches no row fails too, so none goes unchecked.
export function checkHeadings(md, rows) {
  const problems = [];
  const plain = (s) => s.replace(/`/g, "").toLowerCase();
  md.split("\n").forEach((line, idx) => {
    const h = line.match(/^#{2,4}\s+(.+?)\s+—\s+Stability:\s+(Stable|Emerging|Experimental)\b/);
    if (!h) return;
    const [, title, tier] = h;
    const names = HEADING_ALIASES[title] ? [HEADING_ALIASES[title]] : title.replace(/^[^`]*:\s+(?=`)/, "").split(/,\s+|\s+\/\s+/);
    for (const name of names) {
      const hits = rows.filter((r) => plain(r.label).includes(plain(name)));
      if (!hits.length) problems.push(`${idx + 1}: "${name}" matches no Feature Stability row; add a row or an alias`);
      else if (!hits.some((r) => r.tier === tier)) problems.push(`${idx + 1}: heading says ${tier}, the table says ${hits[0].tier} for "${name}"`);
    }
  });
  return problems;
}

// Emerging rows whose own date is 12 months old by `date`: no network needed.
export function dueRows(rows, date) {
  return rows.filter((r) => {
    const since = r.tier === "Emerging" && r.text.split("|")[2]?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    return since && addMonths(since, STABLE_MONTHS) <= date;
  });
}

// Tier a feature as of `date`, using the same arithmetic as browser-profiles.md.
export function tierOf(baseline, date) {
  if (!baseline || baseline.status === "limited" || !baseline.status) return "Experimental";
  if (baseline.status === "widely") return "Stable";
  return addMonths(baseline.low_date, STABLE_MONTHS) <= date ? "Stable" : "Emerging";
}

async function fetchFeature(id) {
  const res = await fetch(API + encodeURIComponent(`id:${id}`), { headers: { "User-Agent": "css-skills-baseline-check" } });
  if (!res.ok) throw new Error(`webstatus.dev returned HTTP ${res.status} for ${id}`);
  const body = await res.json();
  const f = (body.data ?? []).find((x) => x.feature_id === id);
  if (!f) return null;
  return { id, name: f.name, baseline: f.baseline ?? { status: "limited" } };
}

async function fetchAll(ids) {
  const out = new Map();
  const queue = [...ids];
  const worker = async () => {
    while (queue.length) {
      const id = queue.shift();
      out.set(id, await fetchFeature(id));
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}

export function checkRow(row, features, date) {
  const problems = [];
  if (row.skip) {
    if (!row.watch) return problems;
    const [id, want] = row.watch;
    const got = features.get(id)?.baseline.status;
    if (got !== want) problems.push(`\`${id}\`: skipped while it was ${want}, webstatus.dev now says ${got ?? "no such feature"}; re-check the row`);
    return problems;
  }
  if (!row.ids.length) return [`untracked: add <!-- ws: <feature-id> --> or <!-- ws-skip: reason -->`];
  for (const id of row.ids) {
    const f = features.get(id);
    if (!f) { problems.push(`\`${id}\`: no such webstatus.dev feature id`); continue; }
    const b = f.baseline;
    const live = tierOf(b, date);
    if (live !== row.tier) {
      const why = b.status === "limited" ? "limited availability" :
        b.status === "widely" ? `widely available since ${b.high_date}` :
        `newly available since ${b.low_date}; Stable from ${addMonths(b.low_date, STABLE_MONTHS)}`;
      problems.push(`\`${id}\`: listed as ${row.tier}, webstatus.dev says ${live} (${why})`);
      continue;
    }
    if (row.tier === "Experimental") continue;
    const saysWidely = /widely available/i.test(row.text);
    if (b.status === "widely" && !saysWidely) {
      problems.push(`\`${id}\`: reached widely available on ${b.high_date}; say so, and flip its capability to true on enterprise`);
    }
    // Future crossings are written "widely 2027-01", never "widely available".
    if (b.status === "newly" && saysWidely) {
      problems.push(`\`${id}\`: row says widely available, webstatus.dev says newly available (${b.low_date})`);
    }
    // Rows that state dates must carry the newly-available date. Grouped
    // "widely available" rows without dates are fine.
    const dates = row.text.match(/\d{4}-\d{2}(-\d{2})?/g) ?? [];
    if (b.low_date && dates.length && b.status !== "widely" && !dates.some((d) => b.low_date.startsWith(d))) {
      problems.push(`\`${id}\`: newly-available date is ${b.low_date}, not in the row (${dates.join(", ")})`);
    }
  }
  return problems;
}

function upcoming(rows, features, date) {
  const events = [];
  for (const row of rows) {
    for (const id of row.ids) {
      const b = features.get(id)?.baseline;
      if (!b || b.status !== "newly") continue;
      const stable = addMonths(b.low_date, STABLE_MONTHS);
      const widely = addMonths(b.low_date, 30);
      if (stable > date) events.push([stable, `\`${id}\` → Stable`]);
      if (widely > date) events.push([widely, `\`${id}\` → widely available (enterprise flip)`]);
    }
  }
  return events.sort((a, b) => a[0].localeCompare(b[0])).slice(0, 8);
}

// Offline: annotation coverage of the real file, plus the tier and drift
// logic on canned data. Run by run.sh; needs no network.
function selfTest() {
  const failures = [];
  const expect = (cond, msg) => { if (!cond) failures.push(msg); };

  const rows = parseRows(readFileSync(FILE, "utf8"));
  expect(rows.length > 0, "parsed no Feature Stability rows from browser-profiles.md");
  for (const r of rows) {
    expect(r.ids.length || r.skip, `browser-profiles.md:${r.line} has no <!-- ws: --> or <!-- ws-skip: --> annotation`);
    expect(!r.skip || r.watch || r.watchNone, `browser-profiles.md:${r.line} skips the live check without "; watch <id>=<status>" or "; watch none"`);
  }
  for (const f of readdirSync(REFS).filter((n) => n.startsWith("rules-"))) {
    for (const p of checkHeadings(readFileSync(join(REFS, f), "utf8"), rows)) expect(false, `${f}:${p}`);
  }

  const date = "2026-11-21";
  expect(tierOf({ status: "widely" }, date) === "Stable", "widely → Stable");
  expect(tierOf({ status: "limited" }, date) === "Experimental", "limited → Experimental");
  expect(tierOf({ status: "newly", low_date: "2025-11-21" }, date) === "Stable", "newly, exactly 12 months → Stable");
  expect(tierOf({ status: "newly", low_date: "2025-11-22" }, date) === "Emerging", "newly, under 12 months → Emerging");

  const feat = (id, baseline) => new Map([[id, { id, baseline }]]);
  const row = (tier, text, ids) => ({ line: 1, tier, label: "x", text, ids, skip: null });
  const cases = [
    ["Stable", "| x | 2024-07-09 (newly available; widely 2027-01) |", { status: "newly", low_date: "2024-07-09" }, 0],
    ["Stable", "| x | 2024-07-09 (newly available) |", { status: "widely", low_date: "2024-07-09", high_date: "2026-11-09" }, 1],
    ["Stable", "| x | widely available |", { status: "newly", low_date: "2024-07-09" }, 1],
    ["Stable", "| x | 2024-07-10 (newly available) |", { status: "newly", low_date: "2024-07-09" }, 1],
    ["Emerging", "| x | 2026-09-14 |", { status: "newly", low_date: "2026-09-14" }, 0],
    ["Emerging", "| x | 2025-09-14 |", { status: "newly", low_date: "2025-09-14" }, 1],
    ["Experimental", "| x | Not Baseline |", { status: "limited" }, 0],
    ["Experimental", "| x | Not Baseline |", { status: "newly", low_date: "2026-10-01" }, 1],
    ["Stable", "| x | widely available |", { status: "widely", low_date: "2020-01-15", high_date: "2022-07-15" }, 0],
  ];
  cases.forEach(([tier, text, baseline, n], i) => {
    const got = checkRow(row(tier, text, ["f"]), feat("f", baseline), date).length;
    expect(got === n, `checkRow case ${i + 1}: expected ${n} problem(s), got ${got}`);
  });
  expect(checkRow(row("Stable", "| x |", []), new Map(), date).length === 1, "an unannotated row is reported");
  expect(checkRow(row("Stable", "| x |", ["missing"]), new Map([["missing", null]]), date).length === 1, "an unknown id is reported");

  const skipRow = { ...row("Stable", "| x |", []), skip: "why", watch: ["f", "limited"] };
  expect(checkRow(skipRow, feat("f", { status: "limited" }), date).length === 0, "a skip whose watched status holds is quiet");
  expect(checkRow(skipRow, feat("f", { status: "newly", low_date: "2026-10-01" }), date).length === 1, "a skip whose watched status changed is reported");
  const table = [{ ...row("Emerging", "| `shape()` | 2026-02-24 |", ["f"]), label: "`shape()`" }];
  expect(checkHeadings("### `shape()` — Stability: Emerging", table).length === 0, "a heading that agrees is quiet");
  expect(checkHeadings("### `shape()` — Stability: Stable", table).length === 1, "a heading that disagrees is reported");
  expect(checkHeadings("### `nope()` — Stability: Stable", table).length === 1, "a heading with no row is reported");
  expect(dueRows(table, "2027-02-23").length === 0 && dueRows(table, "2027-02-24").length === 1, "an Emerging row is due after 12 months");

  for (const f of failures) console.log(`FAIL  ${f}`);
  // A warning, not a failure: a date passing must not break an unrelated push.
  // The weekly workflow is what fails.
  for (const r of dueRows(rows, new Date().toISOString().slice(0, 10))) {
    console.log(`DUE   browser-profiles.md:${r.line} ${r.label.slice(0, 60)} has been Baseline for 12 months; promote it to Stable`);
  }
  if (!failures.length) console.log(`pass  baseline-check: ${rows.length} rows annotated, headings match the tables, drift logic correct`);
  process.exit(failures.length ? 1 : 0);
}

async function main() {
  if (process.argv.includes("--self-test")) return selfTest();
  const { date } = parseArgs(process.argv.slice(2));
  const rows = parseRows(readFileSync(FILE, "utf8"));
  const ids = [...new Set(rows.flatMap((r) => (r.watch ? [r.watch[0]] : r.ids)))];
  let features;
  try {
    features = await fetchAll(ids);
  } catch (err) {
    console.error(`Could not reach webstatus.dev: ${err.message}`);
    process.exit(2);
  }

  let drift = 0;
  for (const row of rows) {
    const problems = checkRow(row, features, date);
    if (!problems.length) continue;
    drift += problems.length;
    console.log(`browser-profiles.md:${row.line}  [${row.tier}] ${row.label.slice(0, 70)}`);
    for (const p of problems) console.log(`    ${p}`);
  }

  const skipped = rows.filter((r) => r.skip);
  console.log(`\n${rows.length} rows, ${ids.length} feature ids checked as of ${date}; ${skipped.length} skipped by annotation, ${skipped.filter((r) => r.watch).length} of them watched.`);
  for (const r of skipped) console.log(`  skipped line ${r.line}: ${r.label.slice(0, 50)} (${r.skip})`);
  console.log("\nNext crossings:");
  for (const [d, what] of upcoming(rows, features, date)) console.log(`  ${d}  ${what}`);
  console.log(drift ? `\n${drift} problem(s). Update the rows, then re-run.` : "\nNo drift.");
  process.exit(drift ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
