#!/usr/bin/env bash
# Test suite for the css-skills rule linter.
#
#   ./tests/run.sh          self-test the linter, then gate docs/styles.css and
#                           the css examples inside the skill files
#   ./tests/run.sh --fast   self-test only
#
# Exits non-zero if the linter regresses or if repo CSS violates the rules.

set -uo pipefail

cd "$(dirname "$0")/.." || exit 2

status=0

echo "== linter self-test =="
if ! node tests/lint.mjs --self-test; then
  status=1
fi
# Offline: every Feature Stability row is annotated with webstatus.dev ids,
# "Stability:" headings match the tables, and the drift logic is correct. The
# live check (network) runs weekly in .github/workflows/scheduled.yml.
if ! node tests/baseline-check.mjs --self-test; then
  status=1
fi
# Offline: the wording each browser-tested claim quotes is still in the files.
if ! node tests/claims.mjs --self-test; then
  status=1
fi

if [ "${1:-}" = "--fast" ]; then
  exit "$status"
fi

echo
echo "== repo stylesheets =="
if node tests/lint.mjs docs/styles.css; then
  :
else
  status=1
fi

echo
echo "== reference examples =="
# css blocks inside the skill files. "Avoid:"/"Never:"/"Before:" blocks and
# <!-- lint-skip --> blocks are anti-examples and are skipped.
if node tests/lint.mjs skills/shared/references/*.md skills/*/SKILL.md; then
  :
else
  status=1
fi

echo
echo "== behavior claims =="
# Runs the rules' factual claims in a real browser. Without one it says SKIP;
# CI sets REQUIRE_BROWSER=1 so it can't be skipped there.
if ! node tests/claims.mjs; then
  status=1
fi

echo
if [ "$status" -eq 0 ]; then
  echo "All checks passed."
else
  echo "FAILED. Fix the findings above, or silence a documented exception with"
  echo "  /* lint-ignore: rule-id */"
  echo "on the line before the construct, with a comment explaining why."
fi

exit "$status"
