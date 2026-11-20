# kariega-ingestion

The Kariega edge ingestion mini-service: an in-process **MQTT broker** (`aedes` on `:1883`) plus an **MQTT subscriber** that bridges real/simulated sensor telemetry and alarms toward the WORM chain.

It is the honest boundary between the physical estate and the evidence spine: telemetry is fanned out live to dashboards and archived to an append-only JSONL store; alarms are bridged (with an HMAC token) to the engine's `POST :3012/business/append` so they land on the WORM chain. The ingestion service **never** writes to `chain.jsonl` directly (single-writer invariant — only the engine appends to the chain).

## Ports

| Port | Purpose |
|------|---------|
| `1883` | MQTT broker (`aedes`). ESP32 / SIM publishers connect here. |
| `3013` | `socket.io` server (path `/`). Live telemetry + WORM receipts to dashboards. Browser connects via the Caddy gateway with `?XTransformPort=3013`. |
| `3014` | Health HTTP endpoint. `GET /health`. |

## Environment variables

| Var | Default | Notes |
|-----|---------|-------|
| `KARIEGA_APPEND_TOKEN` | `kariega-dev-token` | Shared HMAC token sent as header `x-kariega-token` to the engine's `/business/append`. If unset, a warning is logged and the dev default is used. **Production must set a real token.** |
| `KARIEGA_APPEND_URL` | `http://127.0.0.1:3012/business/append` | Override the engine append URL (server-to-server, no gateway). |
| `KARIEGA_ALARM_RATE` | `8` | SIM alarm fires every N tank ticks (tick = 3s). Spec target is ~40; lowered to 8 for the SIM/demo estate so the alarm→WORM bridge is observable in verification. Tune up for production. |

## How to start

```bash
cd mini-services/kariega-ingestion
bun install
bun run dev        # bun --hot index.ts  (auto-restart on file change)
# or: bun run start (no hot-reload)
```

Background start (sandbox):

```bash
cd /home/z/my-project/mini-services/kariega-ingestion
setsid nohup bun run dev > /tmp/ingestion.log 2>&1 &
```

## Data flow

```
ESP32 / SIM publisher (provenance: 'SIM' | 'EDGE')
  │  MQTT publish  kariega/{site}/{asset_type}/{asset_id}/telemetry/{metric}
  │                 kariega/{site}/{asset_type}/{asset_id}/alarm
  ▼
MQTT broker :1883 (aedes, in-process)
  │
  ▼
Subscriber (clientId kariega-ingest-<pid>, QoS 1, clean=false · session durable)
  ├── telemetry ─► telemetry.jsonl  (batched 50 msgs / 5s, append-only)
  │             └► io.emit('telemetry', …)        → dashboards on :3013
  └── alarm     ─► bridgeToWorm(alarm)
                   │  POST http://127.0.0.1:3012/business/append
                   │  headers: content-type: application/json
                   │           x-kariega-token: <KARIEGA_APPEND_TOKEN>
                   │  body: { type:'ALARM_INGESTED', payload:{…,provenance,source},
                   │          sim: provenance!=='EDGE', actor:'ingestion' }
                   ▼
                 engine :3012  →  chain.jsonl  (single writer)
                   │
                   ▼
                 io.emit('worm_receipt', { seq, alarm })     on success
                 io.emit('worm_bridge_failed', { error, alarm })  on failure
```

## Topic schema

```
kariega/{site}/{asset_type}/{asset_id}/telemetry/{metric}
kariega/{site}/{asset_type}/{asset_id}/status
kariega/{site}/{asset_type}/{asset_id}/alarm
```

Example: `kariega/struandale/hydro/IMSAF-WTR-TANK-001/telemetry/pressure_kpa`

## SIM publishers (estate is demo — No-Primitives Law)

Every SIM message carries `provenance: 'SIM'`. Real EDGE hardware would publish to the same broker on the same topics with `provenance: 'EDGE'`; the only behavioural difference is that `sim: false` is sent on the bridge for EDGE alarms.

- **Struandale hydro tank** (`IMSAF-WTR-TANK-001`), every 3s:
  - `…/telemetry/acoustic_db` — `{ value: 38–46 dB, unit, provenance:'SIM', ts }`
  - `…/telemetry/pressure_kpa` — `{ value: 405–415 kPa, unit, provenance:'SIM', ts }`
  - every Nth tick (default 8): `…/alarm` — `{ severity:'WARN', reason:'acoustic spike', acoustic_db: 72–78, threshold:70, provenance:'SIM', ts }` → bridges to WORM
- **Gqeberha perimeter camera** (`CAM-05`), every 5s:
  - `…/telemetry/confidence` — `{ value: 0.6–0.9, provenance:'SIM', ts }`

## Health check

```bash
curl -s http://localhost:3014/health
```

```json
{
  "ok": true,
  "uptime": 12345,
  "broker": "aedes :1883",
  "subscriber": "connected",
  "telemetryLines": 42,
  "wormBridgeSeq": 18293,
  "wormBridgedCount": 1,
  "wormFailedCount": 0,
  "sim": true
}
```

## Honesty contract

- No value is ever interpolated or fabricated. SIM data is generated in the broker and tagged `provenance: 'SIM'` on the wire and in the chain.
- A failed bridge does **not** silently retry or fabricate a receipt — the alarm stays in `telemetry.jsonl` and is reported as not-on-chain (`worm_bridge_failed`).
- The ingestion service never writes to `chain.jsonl`. Only the engine appends.
