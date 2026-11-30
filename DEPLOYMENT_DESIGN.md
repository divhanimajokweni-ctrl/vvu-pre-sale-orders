# Kariega SafeSpace — Deployment Design & Success Gates

This document is the deployment contract for the Kariega SafeSpace corrected
agent-inference build. It covers (A) the system architecture, (B) the
corrected SafeSpace inference pipeline and the five bug fixes, (C) the Perry
agent face, (D) runtime dependencies, and (E) the **success gates** — every
gate is a verifiable check with a concrete command, not a prose claim.

The deliverable archive is `Final Kariega.zip` — runtime code only (source,
scripts, configs, public assets, prisma schema, mini-services without
node_modules). Build artefacts (`.next/`), `node_modules/`, the WORM chain
and runtime DB (`db/*.json`, `db/*.db`), `upload/`, `screenshots/`, and
`tool-results/` are excluded so the archive is reproducible from a clean
`bun install`.

---

## A. System architecture

### A.1 Local-first, not SaaS

The Kariega SafeSpace is a **local-first** system. The core engine, the WORM
ledger, the verifier, and the SafeSpace inference route all run on the host
or on the operator's machine. No phone-home, no API keys required to verify a
chain, no remote service in the critical verification path.

| Layer              | What it is                                                  | Port(s)        |
|--------------------|-------------------------------------------------------------|----------------|
| App surface        | Next.js 16 App Router (the only user-visible route is `/`)  | 3000 (gateway) |
| Kariega engine     | bun mini-service — agents, socket.io, HTTP API              | 3011 ws / 3012 http |
| Kariega ingestion  | bun mini-service — edge ingest                              | (per service)  |
| Comms bridge       | bun mini-service — outbound comms                           | (per service)  |
| Gateway            | Caddy — single external port, `XTransformPort` query routing | 3000           |

All inter-service requests use relative paths with `?XTransformPort=<port>`
so they pass through the Caddy gateway. No service binds a public interface
directly.

### A.2 Process model

```
bun run dev                      # Next.js app (port 3000 via gateway)
bun --hot mini-services/kariega-engine/index.ts        # ws :3011 · api :3012
bun --hot mini-services/kariega-ingestion/index.ts     # ingestion
bun --hot mini-services/comms-bridge/index.ts           # comms
```

Each mini-service is an independent bun project with its own `package.json`
and fixed port. They hot-reload on file change. The Next.js app talks to the
engine server-side via `ENGINE_API` (`src/lib/kariega/server.ts`), which
defaults to `http://localhost:3012` and is overridable by env
`KARIEGA_ENGINE_API` for non-loopback deployments.

### A.3 WORM chain

The canonical hash chain lives at `db/chain.json` with identity at
`db/identity.json`. The standalone verifier `scripts/verify-chain.js` uses
only `node:crypto`, `node:fs`, and `canonicalize` — zero network
dependencies. An auditor can copy `chain.json` + `identity.json` onto an
air-gapped machine and run the verifier offline.

Five failure modes: `GENESIS_MISMATCH` · `SEQ_GAP` · `SOURCE_HASH_MISMATCH` ·
`CHAIN_LINK_BROKEN` · `SIG_INVALID` (plus `ANCHOR_HASH_MISMATCH` for RFC 3161
TSA anchors).

---

## B. Corrected SafeSpace agent inference

The SafeSpace route is the agent's **vision gate**: before any agent reasons
over a field-note page, the page is checked for legibility and then passed to
the VLM. The rev2 package had five bugs in this pipeline; the corrected build
ships:

### B.1 The five fixes

