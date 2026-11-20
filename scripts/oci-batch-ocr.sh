#!/usr/bin/env bash
#
# VVU ESTATE — Oracle OCI Generative AI batch VLM OCR (production path).
#
# Calls the OCI OpenAI-compatible endpoint directly. Each field-note page
# image is OCR'd to a structured text file under ocr-output/.
#
# Usage:
#   OCI_GENAI_KEY=... OCI_GENAI_REGION=us-chicago-1 bash scripts/oci-batch-ocr.sh public/field-notes/page-*.png
#
# Fail-closed: exits early if OCI_GENAI_KEY or OCI_GENAI_REGION are unset.
#
set -euo pipefail

REGION="${OCI_GENAI_REGION:?Set OCI_GENAI_REGION (e.g. us-chicago-1)}"
KEY="${OCI_GENAI_KEY:?Set OCI_GENAI_KEY (the API key secret, not the key id)}"
MODEL="${OCI_VLM_MODEL:-google.gemini-2.5-flash}"
BASE="https://inference.generativeai.${REGION}.oci.oraclecloud.com/openai/v1"
OUT="ocr-output"
mkdir -p "$OUT"

PROMPT='Extract all text, titles, key concepts. Return JSON: {title, source, category, key_terms[], summary}'

echo "OCI VLM — region=$REGION model=$MODEL"
echo "Listing available models (first 20):"
curl -sS --max-time 30 "$BASE/models" -H "Authorization: Bearer $KEY" \
  | python3 -c "
import json, sys
try:
    d = json.load(sys.stdin)
    for m in (d.get('data') or [])[:20]:
        print('  ' + m.get('id','?'))
except Exception as e:
    print('  (could not list models:', e, ')')
"
echo

if [ $# -eq 0 ]; then
  echo "No input images given. Usage: bash $0 <image.png> [more.png ...]"
  exit 0
fi

ok=0
fail=0
for f in "$@"; do
  [ -f "$f" ] || { echo "  SKIP (missing): $f"; continue; }
  name="$(basename "$f")"
  name="${name%.*}"
  b64="$(base64 -w0 "$f")"
  echo "  -> $name ($MODEL) ..."

  curl -sS --max-time 120 "$BASE/chat/completions" \
    -H "Authorization: Bearer $KEY" \
    -H "Content-Type: application/json" \
    -d "$(printf '{"model":"%s","messages":[{"role":"user","content":[{"type":"text","text":%s},{"type":"image_url","image_url":{"url":"data:image/png;base64,%s"}}]}],"max_tokens":2048,"temperature":0.1}' \
        "$MODEL" \
        "$(python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$PROMPT")" \
        "$b64")" \
    | python3 - "$OUT/$name.txt" <<'PY'
import json, sys
out = sys.argv[1]
try:
    d = json.load(sys.stdin)
except Exception as e:
    print("    FAIL: bad json:", e); sys.exit(0)
if "choices" in d and d["choices"]:
    c = d["choices"][0]["message"]["content"]
    with open(out, "w") as fh:
        fh.write(c)
    print("    OK ->", out)
else:
    print("    FAIL:", json.dumps(d)[:200])
PY
  if [ -f "$OUT/$name.txt" ]; then ok=$((ok+1)); else fail=$((fail+1)); fi
done

echo
echo "Done: $ok ok, $fail failed -> $OUT/"
