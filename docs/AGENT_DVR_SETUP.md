# Agent DVR → VVU Sentinel Integration Guide (Rev 3)

**Status:** Production wiring, verified 3/3 proof passes (isolated ledger).
**Scope:** iSpy **Agent DVR** on the client's iCenter machine → VVU comms-bridge
(loopback) → kariega-engine WORM ledger.

> **Why a dedicated `/agent-dvr` endpoint?** Agent DVR's HTTP POST actions send
> `event_type` / `camera_id` / `threat_type` fields with its own `{NAME}` / `{UNIX}`
> macros. The comms-bridge `/agent-dvr` adapter translates that payload into the
> canonical VVU EdgeEvent envelope (`unit`, `source`, `event`, `priority`,
> `grab_snapshot`) so Agent DVR never needs to know our schema — and we never
> loosen the schema Agent DVR cannot match.

---

## 1. Topology (loopback only)

```
Agent DVR (web UI :8090, same machine)
        │  HTTP POST (JSON + X-VVU-Token)
        ▼
comms-bridge  http://127.0.0.1:3021/agent-dvr     ← loopback, token-guarded
        │  canonical EdgeEvent → /api/worm/append
        ▼
kariega-engine http://127.0.0.1:3012              ← sole WORM chain writer
        ▼
kariega-engine/db/chain.jsonl                     ← WORM receipts (seq, chain_hash, dual-sig)
```

All three Python services bind **127.0.0.1 only**. Nothing is exposed on the LAN.

## 2. Configure the shared secret (once, on the iCenter machine)

Generate a strong one-shot token and export it for **all three** services:

```bash
# Generate once:
openssl rand -hex 24
# e.g. 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08

# Export before starting the stack (use the SAME value everywhere):
export VVU_SERVICE_TOKEN="<paste-the-generated-token>"
# Optional dedicated overrides (all fall back to VVU_SERVICE_TOKEN):
#   VVU_COMMS_BRIDGE_TOKEN  — comms-bridge
#   VVU_ENGINE_TOKEN        — kariega-engine
#   VVU_INGESTION_TOKEN     — kariega-ingestion
```

When a token is set, **every POST** to any of the three services requires the
`X-VVU-Token` header and returns `401 UNAUTHORIZED_*_TOKEN` without it.
GET `/health` stays open for liveness probes.

## 3. Agent DVR HTTP action configuration

In the Agent DVR web UI:

1. **Settings → Notifications / Actions → Add Action** (type: *Web Request / HTTP Post*).
2. Configure:

| Field | Value |
|---|---|
| **URL** | `http://127.0.0.1:3021/agent-dvr` |
| **Method** | `POST` |
| **Content-Type** | `application/json` |
| **Header** | `X-VVU-Token: <the generated token>` |
| **Body** | see JSON template below |

3. **Body (JSON)** — Agent DVR macros `{NAME}` (camera name) and `{UNIX}`
   (unix timestamp) are filled in by Agent DVR at trigger time:

```json
{
  "camera_id": "{NAME}",
  "threat_type": "PERIMETER_WARNING",
  "confidence": 0.85,
  "snapshot_filename": "{NAME}_{UNIX}.jpg",
  "timestamp": {UNIX}
}
```

4. **Snapshot pairing (evidence hashing):** the bridge hashes the REAL saved
   JPEG from disk — it never trusts a client-supplied hash. For the snapshot
   to become signed evidence, add an Agent DVR *Save/File* action that writes
   the motion JPEG into:

```
Kariega/sentinel/snapshots/{NAME}_{UNIX}.jpg
```

   (same filename pattern as the webhook body). If the file is absent, the
   bridge records `"snapshot_sha256": null` — the snapshot is reported ABSENT,
   never fabricated (No-Primitives Law).

### Threat-type mapping (adapter behaviour)

| Agent DVR `threat_type` | Canonical envelope |
|---|---|
| contains `WEAPON`, `LOITER` or `BREACH` | `priority: CRITICAL_BREACH` |
| anything else (e.g. `PERIMETER_WARNING`) | `priority: TIER1_HOT_PERIMETER` |
| always | `event: "ALERT:<threat_type>"`, `source: AGENT_DVR_LOCAL`, `unit: "VVU-<camera_id>"`, `grab_snapshot: true` |

## 4. Verification curls (run on the iCenter machine)