| # | Bug                                    | Fix in this build                                                                 |
|---|----------------------------------------|-----------------------------------------------------------------------------------|
| 1 | `torch.save(model)` rejected by `weights_only=True` | `scripts/fieldnotes_ae.py` now saves `model.state_dict()` and loads into a fresh `TinyAE()` via `load_state_dict`. `weights_only=True` succeeds because the file holds only tensors. |
| 2 | Command injection in `route.ts` via `execSync` string concat | The gate runs via `execFileSync('python3', ['scripts/fieldnotes_ae.py', 'score', path])` — an argv array, no shell. A request image value containing quotes / semicolons / backticks is treated as literal text by `execve`. |
| 3 | AE gate never ran from the pipeline (only for `/`-prefixed paths; bash sent data URLs) | The route now decodes data URLs **and** raw base64 to a temp file and runs the gate on the actual bytes for every input shape. `batch-vlm-ocr.sh` pre-filters illegible pages with the same gate. |
| 4 | `Z_AI_SDK_BASE` replaced the whole endpoint (dropped `/v1/chat/completions`) | `normaliseSdkBase()` strips any trailing `/v1`, `/v1/chat/completions`, and trailing slashes before the SDK reads the env, so the SDK appends the path itself. The route never manually constructs the chat URL. |
| 5 | `PAGE_ILLLEGIBLE` typo (three Ls) | The error code is `PAGE_ILLEGIBLE` (two Ls). |
| 6 | Two confidence formulas (bash vs route) | Exactly one. It lives in `scripts/fieldnotes_ae.py::confidence()` and is emitted as JSON `confidence`. Both the route and the batch script consume that field and never recompute it. |

### B.2 The pipeline (single source of truth)

```
                ┌──────────────────────────────────────────────────────┐
                │  POST /api/evidence/safespace/extract                 │
                │  body: { image: <dataURL | /public path | base64>,    │
                │          prompt?: string }                            │
                └───────────────────────┬──────────────────────────────┘
                                        │
                       resolveImage()   │   every shape → (dataUrl, tempPath)
                                        │
                                        ▼
                  ┌─────────────────────────────────────────┐
                  │  execFileSync('python3',                 │
                  │    ['scripts/fieldnotes_ae.py','score',  │
                  │     tempPath])                           │
                  │  → JSON { mse, confidence, legible,      │
                  │            verdict }                     │
                  └────────────────────┬────────────────────┘
                                       │
        ┌──────────────────────────────┼──────────────────────────────┐
        │                              │                              │
        ▼ verdict                      ▼ verdict                      ▼ verdict
   ILLEGIBLE                    LEGIBILITY_UNKNOWN                 LEGIBLE
   → 422                        (no trained model)                 → proceed
     PAGE_ILLEGIBLE             → skip gate, proceed               ↓
        │                              │                              │
        │                              │         normaliseSdkBase()   │
        │                              │         zai.chat.completions │
        │                              │           .createVision()    │
        │                              ▼                              │
        │                       ┌──────────────┐                     │
        │                       │  VLM (z-ai   │                     │
        │                       │  web-dev-sdk)│                     │
        │                       └──────┬───────┘                     │
        │                              │                             │
        └──────────────────────────────┴─────────────────────────────┘
                                       ▼
                  { ok, raw, structured, model, legibility, confidence }
```

The `confidence` field is the **single** legibility score. Clients and the
batch script read it; nobody recomputes it.

### B.3 Fail-closed posture

| Condition                       | Behaviour                                            |
|---------------------------------|------------------------------------------------------|
| `python3` / torch missing       | `500 GATE_UNAVAILABLE` (never silently passes)       |
| No trained AE model             | `LEGIBILITY_UNKNOWN` → gate skipped, VLM runs        |
| Page fails the gate             | `422 PAGE_ILLEGIBLE` (no VLM call, no spend)         |
| VLM SDK not configured          | `503 VLM_NOT_CONFIGURED` (no fallback provider)      |
| VLM upstream error              | `502 VLM_UPSTREAM_ERROR`                             |
| Engine unreachable              | twin workspace shows `RETRY ENGINE` / `SKIP BOOT`    |

No path fabricates a legibility verdict or a VLM result (No-Primitives Law).

---

## C. Perry — the face of the agent

Perry is the embodied face of the six-agent orchestrator (ATLAS / SENTINEL /
ORACLE / PIPELINE / LINTER / FORGE). The asset is `LeePerrySmith.glb` — the
canonical photoreal head **scan** — with `Map-COL.jpg` (colour) and
`Infinite-Level_02_Tangent_SmoothUV.jpg` (normal map), served from
`/perry/head/`.

