# VVU Kariega Sentinel Pipeline — Bench Deployment (Rev 3)

Offline-first perimeter security CV pipeline + WORM evidence chain for the
Kariega / Steynsburg / Gqeberha estate. This bundle is the **iCenter bench
deployment** — self-contained, loopback-locked, token-guarded.

**Rev 3 closes all five Engineering Audit Part 2 findings:**

| # | Severity | Fix |
|---|---|---|
| 1 | Blocker | Dedicated `/agent-dvr` adapter in comms-bridge translating Agent DVR `{NAME}`/`{UNIX}` webhooks into canonical VVU EdgeEvents. Full wiring guide: `AGENT_DVR_SETUP.md` |
| 2 | Blocker | Ledger isolation — tests run against an isolated tmp ledger (`VVU_LEDGER_PATH`), every synthetic event tagged `"sim": true`, production spine hash-verified untouched. Bench ledger ships at Genesis (seq 0, zero synthetic entries) |
| 3 | High | Snapshot SHA-256 always computed from the real JPEG bytes on disk; the empty-file hash (`e3b0c442…`) is rejected fail-closed (HTTP 400) at the bridge AND the engine |
| 4 | High | All three services bind `127.0.0.1` only; `X-VVU-Token` shared secret required on every POST when configured (401 otherwise) |
| 5 | Medium | `build_release_zip.sh` strips `__pycache__/`, `*.pyc`, `scratch/` and synthetic snapshots from releases |

## Layout

```
Kariega/sentinel/            CV pipeline: detector.py, correlator.py, calibrate_zone.py,
                             config/zones.json, tests/, run_sentinel.sh, snapshots/
kariega-engine/              Sole WORM chain writer (:3012) + db/ (bench ledger + identity)
kariega-ingestion/           Honest edge→engine forwarder (:3013)
comms-bridge/                Local bench bridge (:3021): /event, /agent-dvr, /ask, /map
AGENT_DVR_SETUP.md           Agent DVR wiring + verification curls
```

## Quick start (iCenter bench)

```bash
# 1. Shared secret (required in production):
export VVU_SERVICE_TOKEN="$(openssl rand -hex 24)"

# 2. Start the house (each in its own terminal, all bind 127.0.0.1):
python3 kariega-engine/main.py      # :3012  (ledger: kariega-engine/db/chain.jsonl)
python3 kariega-ingestion/main.py  # :3013
python3 comms-bridge/main.py       # :3021

# 3. Start the CV pipeline:
bash Kariega/sentinel/run_sentinel.sh

# 4. Wire Agent DVR per AGENT_DVR_SETUP.md
# 5. Verify:
curl -s http://127.0.0.1:3012/api/chain/verify | python3 -m json.tool
ss -tulpn | grep -E "3012|3013|3021"   # → 127.0.0.1 only
```

## WORM ledger discipline (No-Primitives Law)

- `kariega-engine/db/chain.jsonl` is the **bench production ledger** — it ships
  empty at Epoch 1 Genesis (seq 0). Only real events append to it.
- Never run tests against it. `scratch/run_proof_tests.py` (repository side)
  spawns an isolated stack with `VVU_LEDGER_PATH=/tmp/…/tmp_test_chain.jsonl`,
  tags everything `"sim": true`, and asserts the repo production spine is
  byte-identical before/after.
- The engine's genesis guard refuses to append to any ledger that does not
  start at the bench genesis head (`409 GENESIS_MISMATCH`).

## Weapon model honesty

Without `Kariega/sentinel/config/weapon_yolov8n.onnx` the detector reports
`WEAPON_MODEL_ABSENT` and never fabricates weapon detections. Install
instructions (wget/export + verification): `AGENT_DVR_SETUP.md` §5.