```bash
TOKEN="$VVU_SERVICE_TOKEN"

# a) Liveness of all three services (bind must show 127.0.0.1):
curl -s http://127.0.0.1:3012/health | python3 -m json.tool   # kariega-engine
curl -s http://127.0.0.1:3013/health | python3 -m json.tool   # kariega-ingestion
curl -s http://127.0.0.1:3021/health | python3 -m json.tool   # comms-bridge

# b) Auth enforcement — must return 401:
curl -s -o /dev/null -w "%{http_code}\n" \
  -X POST http://127.0.0.1:3021/agent-dvr \
  -H "Content-Type: application/json" \
  -d '{"camera_id":"CAM-01","threat_type":"PERIMETER_WARNING"}'

# c) Empty-file hash must be rejected fail-closed (400):
curl -s -X POST http://127.0.0.1:3021/agent-dvr \
  -H "Content-Type: application/json" -H "X-VVU-Token: $TOKEN" \
  -d '{"camera_id":"CAM-01","threat_type":"PERIMETER_WARNING",
       "snapshot_sha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"}'
# → {"detail":"REJECTED_EMPTY_FILE_SHA256"}

# d) Live alert with a real snapshot (replace with a file that exists):
cp some-real-frame.jpg Kariega/sentinel/snapshots/CAM-01_manual_$(date +%s).jpg
curl -s -X POST http://127.0.0.1:3021/agent-dvr \
  -H "Content-Type: application/json" -H "X-VVU-Token: $TOKEN" \
  -d '{"camera_id":"CAM-01","threat_type":"GATE_LOITER","confidence":0.85,
       "snapshot_filename":"CAM-01_manual_'"$(date +%s)"'.jpg"}'
# → status ACCEPTED, worm_committed true, snapshot_sha256 = sha256(file-on-disk)

# e) Cross-check the receipt hash against the file on disk:
tail -n 1 kariega-engine/db/chain.jsonl | python3 -c \
  "import sys,json; print(json.load(sys.stdin)['payload']['meta']['snapshot_sha256'])"
sha256sum Kariega/sentinel/snapshots/<the-file>.jpg
# The two hashes MUST match.

# f) WORM chain integrity:
curl -s http://127.0.0.1:3012/api/chain/verify | python3 -m json.tool
# → {"status":"CHAIN INTACT","valid":true,...}

# g) Loopback lock — every listener must show 127.0.0.1 only:
ss -tulpn | grep -E "3012|3013|3021"
```

## 5. Weapon model weights (WEAPON_MODEL_ABSENT until installed)

`detector.py` runs fail-closed: without custom ONNX weights it reports
`WEAPON_MODEL_ABSENT` and **never fabricates weapon detections**
(No-Primitives Law). To activate Stage-2 weapon/blade crop inspection:

```bash
# Option A — export from an Ultralytics YOLOv8n training run:
#   yolo export model=yolov8n.pt format=onnx imgsz=224
# then drop the exported weights in place:
cp yolov8n.onnx Kariega/sentinel/config/weapon_yolov8n.onnx

# Option B — from the VVU secure share (replace the URL with the share link):
wget -O Kariega/sentinel/config/weapon_yolov8n.onnx "<VVU_SECURE_SHARE_URL>/weapon_yolov8n.onnx"

# Verify:
sha256sum Kariega/sentinel/config/weapon_yolov8n.onnx
python3 Kariega/sentinel/detector.py   # → Weapon Model Status: WEAPON_MODEL_ACTIVE
```

Expected input: 224×224 blob (see `stage2_crop_weapon_inspection` in
`Kariega/sentinel/detector.py`), confidence gate 0.55. ONNX weights are
git-ignored (`*.onnx`); they ship out-of-band and must be hashed into the
deployment log when installed.

## 6. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `401 UNAUTHORIZED_BRIDGE_TOKEN` | `X-VVU-Token` header missing or ≠ `VVU_SERVICE_TOKEN` on the bridge process. |
| `400 REJECTED_EMPTY_FILE_SHA256` | The webhook supplied the SHA-256 of an empty file — supply a real snapshot or omit the field. |
| `snapshot_sha256: null` in receipts | The snapshot file wasn't found under `Kariega/sentinel/snapshots/` (check the Save-action filename pattern matches the webhook body). |
| `409 GENESIS_MISMATCH` | The engine is pointed at a foreign ledger. Set `VVU_LEDGER_PATH` to `kariega-engine/db/chain.jsonl` (or a fresh file). |
| `connection refused` on :3021 | The bench bridge isn't running, or `VVU_BIND_HOST` was overridden — it must be `127.0.0.1`. |