### C.1 Why raw three.js

`@react-three/fiber` compiles a large reconciler chunk that, under the 4 GB /
no-swap sandbox, OOM-kills `next-server` when the Perry panel mounts. The
proven memory-safe pattern in this codebase is raw three.js sharing the
already-compiled `three` module (`gqeberha-twin.tsx`, `struandale-hall.tsx`).
`perry-face.tsx` follows that pattern: one renderer, one scene, one animation
loop, cleaned up on unmount. It is loaded via `next/dynamic({ ssr: false })`
so three never runs on the server.

### C.2 Eyes opened, eye contact, expressions, gestures

The scan has closed eyes and no morph targets — "open his eyes" cannot be
met by deforming the scan, and must not be faked (No-Primitives Law). The
honest, photoreal-credible implementation:

- **Eyes opened** — two procedural eyeball rigs (sclera + iris + pupil +
  catchlight) are parented into the eye sockets. The iris is the visible
  "open eye" disc; the scan's lid crease (from the normal map) drapes over
  the top of the iris as a relaxed-open human eye does. Tagged
  `PARAMETRIC_FIXTURE` (authored geometry, not survey).
- **Eye contact** — the irises track a gaze target. Default target = the
  camera (Perry looks at you). Pointer movement over the panel shifts the
  target — Perry's eyes follow the cursor. Subtle saccades fire every ~2 s.
- **Blink** — periodic ~120 ms blink (iris-group Y-squash) every 3.5–6.5 s.
- **Expressions** — the scan has no facial morphs, so expression is carried
  honestly by **eye state**: WIDE (alert), SQUINT (listening), DART (talking),
  SOFT (idle), plus skin attenuation (alert / fever → red, dry → high
  clearcoat). No fake mouth.
- **Gestures** — head nod (amplitude-driven when talking), listening tilt,
  idle breathing sway, alert forward snap. Audio amplitude flows in via
  `ampRef` from the Web Audio `AnalyserNode` in `perry-twin-panel.tsx`.

If the GLB fails to load, **zero** fallback geometry is rendered — the panel
shows `BLOCKED_MISSING_ASSET`.

---

## D. Runtime dependencies

| Dependency                | Required for                          | Notes                                                  |
|---------------------------|---------------------------------------|--------------------------------------------------------|
| Node.js 20+ / bun         | App + mini-services                   | bun is the runtime; Node for `verify-chain.js`         |
| Python 3.10+              | `scripts/fieldnotes_ae.py` (AE gate)  | Fail-closed `GATE_UNAVAILABLE` without it              |
| `torch`, `torchvision`, `pillow` | AE gate train/score            | `pip install torch torchvision pillow` (CPU is fine)   |
| `z-ai-web-dev-sdk`        | In-sandbox VLM                        | Bundled; lazy-imported in the route                    |
| OCI Generative AI creds   | Production VLM (optional)             | `OCI_GENAI_KEY` / `OCI_GENAI_REGION` / `OCI_VLM_MODEL` |
| `KARIEGA_ENGINE_API`      | Engine endpoint                       | Defaults to `http://localhost:3012`                    |
| `KARIEGA_APPEND_TOKEN`    | Chain append HMAC (production)        | Blank in dev                                           |
| `KARIEGA_SIGNING_KEY`     | Ed25519 chain signing (production)    | Blank in dev                                           |

No external database. Prisma + SQLite for the runtime DB; the WORM chain is
a JSON file. No Redis, no MySQL, no hosted services in the critical path.

---

## E. Success gates

A deployment is successful **only when every gate below is green**. Each gate
has a concrete check. Run them in order; stop at the first red.

### G1 · App boot
- **Gate**: Next.js dev server boots on port 3000 and serves `/` with HTTP
  200 and a non-blank render.
