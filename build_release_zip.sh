#!/usr/bin/env bash
# ==============================================================================
# VVU Kariega Sentinel Pipeline — Release ZIP Builder (Rev 3)
# File: build_release_zip.sh
#
# Engineering Audit Part 2, Finding #5: archive hygiene.
#   - strips __pycache__/, *.pyc bytecode
#   - strips scratch/ (test harness lives in the repository, not the release)
#   - strips synthetic snapshots (*.jpg) — snapshots/ ships with .gitkeep only
#   - strips *.onnx weights (shipped out-of-band, see AGENT_DVR_SETUP.md §5)
#   - ships the bench WORM ledger EMPTY at Epoch 1 Genesis (seq 0)
#
# Usage:  bash build_release_zip.sh [output.zip]
#         (default output: download/kariega_sentinel_pipeline.zip)
# ==============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${1:-$HERE/download/kariega_sentinel_pipeline.zip}"

STAGE="$(mktemp -d /tmp/vvu_release_XXXXXX)"
trap 'rm -rf "$STAGE"' EXIT

echo "[1/5] Staging clean tree at $STAGE ..."

# --- Kariega/sentinel (pipeline) ----------------------------------------------
mkdir -p "$STAGE/Kariega/sentinel/config" "$STAGE/Kariega/sentinel/tests" "$STAGE/Kariega/sentinel/snapshots"
find "$HERE/Kariega/sentinel" -maxdepth 1 -name '*.py' -exec cp {} "$STAGE/Kariega/sentinel/" \;
cp "$HERE/Kariega/sentinel/run_sentinel.sh"        "$STAGE/Kariega/sentinel/"
cp "$HERE/Kariega/sentinel/config/zones.json"      "$STAGE/Kariega/sentinel/config/"
cp "$HERE/Kariega/sentinel/tests/test_sentinel_e2e.py" "$STAGE/Kariega/sentinel/tests/"
# snapshots/ ships EMPTY (.gitkeep only) — synthetic bench frames never ship
touch "$STAGE/Kariega/sentinel/snapshots/.gitkeep"

# --- kariega-engine (sole WORM writer + BENCH ledger at Genesis) ---------------
mkdir -p "$STAGE/kariega-engine/db"
cp "$HERE/kariega-engine/main.py"          "$STAGE/kariega-engine/"
cp "$HERE/kariega-engine/db/identity.json" "$STAGE/kariega-engine/db/"
cp "$HERE/kariega-engine/db/epoch.json"    "$STAGE/kariega-engine/db/"
cp "$HERE/kariega-engine/db/README.md"     "$STAGE/kariega-engine/db/"
# Clean production spine: Epoch 1 Genesis, seq 0, ZERO synthetic test entries.
: > "$STAGE/kariega-engine/db/chain.jsonl"

# --- kariega-ingestion ---------------------------------------------------------
mkdir -p "$STAGE/kariega-ingestion"
cp "$HERE/kariega-ingestion/main.py" "$STAGE/kariega-ingestion/"

# --- comms-bridge (LOCAL BENCH edition only — never the Fly.io app/) -----------
mkdir -p "$STAGE/comms-bridge"
cp "$HERE/comms-bridge/main.py" "$STAGE/comms-bridge/"
# NOTE: comms-bridge/app/ (cloud/Fly.io edition) is intentionally NOT packaged.

# --- Docs ----------------------------------------------------------------------
cp "$HERE/docs/SENTINEL_BENCH_README.md" "$STAGE/README.md"
cp "$HERE/docs/AGENT_DVR_SETUP.md"       "$STAGE/AGENT_DVR_SETUP.md"

echo "[2/5] Hygiene sweep (no bytecode, no scratch, no synthetic snapshots, no weights) ..."
BAD="$(find "$STAGE" \( -name '__pycache__' -o -name '*.pyc' -o -name 'scratch' \
        -o -name '*.onnx' -o -path '*/snapshots/*' -a -name '*.jpg' \) 2>/dev/null | head || true)"
if [ -n "$BAD" ]; then
    echo "  [FAIL] forbidden entries staged:"; echo "$BAD"; exit 1
fi

echo "[3/5] Ledger check (must be 0 bytes, seq 0) ..."
SIZE="$(wc -c < "$STAGE/kariega-engine/db/chain.jsonl")"
if [ "$SIZE" -ne 0 ]; then
    echo "  [FAIL] bench ledger not empty ($SIZE bytes) — refusing to package"; exit 1
fi

echo "[4/5] Packaging $OUT ..."
mkdir -p "$(dirname "$OUT")"
( cd "$STAGE" && zip -qr "$OUT" . )

echo "[5/5] Manifest:"
( cd "$STAGE" && find . -type f | sort | sed 's|^\./||' )
echo "  → $OUT ($(wc -c < "$OUT") bytes)"
echo "  → sha256: $(sha256sum "$OUT" | cut -d' ' -f1)"
echo "DONE — clean release built."
