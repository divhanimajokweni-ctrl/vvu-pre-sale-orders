#!/usr/bin/env bash
#
# VVU ESTATE — In-sandbox batch VLM OCR.
#
# Runs all field-note page images (public/field-notes/page-*.png) through
# the bundled z-ai-web-dev-sdk VLM route at /api/evidence/extract/vlm and
# writes one structured JSON file per page to public/field-notes/ocr/.
#
# Usage:
#   bash scripts/batch-vlm-ocr.sh
#
# Requires the Next.js dev server running on http://localhost:3000
# (bun run dev).
#
set -euo pipefail

BASE="${VLM_BASE:-http://localhost:3000}"
IN_DIR="public/field-notes"
OUT_DIR="public/field-notes/ocr"
mkdir -p "$OUT_DIR"

PROMPT='Extract all visible text, titles, source accounts, key concepts, and any diagrams. Return JSON: {title, source, category, key_terms: [], summary, relates_to: []}'

count=0
failed=0

shopt -s nullglob
pages=( "$IN_DIR"/page-*.png "$IN_DIR"/page-*.jpg "$IN_DIR"/page-*.jpeg "$IN_DIR"/page-*.webp )

if [ ${#pages[@]} -eq 0 ]; then
  echo "No page images found in $IN_DIR (expected page-*.png)."
  echo "Drop field-note scans into $IN_DIR and re-run."
  exit 0
fi

for f in "${pages[@]}"; do
  name="$(basename "$f")"
  name="${name%.*}"
  count=$((count + 1))
  echo "  OCR [$count/${#pages[@]}] $name ..."

  b64="$(base64 -w0 "$f")"

  resp="$(
    curl -sS --max-time 120 "$BASE/api/evidence/extract/vlm" \
      -H "Content-Type: application/json" \
      -d "$(printf '{"image":"data:image/png;base64,%s","prompt":%s}' "$b64" "$(python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$PROMPT")")"
  )" || { echo "    FAIL: curl error"; failed=$((failed + 1)); continue; }

  python3 - "$resp" "$OUT_DIR/$name.json" <<'PY'
import json, sys, os
resp = sys.argv[1]
out = sys.argv[2]
try:
    d = json.loads(resp)
except Exception as e:
    print(f"    FAIL: bad json ({e})")
    sys.exit(0)
if d.get("ok"):
    payload = d.get("structured") or {"raw": (d.get("raw") or "")[:400]}
    payload["_model"] = d.get("model")
    payload["_extracted_at"] = json.dumps(__import__("datetime").datetime.utcnow().isoformat()).strip('"')
    with open(out, "w") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False)
    print(f"    OK -> {out}")
else:
    print(f"    FAIL: {d.get('error')} — {d.get('detail','')[:120]}")
PY
done

echo
echo "Done: $count pages processed, $failed failed -> $OUT_DIR/"