- **Check**:
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
  ```
- **Pass**: `200`. The dev log shows `GET / 200`.

### G2 · Engine boot
- **Gate**: The Kariega engine mini-service listens on `:3011` (ws) and
  `:3012` (http) and responds to a health probe.
- **Check**:
  ```bash
  curl -s "http://localhost:3000/api/health?XTransformPort=3012" | head -c 200
  # or directly:
  curl -s http://localhost:3012/health
  ```
- **Pass**: a JSON health object with `ok:true` (or the engine's documented
  health shape). The twin workspace leaves `RETRY ENGINE` / `SKIP BOOT`.

### G3 · WORM chain integrity
- **Gate**: The WORM chain verifies end-to-end offline.
- **Check**:
  ```bash
  bun scripts/verify-chain.js db/chain.json db/identity.json
  ```
- **Pass**: `CHAIN INTACT: N entries verified` with the head `chain_hash`.
  Any of the five failure modes → red, stop.

### G4 · SafeSpace route — fail-closed (no torch)
- **Gate**: With no trained AE model and no torch, the route fails closed
  with `GATE_UNAVAILABLE` (never silently passes).
- **Check**:
  ```bash
  curl -s -w "\n%{http_code}\n" -X POST http://localhost:3000/api/evidence/safespace/extract \
    -H 'Content-Type: application/json' \
    -d '{"image":"/perry/lee-perry.jpg"}'
  ```
- **Pass**: HTTP `500` with `{"ok":false,"error":"GATE_UNAVAILABLE",...}`.
  After `pip install torch torchvision pillow` + training the model, the
  same call returns `LEGIBILITY_*` and proceeds to the VLM.

### G5 · SafeSpace route — illegible page rejected
- **Gate**: A page the AE gate scores `ILLEGIBLE` returns `422
  PAGE_ILLEGIBLE` (note: two Ls) and never calls the VLM.
- **Check**: after training, score a known-blank/garbage image:
  ```bash
  python3 scripts/fieldnotes_ae.py score path/to/blank.png
  ```
  must emit `"verdict":"ILLEGIBLE"`. Then POST it to the route; expect HTTP
  `422` and `error:"PAGE_ILLEGIBLE"`.
- **Pass**: no VLM call is made (no `zai-vlm` in the response), the
  `confidence` field is present, and the error code is spelled
  `PAGE_ILLEGIBLE`.

### G6 · SafeSpace route — clean page → VLM
- **Gate**: A known-clean field-note page runs the gate (`LEGIBLE`), calls
  the VLM, and returns structured JSON with the single `confidence` field.
- **Check**:
  ```bash
  curl -s -X POST http://localhost:3000/api/evidence/safespace/extract \
    -H 'Content-Type: application/json' \
    -d '{"image":"/field-notes/page-01.png"}' | python3 -m json.tool
  ```
- **Pass**: `ok:true`, `structured` is an object, `model:"zai-vlm"`,
  `confidence` is a number that matches
  `python3 scripts/fieldnotes_ae.py score /public/field-notes/page-01.png`.

### G7 · Security — no command injection
- **Gate**: The gate runs via `execFileSync` (argv array), never `execSync`
  on a shell string.
- **Check**:
  ```bash
  grep -n 'execSync' src/app/api/evidence/safespace/extract/route.ts   # expect: no matches
  grep -n 'execFileSync' src/app/api/evidence/safespace/extract/route.ts # expect: the call
  ```
- **Pass**: zero `execSync` matches; one `execFileSync` match.

### G8 · Security — Z_AI_SDK_BASE normalised
- **Gate**: `Z_AI_SDK_BASE` is treated as a base URL; a trailing
  `/v1/chat/completions` is stripped so the SDK can append the path itself.
- **Check**: set `Z_AI_SDK_BASE=https://api.example.com/v1/chat/completions`
  and call the route; the SDK receives `https://api.example.com` (no
  double-append). The normaliser lives in `normaliseSdkBase()`.
- **Pass**: the route does not 400 / 404 on a base-only SDK call; the
  normaliser strips the path.

### G9 · Batch OCR — single confidence formula
- **Gate**: `batch-vlm-ocr.sh` and the route both read the `confidence`
  field from `fieldnotes_ae.py`; neither recomputes it.
- **Check**:
  ```bash
  grep -n 'confidence' scripts/batch-vlm-ocr.sh scripts/fieldnotes_ae.py \
    src/app/api/evidence/safespace/extract/route.ts
  ```
