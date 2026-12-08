#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-fast}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

REGION_ID="${MACHI_REGION:-$(node -e "const fs=require('fs');const p='apps/web/public/releases/current.json';console.log(fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')).regionId:'ryokuentoshi')")}"

GATE_PY="${HOME}/tools/release-gate/release_gate.py"
run_release_gate() {
  if [[ ! -f "$GATE_PY" ]]; then
    echo "ERROR: release-gate not found at ${GATE_PY}" >&2
    exit 1
  fi
  echo "==> [release-gate] public-oss-app (dist + worker)"
  find apps/web/dist -type f | sort | PYTHONDONTWRITEBYTECODE=1 python3 "$GATE_PY" \
    --profile public-oss-app --root apps/web/dist --files-from -
  PYTHONDONTWRITEBYTECODE=1 python3 "$GATE_PY" \
    --profile public-oss-app --root workers/public workers/public/src/index.ts workers/public/wrangler.jsonc
}

case "$MODE" in
  fast)
    echo "==> [publish:fast] region=${REGION_ID} typecheck -> test -> fonts -> build -> verify -> gate -> deploy"
    npm run typecheck
    npx vitest run tests/unit/parenting.test.ts tests/unit/domain.test.ts tests/unit/worker.test.ts
    npm run build:fonts
    npm run build
    npm run verify:dist
    run_release_gate
    npm -w workers/public exec -- wrangler deploy
    ;;
  release)
    echo "==> [publish:release] region=${REGION_ID} release:prepare -> fonts -> typecheck -> test -> build -> OG -> build -> verify -> gate -> deploy"
    npx tsx scripts/release-prepare.ts --region "$REGION_ID"
    npm run build:fonts
    npm run typecheck
    npx vitest run tests/unit/parenting.test.ts tests/unit/domain.test.ts tests/unit/worker.test.ts
    npm run build

    OG_LOG="$(mktemp -t machi-og-preview.XXXXXX.log)"
    npm -w apps/web exec -- vite preview --port 5318 --host 127.0.0.1 --strictPort >"$OG_LOG" 2>&1 &
    PREVIEW_PID=$!
    cleanup() {
      kill "$PREVIEW_PID" 2>/dev/null || true
      rm -f "$OG_LOG"
    }
    trap cleanup EXIT

    for _ in $(seq 1 30); do
      if curl -sf http://127.0.0.1:5318/ >/dev/null; then
        break
      fi
      sleep 0.3
    done
    node scripts/build-og.mjs http://127.0.0.1:5318
    cleanup
    trap - EXIT

    npm run build
    npm run verify:dist
    run_release_gate
    npm -w workers/public exec -- wrangler deploy
    ;;
  *)
    echo "Usage: bash scripts/publish.sh [fast|release]" >&2
    exit 2
    ;;
esac

if [[ -n "${PUBLISH_ORIGIN:-}" ]]; then
  echo "==> Live smoke check (${PUBLISH_ORIGIN})"
  curl -s -o /dev/null -w "home:%{http_code} current:%{http_code}\n" \
    "${PUBLISH_ORIGIN}/" \
    "${PUBLISH_ORIGIN}/api/v1/current"
fi
