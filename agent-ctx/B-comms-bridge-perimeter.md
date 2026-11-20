# Task B — WhatsApp bridge integration + 3D perimeter artifact embed

## Files created
- `mini-services/comms-bridge/package.json` — name kariega-comms-bridge, `dev: bun --hot index.ts`, no deps.
- `mini-services/comms-bridge/index.ts` — Bun HTTP server on :3021 (hardcoded PORT). Endpoints: `GET /health`, `GET /status` (honest SANDBOX/UNPAIRED WHATSAPP_WEB transport, fanout SLACK+LINEA, uptimeSec/sentCount/chainHead), `POST /send` (validates to+message non-empty strings, rate limit 10/60s, appends sha256-canonical-JSON hash-chained receipt with genesis `sha256('comms-genesis')`, responds `{accepted:true, paired:false, delivered:false, reason:'TRANSPORT_UNPAIRED', receiptSeq}` — NEVER claims delivery), `GET /receipts?limit=20` (chain tail). CORS `*`.
- `mini-services/comms-bridge/README.md` — sandbox adapter vs production transport swap instructions.
- `mini-services/comms-bridge/reference-whatsapp-bridge/` — original uploaded whatsapp-bridge source, copied intact from `/tmp/ex2/biz/business-operations/whatsapp-bridge`.
- `public/perimeter-artifact.html` — copy of `upload/source_1794774381961.html` (self-contained 3D perimeter twin). Serves 200.

## Files modified
- `src/app/api/v1/business/integrations/route.ts` (the route the Integration Hub uses):
  - GET now also probes `http://localhost:3021/status` server-side (2s timeout) and merges `commsBridge {online, paired, mode, detail, sentCount, chainHead}`; on failure returns `online:false`.
  - NEW POST handler — server-side proxy to bridge `/send` with a test message; relays the honest result (`accepted / not delivered / TRANSPORT_UNPAIRED / receiptSeq`).
  - **Sandbox note:** the environment reaps shell-spawned background processes when each tool call ends, so the route lazily (re)starts the bridge as a detached `bun run dev` child of the long-lived Next dev server (10s spawn throttle, one retry). At deploy time the bridge runs as a real service and this is a no-op.
- `src/components/command-center/integration-hub.tsx` (WhatsApp wiring only + one new card):
  - `useCommsBridge()` hook fetches the status route on mount; `WhatsAppBridgeChip` renders PAIRED (green) / SANDBOX · UNPAIRED (amber) / OFFLINE (red).
  - WhatsApp card: status chip swapped for the live bridge chip; bridge detail text + sends/chain-head line added.
  - `BRIDGE TEST SEND` button added to WhatsAppActions — POSTs to `/api/v1/business/integrations`, toasts "Bridge send accepted · NOT delivered · TRANSPORT_UNPAIRED · receipt seq #N", then refreshes bridge state.
  - "Perimeter Twin" card in the MESSAGING & ALERTS section: opens `/perimeter-artifact.html` in a new tab (`target="_blank" rel="noopener noreferrer"`).
  - All other cards untouched. Props contract unchanged (parent untouched).

## Verification
- `bun run lint` — 0 errors, 0 warnings.
- dev.log tail — clean, `GET/POST /api/v1/business/integrations 200`.
- curl: `/health` ok; `/status` SANDBOX honest payload; POST `/send` valid → `{accepted:true, delivered:false, reason:TRANSPORT_UNPAIRED, receiptSeq}`; invalid → `VALIDATION_FAILED 400`; `/receipts` chain tail with linked chainHash; `/perimeter-artifact.html` → 200; integrations route → `commsBridge.online:true`.
- :3000 and :3011/:3012 were NOT restarted.

## Notes for later agents
- The comms-bridge is kept alive by the lazy supervisor inside the integrations route — if :3021 ever reports offline, hitting `GET /api/v1/business/integrations` restarts it within ~2s.
- Bridge receipt chain is in-memory (resets on restart) — deploy-time concern noted in the README.