- **Pass**: `fieldnotes_ae.py` defines it once (`def confidence`); the route
  and the script only read `d.get("confidence")` / `$gate_conf`.

### G10 · Perry face — asset loads, eyes open, gaze tracks
- **Gate**: The Perry GLB + maps load; the panel shows `READY · EYES OPEN`
  (not `BLOCKED_MISSING_ASSET`); the irises track pointer movement; blinks
  fire every few seconds.
- **Check**: open `/` in the browser, locate the Perry panel, move the
  cursor over the face — the eyes follow. Watch the state badge: it cycles
  `BOOTING HEAD SCAN` → `READY · EYES OPEN`. The dev log shows no
  `THREE.WebGLRenderer` errors and no `BLOCKED_MISSING_ASSET`.
- **Pass**: eyes visibly track the cursor; blink is visible; no console
  errors; no `BLOCKED_MISSING_ASSET` overlay.

### G11 · Memory — no OOM under browser load
- **Gate**: The app stays alive under a sustained browser session (Perry
  mounted, twin mounted, a few chat turns). No `Out of memory: Killed
  process … next-server` in `dmesg` / dev log.
- **Check**:
  ```bash
  # after a 60 s browser session on /:
  tail -200 /home/z/my-project/dev.log | grep -i 'oom\|out of memory\|killed'
  dmesg 2>/dev/null | grep -i 'out of memory' | tail
  ```
- **Pass**: zero matches. (Raw-three.js Perry + shared `three` module is the
  mitigation; r3f is removed from the Perry path.)

### G12 · Lint clean
- **Gate**: `bun run lint` passes with zero errors.
- **Check**:
  ```bash
  bun run lint
  ```
- **Pass**: no errors. Warnings are acceptable but reviewed.

### G13 · Archive — Final Kariega.zip is runtime-only
- **Gate**: The deliverable archive contains only code that runs at runtime;
  it excludes `node_modules/`, `.next/`, the WORM chain / runtime DB,
  `upload/`, `screenshots/`, `tool-results/`.
- **Check**:
  ```bash
  unzip -l "Final Kariega.zip" | grep -E 'node_modules|\.next/|db/chain|db/identity|upload/|screenshots/' || echo CLEAN
  ```
- **Pass**: prints `CLEAN` (no excluded paths present). The archive unpacks
  to a tree that boots after `bun install`.

### G14 · Offline verification
- **Gate**: The chain verifies on an air-gapped machine with only node +
  the archive.
- **Check**: copy `Final Kariega.zip` + `db/chain.json` + `db/identity.json`
  to a machine with no network; `unzip`; `node scripts/verify-chain.js
  db/chain.json db/identity.json`.
- **Pass**: `CHAIN INTACT`.

---

## F. Deployment runbook (summary)

1. **Provision host** — Node 20+ / bun, Python 3.10+, `pip install torch
   torchvision pillow` (CPU build is sufficient for the gate).
2. **Unpack** `Final Kariega.zip` → `bun install` → `bun run db:push`.
3. **Configure env** — copy `.env.production.example` to `.env` and fill
   `KARIEGA_APPEND_TOKEN`, `KARIEGA_SIGNING_KEY`, and (optional)
   `OCI_GENAI_*` / `Z_AI_SDK_BASE`. Leave VLM creds blank for fail-closed
   until ready.
4. **Start services** — `bun run dev` (app), and each mini-service
   `bun --hot index.ts` detached.
5. **Train the AE gate** — collect clean field-note scans into
   `public/field-notes/clean/` and run
   `python3 scripts/fieldnotes_ae.py train public/field-notes/clean --epochs 40`.
   This writes `scripts/fieldnotes_ae.pt`. Without it the gate returns
   `LEGIBILITY_UNKNOWN` and every page skips to the VLM (works, but spends
   VLM budget on illegible pages).
6. **Run the success gates G1–G14** in order. Stop at the first red; do not
   declare success until all are green.

A deployment is **successful** when G1–G14 are all green and the
`Final Kariega.zip` archive is the one that was unpacked to produce the
running system.

