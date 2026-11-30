# Kariega Command Center — Operations, Developer & User Guide

**One floor. The Kariega Protocol for Isuzu Motors South Africa.** Edge-AI digital twins, B-BBEE/ESD verification, a live WORM ledger, an embodied agent avatar, a planetary twin, a hydro-gateway, and a ground-truth evidence console — embedded across every drop of water, every truck exported, and every Rand of ESD spend.

This document serves three audiences. Jump to your section:

- [For Administrators](#for-administrators) — running, verifying, and governing the system
- [For Developers](#for-developers) — architecture, internals, extension points
- [For Users](#for-users) — navigating the console, FAQs, common tasks

---

# For Administrators

## 1. System overview

The Kariega Command Center is a **single-route Next.js 16 app** (`/`) backed by three mini-services and a local-first WORM ledger. Everything runs locally — no phone-home, no cloud API keys for core verification.

| Component | Port | Role |
|---|---|---|
| Next.js app | 3000 | The Console (UI + API routes) |
| kariega-engine | 3011 (socket.io) / 3012 (HTTP) | The WORM chain writer + estate telemetry authority |
| kariega-ingestion | 1883 (MQTT broker) / 3013 (socket.io) / 3014 (health) | Edge telemetry ingest → WORM bridge |
| comms-bridge | 3021 | WhatsApp sandbox adapter (honest, never claims delivered) |

**The single-writer invariant:** only the engine process writes to `db/chain.jsonl`. Every other producer (Next.js routes, the ingestion service) posts to `POST /business/append` with an HMAC token. No direct file writes from anywhere else.

## 2. Starting the system

```bash
cd /home/z/my-project
bun run dev          # Next.js on :3000 (background)
# mini-services (each in its own dir):
cd mini-services/kariega-engine && bun run dev      # :3011 / :3012
cd mini-services/kariega-ingestion && bun run dev   # :1883 / :3013 / :3014
cd mini-services/comms-bridge && bun run dev        # :3021
```

The boot handshake (`GET /api/v1/boot`) runs `BOOTING → CONNECTING → SYNCING → READY` (or `DEGRADED` if the engine is down). The boot terminal renders until READY; the Console never white-screens (the boot route returns a degraded report on any failure, never 500).

## 3. The WORM chain — the spine

The chain is **append-only JSONL** (`db/chain.jsonl`) with three companion files:

| File | Size | Purpose |
|---|---|---|
| `db/chain.jsonl` | ~12 MB | The chain — one signed entry per line (60k+ entries) |
| `db/tail.json` | 245 bytes | Fast-read index: `{ genesis, seq, head, entriesCount }` — fsync'd after every append |
| `db/verify-status.json` | 273 bytes | Cached full-verify result — boot reads this instead of re-hashing |
| `db/checkpoints.json` | 2 KB | Merkle root every 1000 entries — fast verify = last checkpoint + ≤1000 since |
| `db/chain.json.retired` | 17 MB | The legacy single-file chain (retired, never deleted — WORM doctrine) |
| `db/identity.json` + `identity-key.json` | — | Ed25519 keypair (public key for verification, private key for signing) |

**Boot latency: ~13 ms** (reads `tail.json` + `verify-status.json` — does NOT re-hash 60k entries). The chain's integrity is *assumed* from the last full verification (timestamped in `verify-status.json`).

### On-demand full verify (for auditors)

```bash
curl http://localhost:3000/api/chain/verify
# → { ok: true, entriesCount: 19286, head: "1f5f5108…", summary: "✅ CHAIN INTACT: 19286 entries verified" }
```

This runs the full O(n) SHA-256 re-hash + Ed25519 signature verification + genesis + seq-continuity + TSA-anchor check, and writes the result to `verify-status.json`. Five failure modes: `SOURCE_HASH_MISMATCH` (tamper), `SEQ_GAP` (delete), `CHAIN_LINK_BROKEN` (splice), `SIG_INVALID` (spoof), `GENESIS_MISMATCH` (wrong chain).

### Self-healing `open()`

The engine's `KariegaChain.open()` is self-healing:
- **Fresh start** → creates empty `chain.jsonl` + `tail.json`.
- **Legacy `chain.json` only** → migrates to `chain.jsonl` + retires the legacy file.
- **Both exist (hot-reload fork)** → picks the higher-seq authoritative source, rewrites the other, retires the stale.
- **Torn tail (mid-flush crash)** → discards the last incomplete line, resumes from the last complete one.

The engine can never birth a partial or forked chain from a hot-reload.

## 4. HMAC authentication

`POST /business/append` (the only chain-write endpoint) requires a shared token:

```bash
# Set in the environment of the engine + every producer:
export KARIEGA_APPEND_TOKEN="your-secret-hmac-token"
```

- The engine validates `x-kariega-token` header against `KARIEGA_APPEND_TOKEN` (default `kariega-dev-token` for the prototype).
- The Next.js business routes + the ingestion service both send this header.
- Unauthenticated appends → HTTP 401.

**Production:** set a real token. The prototype default is logged as a warning on every bridge call.

## 5. RBAC — the three roles

| Role | Label | Access |
|---|---|---|
| `FOUNDER_CLASS_A` | Class A · Founder/CEO | Full custody — all views + TOTP override |
| `TRUST_CLASS_B` | Class B · Trust/ESD | Financials + trust gates read-only; NO live security feeds (events hidden) |
| `OPERATOR` | Operator · Security/MLOps | Camera feeds + MLOps pipeline; financial + MOI data hidden from DOM |

Switch roles via the header dropdown. Hidden views are **absent from the DOM** (not just hidden visually). A role change that orphans the active view falls back to `command`.

## 6. Fail-closed discipline

- **Sensor absence > 15 s** → `SENSOR_ABSENT` (never interpolated, never fabricated).
- **Thermal breach** (APU > 85 °C) or **churn > 40 %** → full-screen fail-closed lock; only a Class A TOTP override unlocks it.
- **Every state transition is receipted** to the WORM chain.
- The ingestion service never silently retries a failed bridge — the alarm stays in `telemetry.jsonl` and is reported as not-on-chain.

## 7. Operational modes

- **SIM** — the engine fabricates telemetry (random walk + leak injection). Every value tagged `SIM` in the value, the ledger, and the UI (No-Primitives Law: three-layer tagging).
- **LIVE** — the engine NEVER fabricates. Real values arrive only via `/api/hydro/ingest` (sensor push) or the ingestion service (MQTT). Absence > 15 s → `SENSOR_ABSENT`.

Toggle via the operational-mode pill in the header (Class A only). The toggle POSTs to `/api/hydro/mode` first; the store only updates on success (fail-closed rollback).

## 8. Verification checklist

```bash
# 1. App alive
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/api/v1/boot    # 200, <50ms

# 2. Chain intact
curl -s http://localhost:3000/api/chain/verify | jq '.summary'

# 3. Engine alive
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3012/state           # 200

# 4. HMAC enforced (should 401)
curl -s -X POST http://localhost:3012/business/append -H 'content-type: application/json' -d '{"type":"HEARTBEAT"}'  # 401

# 5. Ingestion bridge
curl -s http://localhost:3014/health | jq '.wormBridgedCount'                  # >0 after ~30s

# 6. VVU Estate ledger
curl -s http://localhost:3000/api/edge/stats | jq '.integrity'
```

## 9. Backups

The chain is a local file — back up the whole `db/` directory:
```bash
tar czf kariega-db-$(date +%F).tgz db/
```
The retired `chain.json` is preserved alongside `chain.jsonl` (WORM doctrine: retire, never delete).

---

# For Developers

## 1. Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  BROWSER (Next.js :3000)                                        │
│  page.tsx → BootTerminal → Console (the shell)                  │
│   ├─ GlobalHeader (FSM state · WORM ticker · role · ⌘K)         │
│   ├─ SidebarNavigation (RBAC-conditional nav)                   │
│   ├─ MainGrid (the active view)                                 │
│   ├─ FailClosedOverlay                                          │
│   └─ CommandPalette                                             │
└─────────────────────────────────────────────────────────────────┘
                              │  (server-side fetch — browser never calls mini-services directly)
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
     ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
     │ Engine :3011 │ │ Ingestion    │ │ comms-bridge │
     │ /:3012       │ │ :1883/:3013  │ │ :3021        │
     │ chain.jsonl  │ │ telemetry.   │ │ (sandbox)    │
     │ (single      │ │ jsonl        │ │              │
     │  writer)     │ │ → /business/ │ │              │
     │              │ │   append     │ │              │
     └──────────────┘ └──────────────┘ └──────────────┘
            │  POST /business/append (x-kariega-token HMAC)
            ▼
     db/chain.jsonl + tail.json + verify-status.json + checkpoints.json
```

**Gateway rule:** browser → mini-service requests use `?XTransformPort={port}` in the URL. Server-to-server calls (Next.js → engine, ingestion → engine) go directly to `http://localhost:{port}`.

## 2. File structure

```
src/
├── app/
│   ├── page.tsx                    # BootTerminal → Console
│   ├── layout.tsx                  # Geist fonts + Toaster
│   ├── globals.css                 # Kariega theme (--k-*) + VVU Estate theme (--ground-*)
│   └── api/
│       ├── v1/boot                 # Fast boot (tail.json + verify-status.json)
│       ├── v1/business/            # state, nodes, integrations, perry/{respond,speak}, twin/state, webhooks/payments
│       ├── v1/system/unlock        # TOTP override
│       ├── chain/{verify,tamper-test,export}   # WORM verifier
│       ├── hydro/{state,ingest,camera,trigger,events,mode,inject}   # Hydro-Gateway
│       ├── outreach/{state,contact,draft,touch}   # AI business development
│       ├── edge/{batch,stats,ingest,verify,events}   # VVU Estate edge ledger
│       ├── evidence/{review,workflow,audit/certificate,notes/extract}  # VVU evidence
│       ├── contracts/{validate,log,golden-vectors,edge-event-v1}       # VVU contracts
│       └── estate/settings         # VVU settings
├── components/
│   ├── command-center/             # console.tsx, boot-terminal, command-palette, operational-grid, integration-hub, onboarding-funnel, resizable-grid-shell, fail-closed-overlay
│   ├── kariega/                    # estate-view, pipeline-view, models-view, events-view, agents-view, chain-view, hydro-view, outreach-view, shared.tsx
│   │   ├── perry-twin-panel.tsx    # 3D GLB head + Web Audio lip-sync
│   │   ├── perry-agent-chat.tsx    # 6-agent chat with Perry
│   │   ├── planetary-twin-view.tsx # 3-facet twin shell
│   │   ├── twin/                   # urban-massing, hydro-basin, neural-observatory scenes (R3F)
│   │   └── spatial-twin-3d.tsx     # Wireframe massing (COMMAND hero)
│   ├── estate/                     # VVU Estate: estate-shell, command-palette, workspaces/*, evidence/*
│   └── ui/                         # shadcn/ui (New York style)
├── lib/
│   ├── kariega/
│   │   ├── chain.ts                # ★ KariegaChain — JSONL + self-healing open() + tail.json + checkpoints + Merkle
│   │   ├── verify.ts               # Pure verifier (5 failure modes) + verify-status cache
│   │   ├── server.ts               # engineFetch, readChainTail, readChainFile, chainDir
│   │   ├── types.ts                # CommandCenterView, AgentInfo, ChainEntry, VerifyResult
│   │   ├── vocabulary.ts           # Receipt types (TELEMETRY, PERRY_UTTERANCE, …) + reasons
│   │   └── registry-seed.ts        # Estate sites/assets/models seed
│   ├── business/                   # server.ts (buildBusinessState, appendReceipt), types, payments, client
│   ├── hydro/engine.ts             # Bayesian posterior + ESP32 snapshot fusion + SIM/LIVE
│   ├── outreach/                   # engine.ts (AI drafting), seed.ts (13 real SA industrial contacts)
│   ├── twin/data.ts                # 19 faithful Gqeberha spatial features
│   └── estate/                     # VVU: chain (EdgeEvent SQLite), eis, audit, contract, extract, gqeberha, registry
├── store/
│   ├── command-center.ts           # Zustand FSM store (bootPhase, role, view, operationalMode, RBAC)
│   └── kariega.ts                  # Engine socket state
└── hooks/                          # use-toast, use-mobile

mini-services/
├── kariega-engine/                 # :3011/:3012 — chain writer + estate telemetry + socket.io
├── kariega-ingestion/              # :1883/:3013/:3014 — MQTT broker + telemetry.jsonl + alarm→WORM bridge
└── comms-bridge/                   # :3021 — WhatsApp sandbox adapter

prisma/schema.prisma                # 22 models (Kariega business + VVU Estate evidence)
public/perry/head/                  # LeePerrySmith.glb + Map-COL.jpg + normal map (local-first)
```

## 3. The chain internals (`src/lib/kariega/chain.ts`)

The `KariegaChain` class is the spine. Key API:

```ts
KariegaChain.open(dir)          // self-healing: migrate/fork-heal/torn-tail + load tail
chain.append(payload, meta)     // O(1): one JSONL line (fsync) + tail.json (fsync) + checkpoint every 1000
chain.seq / .head / .entriesCount / .genesis   // from in-memory tail (O(1))
chain.tail(n) / .slice(offset, limit) / .raw() // read from JSONL
chain.meta()                    // { genesis, seq, head, entriesCount, identity, chainPath }
```

**Hash scheme** (RFC 8785 JCS canonicalisation):
- `source_hash(n) = SHA256("VVU-SOURCE-v1" || canonicalize(payload_n))`
- `chain_hash(n) = SHA256("VVU-CHAIN-v1" || chain_hash(n-1) || source_hash(n) || seqBE64(n))`
- `GENESIS = SHA256("VVU-CHAIN-v1" || "GENESIS")`
- Ed25519 signature over `source_hash`.

**Append flow:** compute hashes → sign → `fs.openSync('a')` + `writeFileSync` + `fsyncSync` (durable) → write `tail.json` (temp + fsync + rename) → every 1000th entry, read the last 1000 entries + compute a Merkle root → append to `checkpoints.json`.

## 4. Adding a new receipt type

1. Add to `src/lib/kariega/vocabulary.ts`:
   ```ts
   MY_NEW_RECEIPT: 'MY_NEW_RECEIPT', // description
   ```
2. Append from any server route:
   ```ts
   import { appendReceipt } from '@/lib/business/server'
   import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'
   const receipt = await appendReceipt(RECEIPT_TYPES.MY_NEW_RECEIPT, { foo: 'bar' }, { actor: 'system' })
   if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable' }, { status: 503 })
   ```
3. The receipt lands in `chain.jsonl` + `tail.json` updates + the socket broadcasts `chain:append`.

## 5. Adding a new view

1. Add to `CommandCenterView` union in `src/lib/business/types.ts`.
2. Add to `ROLE_VIEWS` in `src/store/command-center.ts` (which roles see it).
3. Add a `NavItem` to `NAV_COMMAND` or `NAV_OPS` in `src/components/command-center/console.tsx`.
4. Add the `view === 'xxx'` branch to the `body` IIFE.
5. Add to `VIEW_META` in `src/components/command-center/command-palette.tsx`.

For a **full-takeover view** (like VVU Estate), add an early return before the main layout:
```tsx
if (view === 'xxx') return <MyShell />
```

## 6. The Perry digital twin (`perry-twin-panel.tsx`)

- **3D head**: `LeePerrySmith.glb` loaded via `useLoader(GLTFLoader)` + `MeshPhysicalMaterial` (PBR skin: transmission, clearcoat, subsurface attenuation).
- **Lip-sync**: a Web Audio `AnalyserNode` reads the TTS playback RMS → writes to a shared `ampRef` → the head's `useFrame` nods/sways in sync (`rotation.x/y` scaled by amplitude). The static head scan has no morph targets, so the motion is the honest proof.
- **Telemetry → material**: HR>100 → red attenuation (fever); HYD<0.5 → high clearcoat (dry skin); alert → red.
- **Audio controls**: `GainNode` (volume) + mute toggle.
- **No-Primitives Law**: if the GLB fails → `BLOCKED_MISSING_ASSET` overlay (zero fallback geometry).
- **Server**: `/api/v1/business/perry/respond` (LLM reply + `PERRY_UTTERANCE` WORM receipt) + `/api/v1/business/perry/speak` (TTS wav).

## 7. The VVU Estate console (`components/estate/`)

A parallel self-contained console with its **own SQLite EdgeEvent chain** (separate from the engine's JSONL chain):
- `EdgeEvent` — hash-chained evidence ledger (acoustic.db, flow.lpm, vibration.hz, device.gps, operator.notes).
- `GapReview` — epistemic gap analysis (SUPPORTED/PARTIAL/UNSUPPORTED + gap matrix).
- `AuditReceipt` — `vvu-audit-receipt-v1` exports (seq range, genesis/terminal hash, verdict).
- `WorkflowItem` — INGESTED → GAP_REVIEW_PENDING → REMEDIATION_REQUIRED → SEALED.
- `ContractVerdictLog` — `vvu.edge-event` v1 contract validation observability.

12 workspaces: mission, contract, evidence, twin, metro, safegrid, fieldkit, ops, docs, commercial, kariega, trust. Takes over the full viewport when selected; the "← KARIEGA CONSOLE" button returns.

## 8. CSS — the lesson learned

The project's `globals.css` holds two themes: the Kariega theme (`--k-*` vars) and the ingested VVU Estate theme (`--ground-*` vars + `.vvu-estate` classes). **When appending a `:root` block from another file, always include the opening `:root {`** — bare CSS declarations outside a block cause Turbopack's strict parser to throw `CssSyntaxError: Unexpected }`.

**Brace-balance diagnostic:**
```bash
awk '{ for(i=1;i<=length($0);i++){c=substr($0,i,1); if(c=="{")d++; if(c=="}")d--} if(d<0){print NR": depth="d; exit} } END{print "final depth: "d}' src/app/globals.css
```
final depth 0 = balanced. A negative line = the stray `}`.

## 9. Prisma + the stale-client pattern

The project uses Prisma (SQLite). After schema changes:
```bash
bun run db:push    # creates tables + regenerates the client
```
For tables added mid-session (without a client regen), the established pattern uses raw SQL:
```ts
await db.$queryRaw`SELECT * FROM HydroEvent WHERE ...`
await db.$executeRaw`INSERT INTO HydroEvent ... VALUES (...)`
```
Always run `db:push` after schema edits to avoid falling back to raw SQL.

## 10. z-ai-web-dev-sdk (server-side only)

The SDK powers Perry (LLM `chat.completions.create` + TTS `audio.tts.create`). **Never import it in client code** — it's server-only. The TTS API supports `wav`/`pcm` (not `mp3`); max 1024 chars/request; voices: `tongtong`, `jam` (English), `xiaochen`, etc.

## 11. Lint + verify

```bash
bun run lint          # ESLint — must be clean
bun run db:push       # after schema changes
```

---

# For Users

## 1. Getting started

The app opens with a **boot terminal** (BOOTING → CONNECTING → SYNCING → READY). Once READY, the Console appears with a header, a left sidebar, and the active view. The footer carries the live WORM chain head ticker.

## 2. The sidebar — what each view does

| Nav item | What it is |
|---|---|
| **Command** | The widget dashboard — KPIs, trust gates, the spatial twin hero, live estate pulse |
| **Protocol** | The Kariega Protocol onboarding funnel (Day-0: identity → evidence → revenue → telemetry → twin) |
| **Grid** | The operational spreadsheet (resizable columns, node filter, WORM tail) |
| **Rails** | Integration Hub — payments (Paystack/Stitch), messaging (WhatsApp/Discord), OAuth, accounting |
| **Ledger** | The WORM chain view — every receipt, the verifier, tamper-test, export |
| **Outreach** | AI-drafted business development pipeline (13 real SA industrial contacts) |
| **Twin** | The Planetary Digital Twin — 3 facets: Urban Massing, Hydro-Basin, Neural Observatory |
| **Perry** | The embodied agent chat — message any of 6 agents, Perry speaks the reply (3D head + audio) |
| **VVU** | The VVU Estate console — ground-truth evidence ledger, gap reviews, audit receipts (full-takeover) |
| **Estate** | Industrial asset monitoring — fail-closed telemetry per node |
| **Pipeline** | The six-phase YOLO training/deployment pipeline |
| **Models** | Multi-tenant model registry + drift monitor |
| **Events** | SENTINEL CV surveillance stream (Class A/B only) |
| **Agents** | The six-agent orchestrator mesh (ATLAS, SENTINEL, ORACLE, PIPELINE, LINTER, FORGE) |
| **Hydro** | The Hydro-Gateway — Bayesian leak detection + ESP32-S3-CAM snapshot fusion |

## 3. Perry — the embodied agent

1. Click **Perry** in the sidebar.
2. Pick an agent (ATLAS, SENTINEL, ORACLE, PIPELINE, LINTER, FORGE) from the "SPEAK TO" grid.
3. Type a message + press Enter (or click SEND).
4. The agent replies (real LLM, in-character) — the reply is tagged with a **WORM seq** (every utterance is receipted).
5. Perry's 3D head **speaks the reply aloud** (TTS) — the head nods and sways in sync with the audio.
6. Use the **mute button** + **volume slider** (Perry's own audio window) to control playback.

Perry's vitals (HR, HYD, BP) reflect the estate's health — HYD tracks the live Hydro-Gateway posterior. If the GLB fails to load, you'll see `BLOCKED_MISSING_ASSET` (no fake face — No-Primitives Law).

## 4. The Planetary Twin

Click **Twin** → three tabs:
- **Urban Massing** — 2.5D extrusions of the Bird Street / Donkin / Struandale precincts (real footprints, volumes, density). Drag to rotate, scroll to zoom.
- **Hydro-Basin** — the Struandale 50-Year Retention Basin with **live Hydro-Gateway sensor readouts** (acoustic dB, pressure kPa, posterior, fusion score).
- **Neural Observatory** — the Donkin corridor massing + MRNN generative-sequence token shimmer + planetary scale horizons.

## 5. The Hydro-Gateway

Click **Hydro** → the Bayesian leak-detection view:
- Acoustic + pressure sensors → gateway computes a posterior (leak probability).
- Posterior > 0.62 → triggers a 3-frame ESP32-S3-CAM snapshot burst.
- ROCm classifier scores the frames → fused decision (ALERT or LOG_ONLY).
- Toggle **SIM/LIVE** in the header (Class A only). In LIVE, the engine never fabricates — real ingest only.

## 6. The VVU Estate console

Click **VVU** → the full-screen ground-truth console (lime theme). 12 workspaces:
- **Mission** — estate briefing, chain health, live ledger pulse.
- **Contract** — the `vvu.edge-event` v1 schema validator + golden vectors.
- **Evidence** — capture, extract, gap-review, provenance, audit export.
- **Twin** / **Metro** — Gqeberha 3D precinct extrusion + Struandale corridor massing.
- **SafeGrid** / **FieldKit** — acoustic press telemetry + edge node onboarding.
- **Ops** — evidence workflow lifecycle + remediation queue.
- **Docs** / **Commercial** / **Kariega** / **Trust** — docs, BOM, value map, POPIA/ISO 27037.

Click **← KARIEGA CONSOLE** (top-right) to return.

## 7. The command palette (Ctrl+K)

Press **Ctrl+K** anywhere → jump to any view, switch role, toggle motion/audio. Keyboard shortcuts: Ctrl+1..9, Ctrl+0 for the VVU Estate workspace shortcuts.

## 8. Frequently asked questions

**Q: The boot screen is stuck on "SYNCING".**
A: The engine (`:3012`) is likely down. Check `mini-services/kariega-engine` is running. The boot degrades gracefully (renders DEGRADED) — it never white-screens.

**Q: A view is missing from my sidebar.**
A: Your role doesn't have access. Operators don't see financial/outreach views; Class B doesn't see Events. Switch to Class A (header dropdown) for full access.

**Q: Perry isn't speaking.**
A: Either the TTS route failed (check `/api/v1/business/perry/speak` returns 200) or the browser blocked autoplay. Clicking SEND is a user gesture, so AudioContext should resume. If Perry shows `BLOCKED_MISSING_ASSET`, the GLB head scan failed to load (check `public/perry/head/LeePerrySmith.glb` exists).

**Q: The Hydro view shows SENSOR_ABSENT.**
A: In LIVE mode, no sensor has pushed data in >15 s. Either switch to SIM (header pill) or push a reading via `POST /api/hydro/ingest { acousticDb, pressureKpa }`.

**Q: How do I verify the chain is intact?**
A: Open **Ledger** → click "VERIFY", or `curl http://localhost:3000/api/chain/verify`. The full O(n) verify runs + caches the result. The boot route reads the cache (fast).

**Q: The WORM ticker in the footer isn't moving.**
A: The engine isn't appending. Check the engine is alive (`curl http://localhost:3012/state`). The ticker updates on every `chain:append` socket event.

**Q: How do I ingest real edge telemetry?**
A: The ingestion service (MQTT broker `:1883`) accepts messages on `kariega/{site}/{asset_type}/{asset_id}/telemetry/{metric}` + `.../alarm`. Alarms bridge to the WORM chain via `/business/append`. See `mini-services/kariega-ingestion/README.md`.

**Q: Can I add a new agent to Perry's chat?**
A: The 6 agents are seeded in `mini-services/kariega-engine/lib/agents.ts`. Add an entry there + to the `AGENTS` array in `src/components/kariega/perry-agent-chat.tsx` + to the LLM personas in `src/app/api/v1/business/perry/respond/route.ts`.

**Q: The VVU Estate chain shows "AWAITING GENESIS".**
A: No edge events have been ingested yet. The EdgeEvent chain is empty. Post a batch via `POST /api/edge/batch` or wait for the ingestion service's SIM publishers.

**Q: I see a SIM badge everywhere.**
A: Correct — the estate is SIM-tagged (demo) pending production ingest. Every value carries `SIM` in the value, the ledger, and the UI (No-Primitives Law: three-layer tagging). Switch to LIVE mode for real ingest (Class A only).

---

## Quick reference — environment variables

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `file:./db/custom.db` | SQLite path |
| `KARIEGA_APPEND_TOKEN` | `kariega-dev-token` | HMAC token for `/business/append` |
| `MQTT_BROKER` | (local aedes) | MQTT broker URL for the ingestion service |
| `TOTP_MASTER_KEY` | (env) | TOTP master key for the fail-closed override |

## Quick reference — the 22 Prisma models

**Kariega business**: OperatorProfile, TrustGate, EdgeNode, Integration, OutreachContact, OutreachAction, HydroEvent, HydroConfig, HydroFrame, HydroIngestLog, VerifyRecord.

**VVU Estate**: EdgeEvent, GapReview, AuditReceipt, WorkflowItem, ContractVerdictLog, EstateSetting.

---

*This document is the single source of truth for operating, developing, and using the Kariega Command Center. The system is local-first, fail-closed, and receipted — every value it shows is anchored in the WORM SHA-256 chain.*
