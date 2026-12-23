#!/usr/bin/env bash
# Publish the committed HEAD to Cloudflare Workers, check the live site, then rebuild the public repository.
# usage: bash scripts/publish.sh [--dry-run] fast|release "<English summary for the public commit>"
#   fast:    typecheck -> test -> fonts -> build -> verify -> gate -> deploy
#   release: release:prepare -> fonts -> typecheck -> test -> build -> OG -> build -> verify -> gate -> deploy
# Generated release files and fonts are committed automatically. Other uncommitted changes stop the run.
# Optional settings live in .publish.local (not committed):
#   PUBLISH_ORIGIN=https://<your worker>   live check after deploy
#   PUBLIC_REPO=/path/to/public/checkout   rebuilt by scripts/export-public.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
[[ -f .publish.local ]] && source ./.publish.local

DRY=0
if [[ "${1:-}" == "--dry-run" ]]; then DRY=1; shift; fi
MODE="${1:-}"
SUMMARY="${2:-}"
case "$MODE" in fast|release) ;; *) echo "Usage: bash scripts/publish.sh [--dry-run] fast|release \"<English summary>\"" >&2; exit 2 ;; esac

fail() { echo "publish: $*" >&2; exit 1; }
if [[ -n "${PUBLIC_REPO:-}" && "$DRY" == 0 && -z "$SUMMARY" ]]; then
  fail "give an English summary for the public commit"
fi
[[ -z "$(git status --porcelain)" ]] || { git status --short | head -20; fail "commit or move uncommitted changes to a branch first"; }

REGION_ID="${MACHI_REGION:-$(node -e "const fs=require('fs');const p='apps/web/public/releases/current.json';console.log(fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')).regionId:'ryokuentoshi')")}"
GATE_PY="${HOME}/tools/release-gate/release_gate.py"
GENERATED=(apps/web/public/releases apps/web/public/og apps/web/public/fonts assets/fonts/subset_chars.txt)

run_release_gate() {
  [[ -f "$GATE_PY" ]] || fail "release-gate not found at ${GATE_PY}"
  echo "==> [release-gate] public-oss-app (dist + worker)"
  (cd apps/web/dist && find . -type f | sed 's|^\./||' | LC_ALL=C sort) \
    | PYTHONDONTWRITEBYTECODE=1 python3 "$GATE_PY" \
      --profile public-oss-app --root apps/web/dist --files-from -
  PYTHONDONTWRITEBYTECODE=1 python3 "$GATE_PY" \
    --profile public-oss-app --root workers/public src/index.ts wrangler.jsonc
}

build_og() {
  local log port=5318
  log="$(mktemp -t machi-og-preview.XXXXXX)"
  npm -w apps/web exec -- vite preview --port "$port" --host 127.0.0.1 --strictPort --bypass-lock >"$log" 2>&1 &
  local pid=$!
  for _ in $(seq 1 50); do curl -sf "http://127.0.0.1:${port}/" >/dev/null && break; sleep 0.3; done
  node scripts/build-og.mjs "http://127.0.0.1:${port}" || { kill "$pid" 2>/dev/null; cat "$log" >&2; rm -f "$log"; return 1; }
  kill "$pid" 2>/dev/null || true
  rm -f "$log"
}

release_id() { node -p "require('./apps/web/public/releases/current.json').releaseId"; }

echo "==> [publish:${MODE}] region=${REGION_ID}$( [[ "$DRY" == 1 ]] && echo ' (dry run: no commit, deploy or push)')"
if [[ "$MODE" == release ]]; then
  [[ "$DRY" == 1 ]] && fail "a dry run cannot create a release; use --dry-run fast"
  npx tsx scripts/release-prepare.ts --region "$REGION_ID"
fi
npm run build:fonts
npm run typecheck
npm test
npm run build
if [[ "$MODE" == release ]]; then
  build_og
  npm run build
fi
npm run verify:dist
run_release_gate

# Commit generated outputs; anything else that changed is a mistake.
if [[ -n "$(git status --porcelain)" ]]; then
  OTHER="$(git status --porcelain -- . $(printf ":(exclude)%s " "${GENERATED[@]}"))"
  [[ -z "$OTHER" ]] || { echo "$OTHER" >&2; fail "the build changed files outside the generated outputs"; }
  if [[ "$DRY" == 1 ]]; then
    git status --short | head -20
    fail "the dry run changed generated files; run without --dry-run to commit them"
  fi
  git add -- "${GENERATED[@]}"
  git commit -q -m "公開スナップショット $(release_id) を作成"
  echo "==> committed generated outputs: $(git rev-parse --short HEAD)"
fi

if [[ "$DRY" == 0 ]]; then
  npm -w workers/public exec -- wrangler deploy
  TAG="deploy-$(date +%Y%m%d-%H%M%S)"
  git tag -a "$TAG" -m "Deployed release $(release_id) from $(git rev-parse --short HEAD)"
  echo "==> tagged ${TAG}"
fi

if [[ -n "${PUBLISH_ORIGIN:-}" ]]; then
  echo "==> live check (${PUBLISH_ORIGIN})"
  LOCAL_ID="$(release_id)"
  LOCAL_JS="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' apps/web/dist/index.html | head -1)"
  for attempt in $( [[ "$DRY" == 1 ]] && echo 1 || echo 1 2 3 4 5 6 ); do
    LIVE_ID="$(curl -sf "${PUBLISH_ORIGIN}/releases/current.json?t=$(date +%s)" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.parse(s).releaseId)}catch{console.log('')}})")"
    LIVE_JS="$(curl -sf "${PUBLISH_ORIGIN}/?t=$(date +%s)" | grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' | head -1 || true)"
    [[ "$LIVE_ID" == "$LOCAL_ID" && "$LIVE_JS" == "$LOCAL_JS" ]] && break
    sleep 5
  done
  echo "    release live=${LIVE_ID:-?} local=${LOCAL_ID}  bundle live=${LIVE_JS:-?} local=${LOCAL_JS}"
  if [[ "$LIVE_ID" != "$LOCAL_ID" || "$LIVE_JS" != "$LOCAL_JS" ]]; then
    [[ "$DRY" == 1 ]] && echo "    (dry run: the live site serves a different build; nothing was deployed)" \
      || fail "the live site does not serve this build"
  fi
else
  echo "==> live check skipped (PUBLISH_ORIGIN is not set)"
fi

if [[ "$DRY" == 1 ]]; then
  bash scripts/export-public.sh --dry-run "$SUMMARY"
else
  bash scripts/export-public.sh "$SUMMARY"
fi