---

## G. Phase gates — the evidence-first rebuild

The critique was correct: the interface was finished while the foundations
were simulated. The rebuild goes bottom-up: provenance → evidence schema →
backend → one real slice → agents as untrusted producers → thin client →
adversarial readiness. Phase 1 is now implemented; the phases below record
the roadmap and its exit criteria so nothing is claimed before it is built.

### Phase status

| Phase | Scope | Status |
|---|---|---|
| 0 | Provenance labels (SIMULATED / MEASURED / ATTESTED / REPRODUCED) | Implemented — the four states are the `provenance.source_type` enum; the finding API returns `provenanceLabel`; simulated is structurally locked to `candidate` |
| 1 | The evidence schema, before any UI | **Implemented** — `schemas/finding.schema.json` + `src/lib/estate/finding-schema.ts` + the gate at `/api/evidence/finding` |
| 2 | Minimal backend, server-side chain | Partial — the estate's WORM chains exist (chain.jsonl, 28k+ entries; EdgeEvent hash chain); the finding gate seals only eligible findings; external Merkle-root anchoring (Phase 2 proper) is NOT yet built |
| 3 | One real vertical slice | Not started — decision required: ESG utility route vs private-security route |
| 4 | Agents as untrusted producers | Not started — agent output must enter as `candidate` with `observer.type: "agent"` and can only transition via a separate retester's `cross_check` (the schema already enforces this) |
| 5 | Dashboard as thin client | Not started |
| 6 | Adversarial readiness | Partial — `verify-chain.js` (offline) and `/api/edge/verify` exist; red-team pass + external reviewer outstanding |

### Phase 1 artifacts

| Artifact | Role |
|---|---|
| `schemas/finding.schema.json` | JSON Schema (draft 2020-12, `urn:vvu:schema:finding:0.1.0`) with the two conditional rules baked in |
| `src/lib/estate/finding-schema.ts` | Runtime gate: `validateFinding()` (structural mirror incl. conditionals), `chainEligible()` (the garbage-in guard), `provenanceLabel()` |
| `src/app/api/evidence/finding/route.ts` | POST gate (422 reject / store candidate / seal eligible) + GET list |
| `scripts/verify-finding-schema.ts` | The exit-criterion oracle — 18 assertions, runnable standalone with bun |
| prisma `Finding` model | Candidate store; `chainSeq`/`chainHash` recorded only on commit; POPIA: personal data behind opaque refs, only commitments reach the chain |

### The chain-eligibility rule (enforced in code)

```
ELIGIBLE FOR CHAIN ⟺ status == "reproduced"
                     AND provenance.environment == "production"
                     AND provenance.source_type ∈ {measured, attested, reproduced}
                     AND provenance.attestation.verification_result == "valid"
                     AND provenance.cross_check.result == "reproduced"
```

The chain payload carries ONLY commitments (finding id, claim, artifact
hash, asset, provenance labels) — never raw artifacts, never personal data.

### New success gates

- **G15 · Invalid findings cannot be created**
  `bun scripts/verify-finding-schema.ts` → 18 passed, 0 failed, exit 0.
- **G16 · The API gate rejects at the boundary**
  `curl -X POST /api/evidence/finding` with a finding missing `artifact` →
  `422 {"error":"FINDING_REJECTED","code":"MISSING_FIELD"}`.
- **G17 · Candidates never reach the chain**
  POST a valid candidate → `200`, `chainCommitted: false`; the Finding row
  exists, no `finding.commit` EdgeEvent is created.
- **G18 · Only full-proof findings commit, and the chain verifies**
  POST a reproduced + production + attested + cross-checked finding → `201`
  with `chainSeq`; then `POST /api/edge/verify` → `verdict: "VERIFIED_UNBROKEN"`
  with terminal hash matching the seal response.

### Decisions still open (from the critique)

1. Which vertical first for Phase 3 (industrial ESG vs private security).
2. Who the independent verifier/audit partner is (their requirements shape the schema).
3. Where the anchors live (public chain, TSA, or both) — Phase 2 proper.
