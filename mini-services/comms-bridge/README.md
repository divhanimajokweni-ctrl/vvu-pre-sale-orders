# kariega-comms-bridge

Sandbox adapter (port **3021**) for the WhatsApp Web -> Slack/Linea fan-out bridge.

## Sandbox adapter (`index.ts`)

- Same API surface as the production bridge: `GET /health`, `GET /status`,
  `POST /send`, `GET /receipts?limit=20`.
- Honest fail-closed posture: the whatsapp-web.js transport requires QR pairing
  on a host with a browser + phone, which this sandbox cannot do. The adapter
  therefore reports `paired: false, mode: 'SANDBOX'` and NEVER claims delivery.
  Every accepted send is appended to an in-memory hash-chained receipt log
  (sha256 canonical JSON, genesis `sha256('comms-genesis')`).
- Rate limit: 10 sends / 60s.

## Production transport (`reference-whatsapp-bridge/`)

The original uploaded `whatsapp-bridge` source — the real whatsapp-web.js
implementation with Slack and Linea fan-out, kept intact and unmodified as the
deployment artifact reference.

## Swap at deploy time

On the customer host, replace the adapter's transport layer with
`reference-whatsapp-bridge/server.js` (whatsapp-web.js + QR pairing) while
keeping the same HTTP surface (`/health`, `/status`, `/send`, `/receipts`).
The Integration Hub probes `/status` server-side only — no change is needed
on the Next.js side.
