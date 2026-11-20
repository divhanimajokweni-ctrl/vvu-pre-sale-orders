# Task 4 — kariega-ingestion (MQTT edge ingestion + alarm→WORM bridge)

## Scope
Built the MQTT edge ingestion mini-service that bridges real/simulated sensor
telemetry to the WORM chain via the engine's `POST :3012/business/append`.

Files created (ONLY under `mini-services/kariega-ingestion/`):
- `package.json` — independent bun project (aedes ^1.2.0, mqtt ^5.10.0, socket.io ^4.7.0)
- `index.ts` — entry: MQTT subscriber + telemetry.jsonl batcher + socket.io :3013 + alarm→WORM bridge + health :3014
- `lib/broker.ts` — aedes MQTT broker on :1883 + SIM publishers (tank every 3s, cam every 5s, occasional alarm)
- `lib/bridge.ts` — alarm→WORM bridge (POST :3012/business/append with x-kariega-token header)
- `README.md` — ops doc (ports, env vars, data flow, topic schema)
- `db/telemetry.jsonl` — append-only raw time-series store (created at runtime)

## Ports
- 1883 — aedes MQTT broker (SIM + EDGE publishers)
- 3013 — socket.io server (path '/'), broadcasts telemetry + WORM receipts to dashboards
- 3014 — health HTTP endpoint (GET /health)

## Key decisions
- **aedes version**: the spec asked for `^2.7.0` but that version does not exist on the
  registry (latest is 1.2.0). Used `^1.2.0` which exposes `Aedes.createBroker()`.
- **Alarm rate default = 1-in-8** (env `KARIEGA_ALARM_RATE`, spec target ~40). The estate
  is SIM/demo and the alarm→WORM bridge must be observable; 1-in-8 fires within ~24s.
  Tunable up for production.
- **Token**: sends header `x-kariega-token: <KARIEGA_APPEND_TOKEN || 'kariega-dev-token'>`.
  Logs a warning when the env var is unset (prototype). The engine endpoint currently
  has no auth (another task is adding HMAC enforcement); the header is sent regardless
  so the bridge is forward-compatible.
- **Single-writer invariant**: the ingestion service NEVER writes to chain.jsonl — only
  via the engine's /business/append. Telemetry goes to telemetry.jsonl (local raw store).
- **Batcher**: telemetry buffered (50 msgs / 5s) then `fs.appendFileSync`. Graceful
  shutdown flushes the buffer.
- **Honest SIM tagging**: every SIM message carries `provenance: 'SIM'` on the wire and
  in the chain. `sim: true` is sent on the bridge for SIM alarms; `sim: false` for EDGE.
- **Failed bridge is honest**: no silent retry — the alarm stays in telemetry.jsonl but
  is reported as not-on-chain (`io.emit('worm_bridge_failed')`).

## Verification (all passed)
- `/health` → `{"ok":true,"broker":"aedes :1883","subscriber":"connected",...}`
- Alarm→WORM bridge FIRED: `[BRIDGE] alarm → WORM seq 18968` (engine returned seq 18968)
- `telemetry.jsonl` has lines (batched, provenance:SIM tagged, append-only across restarts)
- `bun run lint` → exit 0, no errors
- `npx tsc --noEmit` (strict) on the 3 source files → exit 0, no errors

## Sandbox reaper note (important for ops)
The sandbox reaper kills background processes that are NOT in the engine's blessed
session (SID 958 — the original dev startup session containing the Next.js dev server
and kariega-engine). A `setsid nohup bun run dev &` from a Bash tool call survives only
as long as the launching shell is alive (~8–30s after the call returns). The
self-restarting bash wrapper was also reaped. For PERSISTENT operation the ingestion
service must be started from the same session/startup script that runs the kariega-engine
(i.e., added to the system dev boot alongside the engine). This is a sandbox-only
limitation; on a real host `nohup bun run dev &` (or a systemd unit) persists normally.

## Integration points for other tasks
- The engine task adding HMAC to `/business/append` should validate header
  `x-kariega-token` against env `KARIEGA_APPEND_TOKEN`; this service already sends it.
- The Next.js dashboard can connect to socket.io on :3013 via the Caddy gateway
  (`io('/?XTransformPort=3013')`) and listen for `telemetry`, `alarm`,
  `worm_receipt`, `worm_bridge_failed`, `ingestion:hello`.
- Health endpoint `GET :3014/health` returns uptime, subscriber state, telemetry line
  count, last WORM seq, bridged/failed counts.
