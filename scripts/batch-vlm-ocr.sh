#!/usr/bin/env bash
#
# KARIEGA SafeSpace - In-sandbox batch VLM OCR.
#
# Walks every field-note page image in public/field-notes/ (page-*.png etc.)
# through the SafeSpace VLM route at /api/evidence/safespace/extract and
# writes one structured JSON file per page to public/field-notes/ocr/.
#
# BUGS FIXED (vs the rev2 package):
#   #2/#6  No JavaScript template literal anywhere - this is a pure bash
#          script. The JSON body is built with printf and python3 -c json.dumps
#          so ${B64}-style shell-variable interpolation can never be mistaken
#          for JS interpolation, and quotes in the prompt are escaped by the
#          JSON encoder. (The rev2 wrapper wrote the script from a JS template
#          literal and ${B64} was eaten by Node - that bug cannot recur here
#          because there is no JS wrapper.)
#   #3/#6  The AE legibility gate is run from ONE source of truth:
#          scripts/fieldnotes_ae.py. This script pre-filters obviously
#          illegible pages locally (cheap, same gate); the route then re-runs
#          the SAME gate on the data URL (bug #3 fix - the route no longer
#          skips data URLs). Both use the identical confidence formula
#          emitted by fieldnotes_ae.py, so a page can never score differently
#          depending on which path handled it (bug #6 fix).
#
# Usage:
#   bash scripts/batch-vlm-ocr.sh
#
# Requires the Next.js dev server on http://localhost:3000 (bun run dev) and
# python3 + torch + pillow for the local gate pre-filter.
#
set -euo pipefail

BASE="${VLM_BASE:-http://localhost:3000}"
IN_DIR="public/field-notes"
OUT_DIR="public/field-notes/ocr"
AE_SCRIPT="scripts/fieldnotes_ae.py"
mkdir -p "$OUT_DIR"

PROMPT='Extract all visible text, titles, source accounts, key concepts, and any diagrams. Return JSON: {title, source, category, key_terms: [], summary, relates_to: []}'

count=0
skipped=0
failed=0
ok=0

shopt -s nullglob
pages=( "$IN_DIR"/page-*.png "$IN_DIR"/page-*.jpg "$IN_DIR"/page-*.jpeg "$IN_DIR"/page-*.webp )

if [ ${#pages[@]} -eq 0 ]; then
  echo "No page images found in $IN_DIR (expected page-*.png)."
  echo "Drop field-note scans into $IN_DIR and re-run."
  exit 0
fi

# JSON-encode the prompt safely (handles quotes / unicode). Used for every
# request body below - never build JSON by string concatenation.
PROMPT_JSON="$(python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$PROMPT")"

for f in "${pages[@]}"; do
  name="$(basename "$f")"
  name="${name%.*}"
  count=$((count + 1))
  echo "OCR [$count/${#pages[@]}] $name ..."

  # --- Local legibility pre-filter (single shared formula) -------------------
  # Runs the SAME gate the route runs, so illegible pages are skipped cheaply
  # and the confidence here always matches what the route would compute.
  gate="$(python3 "$AE_SCRIPT" score "$f" 2>/dev/null || echo '{"ok":false,"verdict":"GATE_FAILED"}')"
  gate_verdict="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("verdict","?"))' "$gate" 2>/dev/null || echo "?")"
  gate_conf="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("confidence"))' "$gate" 2>/dev/null || echo 'null')"

  if [ "$gate_verdict" = "ILLEGIBLE" ]; then
    skipped=$((skipped + 1))
    python3 - "$OUT_DIR/$name.json" "$f" "$gate" <<'PY'
import json, sys, datetime
out, src, gate = sys.argv[1], sys.argv[2], sys.argv[3]
g = json.loads(gate)
payload = {
    "title": None,
    "source": src,
    "category": "field-note",
    "key_terms": [],
    "summary": "Skipped: AE legibility gate returned ILLEGIBLE.",
    "relates_to": [],
    "_legibility": g,
    "_extracted_at": datetime.datetime.utcnow().isoformat() + "Z",
    "_skipped": True,
}
with open(out, "w") as fh:
    json.dump(payload, fh, indent=2, ensure_ascii=False)
print(f"    SKIP (gate=ILLEGIBLE conf={g.get('confidence')}) -> {out}")
PY
    continue
  fi
  echo "    gate=$gate_verdict conf=$gate_conf"

  # --- VLM call (route re-runs the gate on the data URL, then VLM) ----------
  b64="$(base64 -w0 "$f")"
  body="$(printf '{"image":"data:image/png;base64,%s","prompt":%s}' "$b64" "$PROMPT_JSON")"

  resp="$(
    curl -sS --max-time 120 "$BASE/api/evidence/safespace/extract" \
      -H "Content-Type: application/json" \
      -d "$body"
  )" || { echo "    FAIL: curl error"; failed=$((failed + 1)); continue; }

  python3 - "$resp" "$OUT_DIR/$name.json" <<'PY'
import json, sys, datetime
resp, out = sys.argv[1], sys.argv[2]
try:
    d = json.loads(resp)
except Exception as e:
    print(f"    FAIL: bad json ({e})")
    sys.exit(0)
if d.get("ok"):
    payload = d.get("structured") or {"raw": (d.get("raw") or "")[:400]}
    payload["_model"] = d.get("model")
    payload["_legibility"] = d.get("legibility")
    payload["_confidence"] = d.get("confidence")
    payload["_extracted_at"] = datetime.datetime.utcnow().isoformat() + "Z"
    with open(out, "w") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False)
    print(f"    OK (conf={d.get('confidence')}) -> {out}")
else:
    err = d.get("error", "?")
    detail = (d.get("detail") or "")[:120]
    print(f"    FAIL: {err} - {detail}")
PY
  if [ -f "$OUT_DIR/$name.json" ]; then ok=$((ok + 1)); else failed=$((failed + 1)); fi
done

echo
echo "Done: $count pages | $ok ok | $skipped skipped (gate) | $failed failed -> $OUT_DIR/"
