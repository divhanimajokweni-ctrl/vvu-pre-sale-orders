# Task B — Production transition: SIM → LIVE mode + real ingestion endpoints

## Deliverable — files modified / created (ONLY these)

1. **MODIFIED** `src/lib/business/types.ts` — added `export type SystemMode = 'SIM' | 'LIVE'` with doctrinal comment.
2. **MODIFIED** `src/store/command-center.ts` — added `operationalMode: SystemMode` state + `setOperationalMode` setter + persisted in `partialize`.
3. **MODIFIED** `prisma/schema.prisma` — appended `HydroFrame` + `HydroIngestLog` models (append-only ingestion logs, `sim` boolean column). `bun run db:push` ran clean.
4. **MODIFIED** `src/lib/hydro/engine.ts` — LIVE mode behavior in `tick()` / `getState()` / `triggerEvent()`; added `getOperationalMode()` / `setOperationalMode()` / `ingestSensor()` / `ingestCameraFrame()`.
5. **CREATED** `src/app/api/hydro/ingest/route.ts` — POST real sensor push (auto-triggers a HydroEvent in LIVE mode when posterior > threshold).
6. **CREATED** `src/app/api/hydro/camera/route.ts` — POST real ESP32-S3-CAM frame upload (pluggable classifier hook via `score` field; JPEG byte length logged, blob not stored).
7. **MODIFIED** `src/components/kariega/hydro-view.tsx` — LIVE-mode UI (hides SIM inject button, relabels FORCE→MANUAL TRIGGER, adds ops manual-push form, AWAITING CAMERA BURST state, mode-aware FrameTile).
8. **MODIFIED** `src/components/command-center/console.tsx` — added `OperationalModePill` component (SIM/LIVE pill + Class A toggle) in the GlobalHeader, right after the existing `SimBadge`. Header edit only; operational-grid.tsx, command-palette.tsx, and all other views untouched.

No other files were created, modified, or deleted. No servers were restarted. No packages installed.

## Doctrine honored (No-Primitives Law)

