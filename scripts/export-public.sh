#!/usr/bin/env bash
# Rebuild the public repository from the committed HEAD of this repository.
# usage: bash scripts/export-public.sh [--dry-run] "<English summary for the public commit>"
# Needs PUBLIC_REPO (a clean checkout of the public repository), e.g. in .publish.local.
# Files matching .publicignore stay here. The D1 database ID becomes a placeholder.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
[[ -f .publish.local ]] && source ./.publish.local

DRY=0
if [[ "${1:-}" == "--dry-run" ]]; then DRY=1; shift; fi
SUMMARY="${1:-}"
PUB="${PUBLIC_REPO:-}"
GATE_PY="${RELEASE_GATE:-${HOME}/tools/release-gate/release_gate.py}"

fail() { echo "export-public: $*" >&2; exit 1; }
[[ -n "$PUB" ]] || { echo "export-public: PUBLIC_REPO is not set; skipped."; exit 0; }
[[ -d "$PUB/.git" ]] || fail "PUBLIC_REPO is not a git checkout: $PUB"
[[ -f .publicignore ]] || fail ".publicignore is missing"
[[ -z "$(git status --porcelain)" ]] || fail "this repository has uncommitted changes"
[[ -z "$(git -C "$PUB" status --porcelain)" ]] || fail "the public checkout has uncommitted changes"
[[ "$(git -C "$PUB" branch --show-current)" == "main" ]] || fail "the public checkout is not on main"
git -C "$PUB" fetch -q origin main
[[ "$(git -C "$PUB" rev-parse HEAD)" == "$(git -C "$PUB" rev-parse origin/main)" ]] \
  || fail "the public checkout differs from origin/main; pull or push it first"

SRC_SHA="$(git rev-parse --short HEAD)"
TMP="$(mktemp -d -t machi-export.XXXXXX)"
TOUCHED=0
DONE=0
# Put the public checkout back to its HEAD unless the export was committed.
restore_public() {
  git -C "$PUB" restore --source=HEAD --staged --worktree -- :/ 2>/dev/null || true
  if [[ -s "$TMP/new" ]]; then
    while IFS= read -r f; do
      [[ -f "$PUB/$f" ]] && ! git -C "$PUB" ls-files --error-unmatch -- "$f" >/dev/null 2>&1 && rm -f -- "$PUB/$f"
    done < "$TMP/new"
  fi
}
cleanup() {
  if [[ "$TOUCHED" == 1 && "$DONE" == 0 ]]; then
    restore_public
    echo "export-public: the public checkout was restored." >&2
  fi
  rm -r "$TMP"
}
trap cleanup EXIT

# Export list: every tracked file of HEAD minus .publicignore.
git ls-files -ci --exclude-from=.publicignore | LC_ALL=C sort > "$TMP/excluded"
git ls-tree -r --name-only HEAD | LC_ALL=C sort > "$TMP/tracked"
LC_ALL=C comm -23 "$TMP/tracked" "$TMP/excluded" > "$TMP/files"
mkdir "$TMP/tree"
git archive HEAD | tar -x -C "$TMP/tree"

# The public configuration never carries the real D1 database.
WR="$TMP/tree/workers/public/wrangler.jsonc"
sed -E -i '' 's/"database_id": "[^"]*"/"database_id": "<YOUR_D1_DATABASE_ID>"/' "$WR"
grep -q '"database_id": "<YOUR_D1_DATABASE_ID>"' "$WR" || fail "database_id placeholder was not applied"

# Replace the public index with the export list, then copy the files over.
git -C "$PUB" ls-files | LC_ALL=C sort > "$TMP/public"
LC_ALL=C comm -23 "$TMP/public" "$TMP/files" > "$TMP/removed"
LC_ALL=C comm -13 "$TMP/public" "$TMP/files" > "$TMP/new"
TOUCHED=1
if [[ -s "$TMP/removed" ]]; then
  git -C "$PUB" rm -q --pathspec-from-file="$TMP/removed"
fi
(cd "$TMP/tree" && tar -cf - -T "$TMP/files") | tar -xf - -C "$PUB"
git -C "$PUB" add --pathspec-from-file="$TMP/files"

if git -C "$PUB" diff --cached --quiet; then
  echo "export-public: the public repository already matches ${SRC_SHA}."
  DONE=1
  exit 0
fi
git -C "$PUB" diff --cached --stat | tail -1

# Gates on what enters the public repository (the release gate also rejects local paths and secrets).
git -C "$PUB" diff --cached --name-only --diff-filter=d > "$TMP/changed"
REAL_DB_ID="$(sed -nE 's/.*"database_id": "([^"<]+)".*/\1/p' workers/public/wrangler.jsonc | head -1)"
if [[ -n "$REAL_DB_ID" ]] && git -C "$PUB" diff --cached -U0 | grep '^+' | grep -qF "$REAL_DB_ID"; then
  fail "the real database ID would be published"
fi
[[ -f "$GATE_PY" ]] || fail "release gate not found at ${GATE_PY}"
(cd "$PUB" && PYTHONDONTWRITEBYTECODE=1 python3 "$GATE_PY" --profile public-oss-app --root . --files-from - < "$TMP/changed") \
  || fail "release gate failed"

if [[ "$DRY" == 1 ]]; then
  git -C "$PUB" diff --cached --name-status | head -40
  echo "export-public: dry run; nothing was committed."
  exit 0
fi

[[ -n "$SUMMARY" ]] || fail "give an English summary for the public commit"
git -C "$PUB" commit -q -m "$SUMMARY" -m "Exported from development commit ${SRC_SHA}."
DONE=1
git -C "$PUB" push -q origin main
echo "export-public: pushed $(git -C "$PUB" rev-parse --short HEAD) (from ${SRC_SHA})."