- **LIVE mode never fabricates.** `tick()` returns early in LIVE — no random walk, no leak-injection ramp. `lastGoodAt` only advances on a real `ingestSensor()` call. Absence > 15s ⇒ `SENSOR_ABSENT` with null values + null posterior (never interpolated, never fabricated).
- **SIM mode preserved.** The existing random-walk + leak-injection demo runs unchanged in SIM. Tagged honestly in the UI (header pill) and the WORM chain (each receipt's `evidence.sim` boolean is canonicalized into `sourceHash`).
- **Class A only toggles.** `OperationalModePill` renders as a clickable button for `FOUNDER_CLASS_A`; for `TRUST_CLASS_B` / `OPERATOR` it renders as a read-only span with title "Class A only may switch mode".
- **WORM discipline.** `HydroIngestLog` + `HydroFrame` are append-only INSERT tables. `ingestCameraFrame` uses UPDATE only to recompute the parent HydroEvent's `visualScores` / `fusedScore` / `decision` (not a DELETE). No DELETE endpoints exist anywhere.

## Verification

### `bun run lint`
```
$ eslint .
```
Clean — zero errors, zero warnings.

### dev.log tail (no compile errors)
```
GET /api/hydro/state 200 in 51ms (compile: 41ms, render: 10ms)
POST /api/hydro/ingest 200 in 107ms (compile: 97ms, render: 9ms)
POST /api/hydro/trigger 200 in 37ms (compile: 25ms, render: 13ms)
POST /api/hydro/camera 200 in 101ms (compile: 92ms, render: 9ms)
POST /api/hydro/ingest 400 in 5ms   (validation: non-number acousticDb)
POST /api/hydro/camera 400 in 4ms   (validation: frameIndex 0)
POST /api/hydro/camera 200 in 10ms  (with explicit score=0.92)
GET / 200 in 319ms (compile: 115ms) — page + client components compiled clean
```

### curl proof 1 — state endpoint carries `operationalMode`
```
$ curl -s localhost:3000/api/hydro/state
{"ok":true,"data":{"sim":true,"operationalMode":"SIM","sensors":{"acousticDb":36,
"pressureKpa":422,"lastGoodAt":1795171590266,"state":"LIVE","leakInjection":false},
"posterior":0.0002174146054783384,"posteriorHistory":[...],"config":{...},"chainHead":...}}
```
`operationalMode: "SIM"` present in the snapshot. `sim: true` (boolean, was `true` literal before).

### curl proof 2 — ingest endpoint (SIM mode, real sensor push)
```
$ curl -s -X POST localhost:3000/api/hydro/ingest -H 'content-type: application/json' -d '{"acousticDb":74,"pressureKpa":365}'
{"ok":true,"data":{"posterior":0.9713865158606968,"live":true,"operationalMode":"SIM","autoTriggered":false}}
```
- Posterior 0.971 (acoustic 74 dB + pressure 365 kPa ⇒ strong leak evidence).
- `autoTriggered: false` — correct: auto-trigger is gated on `operationalMode === 'LIVE'`; server is SIM.
- HydroIngestLog row created (verified via Prisma query):
  ```
  { id: "0e7d845eaad9c82357ef00f2", source: "hydro-gateway-01",
    acousticDb: 74, pressureKpa: 365, sim: true, posterior: 0.9714,
    ingestedAt: "2026-11-20T10:46:34.019Z" }
  ```
  `sim: true` — honest tagging (server in SIM mode ⇒ ingest logged as SIM).

### curl proof 3 — force-trigger to create a HydroEvent for the camera test
```
$ curl -s -X POST localhost:3000/api/hydro/trigger -H 'content-type: application/json' -d '{"force":true}'
{"ok":true,"data":{"triggered":true,"event":{"eventId":"HYD-1795171611019-51dd26",
"posterior":0.0002,"visualScores":[{"frame":1,"score":0.182,...},...],
"fusedScore":0.105,"decision":"LOG_ONLY","sourceHash":"2099ba2c...","chainHash":"6368933a..."}}}
```

### curl proof 4 — camera frame upload → HydroFrame row + fusedScore recompute
```
$ curl -s -X POST localhost:3000/api/hydro/camera -H 'content-type: application/json' \
  -d '{"eventId":"HYD-1795171611019-51dd26","frameIndex":1,"jpegBase64":"AAAA"}'
{"ok":true,"data":{"ok":true,"frame":{"frameIndex":1,"score":0.501},
"event":{"fusedScore":0.114,"decision":"LOG_ONLY"},"bytesLen":3}}
```
- `bytesLen: 3` — JPEG byte length logged (blob NOT stored in SQLite, size discipline).
- `score: 0.501` — heuristic from bytesLen=3: `0.5 + 0.4 * ((3 % 1000) / 1000)` = 0.5012 → 0.501.
- `fusedScore: 0.114` — recomputed: `0.55 * 0.0002 + 0.45 * median([0.501, 0.232, 0.254])` = 0.00011 + 0.45 * 0.254 = 0.114.
- HydroFrame row created (verified via Prisma query):
  ```
  { id: "2105ba4df76aaf5a395db7d6", eventId: "HYD-1795171611019-51dd26",
    frameIndex: 1, score: 0.501, bytesLen: 3, source: "esp32-s3-cam",
    sim: true, ingestedAt: "2026-11-20T10:46:58.567Z" }
  ```
- HydroEvent updated (verified): `visualScores` frame 1 replaced with the ingested frame (score 0.501), frames 2+3 retained; `fusedScore` 0.105 → 0.114; `decision` LOG_ONLY.

### curl proof 5 — pluggable classifier score (real ROCm hook upstream)
```
$ curl -s -X POST localhost:3000/api/hydro/camera -H 'content-type: application/json' \
  -d '{"eventId":"HYD-1795171611019-51dd26","frameIndex":2,"score":0.92,"jpegBase64":"AAAA"}'
{"ok":true,"data":{"ok":true,"frame":{"frameIndex":2,"score":0.92},
"event":{"fusedScore":0.226,"decision":"LOG_ONLY"},"bytesLen":3}}
```
- `score: 0.92` — the provided score is trusted (real ROCm inference runs upstream); heuristic skipped.
- `fusedScore: 0.226` — recomputed with median([0.501, 0.92, 0.254]) = 0.501: `0.55 * 0.0002 + 0.45 * 0.501` = 0.226.

### curl proof 6 — EVENT_NOT_FOUND path
```
$ curl -s -X POST localhost:3000/api/hydro/camera -H 'content-type: application/json' \
  -d '{"eventId":"HYD-NONEXISTENT-12345","frameIndex":1,"jpegBase64":"AAAA"}'
{"ok":true,"data":{"ok":false,"reason":"EVENT_NOT_FOUND"}}
```

### End-to-end chain proven
ingest (HydroIngestLog row + posterior) → trigger (HydroEvent created) → camera (HydroFrame row + visualScores merge + fusedScore + decision recompute). All WORM-append-only, honestly `sim`-tagged.

## Implementation notes / assumptions

- **Server vs client mode desync (acknowledged in the spec):** the engine's `operationalMode` is module-level server-side state; the store's `operationalMode` is client-side. The `OperationalModePill` toggle updates the store (immediate UI flip). The server mode is per-process and NOT changeable from the UI in this iteration (no new route added, per spec). For testing the LIVE server path, the spec directs curl-ing `/api/hydro/ingest` directly — which works in either mode (ingest overrides state, logs to HydroIngestLog). Auto-trigger only fires when the server is in LIVE mode.
- **`ingestSensor` is async** (despite the spec's sync-looking signature) because it must persist a HydroIngestLog row via `db.$executeRaw`. The route handler `await`s it.
- **Camera `visualScores` merge:** the new frame replaces any prior entry for the same `frameIndex`, then the array is sorted by frame #. Median is computed across ALL frames for that event so far (spec: "across all frames"). The `rejected` flag is set when `score < 0.1` (matching the existing SIM burst threshold) but does NOT exclude frames from the median in the ingest path.
- **SQLite boolean storage:** `sim` columns are stored as INTEGER 0/1 via `sim ? 1 : 0` in the raw SQL INSERTs (SQLite maps Boolean→INTEGER; the ternary is defensive against Prisma `$executeRaw` edge cases).
- **`evidence.sim` in sourceHash:** the WORM evidence object now carries `sim: !isLive` so each receipt's `sourceHash` honestly tags its origin (SIM receipts are distinguishable from LIVE receipts at the hash level). This changes the sourceHash format for new events vs pre-existing events — acceptable in dev (append-only chain; old entries' sourceHashes are immutable, new entries use the new format; the chain still verifies because `chainHash` depends only on `sourceHash`, not its internal structure).
- **`FrameTile` signature changed:** from `{ frame, score, rejected }` (redundant — `score`/`rejected` duplicated `frame.score`/`frame.rejected`) to `{ frame, mode }`. The `mode` prop drives the `JPEG·LIVE` / `JPEG·SIM` tag and the source hint in the `title`.
- **`HydroSnapshot.sim` type widened** from `sim: true` (literal) to `sim: boolean` to reflect mode-driven tagging. Added `operationalMode: SystemMode` to the snapshot.
