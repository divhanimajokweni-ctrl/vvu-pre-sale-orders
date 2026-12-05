# VVU-LEGEND.md — The Legend of This Workspace

*Written and spoken by Ndumiso Ngcobo, Gqeberha, Eastern Cape.
For Venture Vision Ubuntu — Vaguely Vanity (Pty) Ltd. All rights reserved.*

---

Sawubona, cousin. Come inside. Before you touch a single line of code in this
house, let me walk you through every room, every cabinet, every locked box —
so that when you work here, you work like a person who knows where the
candles are kept when Eskom takes the lights. This is the legend of the
workspace. Not documentation written by a committee. A story told by the man
who keeps the keys.

One law before we start walking, because everything in this house obeys it:

> **No fake data. Ever.** If a sensor is silent, we write down that it is
> silent — we never invent a number to make the dashboard look pretty.
> Absence is a receipt. This is the No-Primitives Law, and it is the first
> law of this whole venture. Ubuntu says a person is a person through other
> persons; a machine is honest through other machines refusing to lie.

---

## The Shape of the House — Mind Map

Before the room-by-room tour, hold this picture in your head:

```mermaid
mindmap
  root((VVU WORKSPACE<br/>the House of Signed Truth))
    The Console
      Next.js 16 on :3000
      Estate workspaces
      Kariega views
      Perry the agent
    The Engines
      kariega-engine :3011 :3012
      kariega-ingestion :3013 :3014 :1883
      comms-bridge :3021
      life-twin :8000
      water-meter :8010
    The Evidence Spine
      chain.jsonl epoch 1 hybrid
      epoch0 frozen evidence
      identity rotated
      dedup ledger
    The Boards
      vvu-box-v1 Arduino
      vvu-box-bench PlatformIO
      board1 CSI BLE
      board2 voucher host
    The Brains
      Kariega VAE V2
      Narrative LoRA
      gate0 gate1 exams
    The Shopfront
      pre-orders site
      whitepaper
      rate card
      evidence pack
    The Security Sentinel Wing
      Kariega/sentinel CV pipeline
      kariega-engine 3012
      kariega-ingestion 3013
      Agent DVR adapter 3021
    The Rules
      No-Primitives Law
      fail-closed
      keys never in source
      publication firewall
```

And this is how a reading travels from a pipe in Struandale to a receipt that
would survive cross-examination:

```mermaid
flowchart LR
    S[Sensor on a pipe<br/>or a machine] --> B1[Board A signs<br/>mbedTLS HMAC-SHA256]
    B1 -- GPIO 20 / 21 UART --> B2[Board B verifies<br/>constant-time check]
    B2 -- HMAC token --> ING[kariega-ingestion :3013]
    ING -- POST business append --> ENG[kariega-engine :3012<br/>the only chain writer]
    ENG -- appendDedup fingerprint --> CH[(db/chain.jsonl<br/>WORM ledger epoch 1)]
    CH --> V[verify-chain.js<br/>no phone call no trust<br/>just math]
    CH --> UI[Console on :3000<br/>LEDGER view]
    V --> AUD[Auditor with no API key<br/>and no internet]
```

Now the tour. Wet your feet properly; we start at the front door.

---

## 1. The Front Door — Root Files

The root of the house is the stoep. Here stand the papers a stranger may
read, the papers only the family may read, and the receipts of what we have
shipped.

| File | What it is, in plain talk |
|---|---|
| `README.md` | The paper of the house — written like an arXiv paper, carrying this legend inside it. Start there if you are new. |
| `WHITEPAPER.md` | The VVU Whitepaper V2 — the problem, the product, the prices of record (§6), the go-to-market. The economic constitution. |
| `VVU_APPENDIX_BCD_REASONING_ENGINE.md` | **Appendix B+C+D — the reasoning engine.** The mathematical spine of the house: the Gaussian shell proof behind the frozen 6.1449 VAE threshold, the vector operators (gradient / divergence / curl / Laplacian) that form the physics layer between the pipe and the model, the model map and what each model must beat, the 7 equations that run VVU (Euler → Calculus → Logs → Information Theory → Navier-Stokes → Fourier → Normal), and the water (C.1–C.10) and private-security (D.1–D.10) reasoning engines — every alert must carry *how much, how fast, how long till disaster, how much money*. Field Calculus + VAE + WORM = Signed Truth. |
| `VVU_PRODUCTS.md` | The two product cards and the sell-router: **VVU Telemetry** (water / farm / factory / software — passive, read-only proof) vs **VVU Net** (WiFi / house / shop / school — FibreTime micro-vouchers, R5/day). |
| `VVU_RATE_CARD.md` + `VVU_BOARD_TYPES_PRICING.csv` | The rate card and the board-type pricing matrix — the numbers a salesman may speak aloud. |
| `VVU_MAP.md` | The map of all twins, the war room, and the SIM mesh (ATLAS, SENTINEL, ORACLE, PIPELINE, and the rest of the family). |
| `VVU_IP_PROTECTION.md` | **Local-only.** The IP protection dossier. It sits behind the publication firewall until the CIPC provisional is lodged — read it, but it never leaves this house. |
| `MANIFEST.md` + `RUN_ORDER.md` | What is in the package, and in which order to run it, for the Life-Twin pipeline package. |
| `CAPITAL_RAISING_STRATEGY.md` | **The January close-out strategy (Rev 2).** A self-contained master prompt covering the financial constitution (0% Debt / 100% Founder Ownership) and all four funding fronts — Private Security operators in Gqeberha (Front 1, operational capital), the Struandale pre-paid offtake engine (4× Factory Annual = R19,960 or 14× Shadow Pilots = R20,986, funding the 30-box corridor), non-equity profit-share benefactors plus in-kind sponsorship and the Compute Stokvel ROSCA, and MoA-gated municipal endorsement with non-repayable grants (WRC R2,850,000). Zero equity, zero debt; prices of record only. |
| `VVU_OFFTAKE_TERMS_SHEET.md` | **The client-facing pre-order offtake terms sheet** (VVU-OFFTAKE-STR-2026-V1): Option A — 90-Day Shadow Pilot R1,499 once-off (100% credited on conversion), Option B — Factory Annual Subscription R4,990/yr (pay 10 get 12). Passive read-only boundaries, POPIA/MNDA compliance, WORM proof, zero-debt financial characterization, and the Capitec banking verification block. |
| `build_release_zip.sh` | The release builder: packages the sentinel bench deployment while stripping `__pycache__/`, `*.pyc`, `scratch/` and synthetic snapshots, and refuses to ship a non-empty bench ledger. |
| `docs/AGENT_DVR_SETUP.md` | The Agent DVR wiring guide — webhook URL, X-VVU-Token header, `{NAME}`/`{UNIX}` body macros, verification curls, weapon-weights install. |
| `docs/SENTINEL_BENCH_README.md` | The bench deployment README that ships inside the sentinel release ZIP as `README.md`. |
| `DEPLOYMENT_DESIGN.md` | The deployment design — how the Caddy gateway, the console, and the engines face the outside world through one door. |
| `Final Kariega.zip`, `Final_Kariega_with_Pipe01_VAE_V2.zip`, `kariega-estate-code.zip`, `vvu_preorders_site.zip` | Frozen release artifacts. When we said "this is the version we tested," these are the versions we meant. They do not change. |
| `Caddyfile` | The single front gate: one exposed port, everything behind it routed by `XTransformPort`. |
| `package.json`, `bun.lock`, `tsconfig.json`, `tailwind.config.ts`, `next.config.ts`, `eslint.config.mjs`, `postcss.config.mjs`, `components.json`, `next-env.d.ts` | The workshop settings for the Next.js 16 + TypeScript + Tailwind 4 + shadcn/ui toolchain. |
| `.gitignore` | The firewall list, in writing: the private key, the vaults, the IP dossier, the unpatented firmware. What is written there never rides in a commit. |
| `.github/workflows/mlops.yml` | The CI heart-beat: ingest, train, serve, verify — run on every push. |

The four Markdown papers at the top (`WHITEPAPER`, `PRODUCTS`, `RATE CARD`,
`MAP`) are the commercial voice of the house. Everything below the stoep is
the machinery that makes those papers true.

---

## 2. `src/` — The Command Console

This is the sitting room where the municipality will sit. Next.js 16, App
Router, TypeScript throughout, Tailwind 4, shadcn/ui components in
`src/components/ui/` — we do not build buttons from scratch when good buttons
exist. The only route a visitor may see is `/` — `src/app/page.tsx` — and
from that single page, the whole estate unfolds.

### `src/app/api/` — the server doors

Every door is a REST route, `force-dynamic`, server-side only. The important
ones, cousin:

| Route family | What walks through it |
|---|---|
| `/api/chain/*` | `verify` (the auditor's one-click proof), `tamper-test` (in-memory attack demonstrations), `export` (chain + identity + epoch bundle for offline verification). |
| `/api/edge/*` | The field-kit doors: `ingest`, `batch`, `events`, `stats`, `verify` — where edge nodes and the pre-sale field kit talk to the house. |
| `/api/v1/business/*` | The commercial spine: `nodes`, `identity`, `integrations`, `payments webhooks`, `perry`, `spatial-twin`, `twin`, `moi`, `capability-statement`, `pilot-email`, `time-warp`, `export`. Every receipt a customer or partner touches. |
| `/api/v1/boot`, `/api/v1/system/unlock`, `/api/v1/vlm` | Boot handshake, unlock, and the vision-language door. |
| `/api/evidence/*` | `audit` (+ `certificate`), `finding`, `extract`, `notes`, `review`, `safespace`, `workflow` — the evidence workbench. |
| `/api/estate`, `/api/hydro/*`, `/api/pipeline/*`, `/api/models`, `/api/assets`, `/api/contracts`, `/api/deployments`, `/api/outreach`, `/api/simulate`, `/api/internal/sync` | Estate state, the hydro twin, the YOLO pipeline machine, model registry, contracts, deployments, outreach, honest simulation, and the engine's private heartbeat into the registry. |

### `src/lib/` — the thinking parts

- **`kariega/`** — the spine of the spine: `chain.ts` (the WORM ledger —
  RFC 8785 canonicalisation, SHA-256 domain-separated hashes, Ed25519 +
  post-quantum P-384 dual signatures, the fork guard, the dedup ledger, the
  epoch system), `verify.ts` (the pure verifier and its five failure modes),
  `vocabulary.ts` (canonical receipt strings — nobody invents a word here),
  `server.ts` (engine proxying), `socket.ts`, `registry-seed.ts`, `types.ts`.
- **`estate/`** — the estate brain: audit and evidence chains, contracts,
  the EIS library, findings, golden vectors, the Gqeberha and Kariega
  estate definitions, the registry.
- **`business/`** — payments, integrations, the business state.
- **`hydro/`** — the hydro Bayesian twin engine (the Struandale pipeline
  model — the one Prof. Poggi asks about).
- **`outreach/`** — the outreach engine and its seeds (the Odendaal/Mtimka
  correspondence lives in its outputs, not its code).
- **`twin/` + `vlm/`** — twin data and the OCI vision-language client.
- **`db.ts`** — the Prisma client; the registry of 28+ models, from
  `ModelVersion` to `Finding`, that survives page reloads.

### `src/components/` — the visible estate

- **`kariega/`** — the views: `chain-view` (the LEDGER tab — verify button,
  tamper buttons, epoch stat), `presale-view`, `rate-card-view`,
  `outreach-view`, `hydro-view`, `pipeline-view`, `agents-view`,
  `models-view`, `events-view`, `estate-view`, `ip-protection-view` (local
  build only — the firewall keeps it out of the public repo),
  `perry-agent-chat` and `perry-face` (the agent's face — her gaze is
  honest: she looks away when the system is offline), `spatial-twin-3d`,
  `planetary-twin-view`, `vvu-box-3d` (the box itself, in 3D).
- **`estate/workspaces/`** — eleven workspaces of the estate console:
  `mission`, `ops`, `kariega`, `evidence`, `docs`, `commercial`, `contract`,
  `safegrid`, `twin`, `fieldkit`, `metro`.
- **`estate/kariega/`** — the teaching labs: `jcs-lab` (RFC 8785
  canonicalisation), `mmr-lab` (Merkle roots), `n-ind-lab` (Modal
  Participation Ratio, N_ind ≥ 2.0) — the places where a professor can play
  until he believes.
- **`command-center/`** — boot terminal, command palette, console shell,
  operational grid, onboarding funnel, integration hub, the fail-closed
  overlay (when the engine is unreachable, the console says OFFLINE — it
  does not pretend).
- **`estate/command/`** — the polling hook that keeps the console alive
  (`use-chain-data`): stats, events, reviews, workflow, each failing soft to
  an OFFLINE state rather than crashing a visitor's screen.

### `src/store/` + `src/hooks/`

Zustand state (`kariega.ts`, `command-center.ts`) and the small hooks
(`use-mobile`, `use-toast`). The console remembers; the user is notified.

---

## 3. `mini-services/` — The Five Engines Behind the Wall

The console is a face; these are the muscles. Each is its own Bun or Python
project, its own port, started with `bun run dev` behind the Caddy gate.

| Service | Ports | What it does, in plain talk |
|---|---|---|
| `kariega-engine` | :3011 socket.io · :3012 HTTP | **The only writer of the WORM chain.** Owns the simulated estate (SIM-tagged, always), the fail-closed telemetry loop (15 s SENSOR_ABSENT, 60 s FAIL_CLOSED), the six-phase YOLO pipeline, the SENTINEL CV event stream, the agent mesh. Every outward message carries a WORM hash. |
| `kariega-ingestion` | :3013 socket.io · :3014 health · :1883 MQTT | The honest boundary: an in-process MQTT broker (aedes), telemetry archived to append-only JSONL, alarms bridged to the engine with an HMAC token. It never writes the chain itself — single-writer invariant. |
| `comms-bridge` | :3021 | The WhatsApp-to-Slack/Linea fan-out bridge, in sandbox-adapter form (unpaired, fail-closed) with a reference bridge kept beside it. Its production form is the top-level `comms-bridge/` FastAPI deployment bundle below. |
| `life-twin` | :8000 | The Gqeberha-Struandale 3D pipeline digital twin: PyTorch LeakNet, ingest → train → serve (FastAPI), feeding the Three.js twin in `public/life-twin.html`. When the backend is live, the 3D page shows what the model learned — no fake data, ever. |
| `water-meter` | :8010 | Phase 3 water-meter vertical: canonical RFC 8785 JSON, ECDSA-P256 device signatures matching the ATECC608A, Ed25519 server head signing, acceptance report in `ACCEPTANCE.md`. |

```mermaid
flowchart TB
    GW[Caddy Gateway<br/>one exposed port] --> UI[Next.js console :3000]
    GW -. XTransformPort .-> E[kariega-engine :3011 :3012]
    GW -.-> I[kariega-ingestion :3013 :3014 MQTT :1883]
    GW -.-> CB[comms-bridge :3021]
    GW -.-> LT[life-twin :8000]
    GW -.-> WM[water-meter :8010]
    E --> DB[(db/)]
    I -- business append, HMAC --> E
```

---

## 4. `db/` — The Vault and the Ledger

Cousin, this room I will speak about slowly, because this is where the
family was hurt, and where the family healed.

The WORM ledger — Write Once, Read Many — is the spine of the entire
venture. Every receipt, every reading, every claim depends on it being
spec-correct: RFC 8785 canonicalisation, domain-separated SHA-256,
Ed25519 signatures, and since the re-anchor, a post-quantum transition
co-signature. No phone call, no API key, no trust — just math.

What lives in the vault today:

| File | What it is |
|---|---|
| `chain.jsonl` | **The live ledger, epoch 1, `vvu-worm-2.0-hybrid`.** Every entry dual-signed: Ed25519 + ECDSA-P384-SHA384 (the transition co-signer until ML-DSA-65 arrives via liboqs). Policy: HYBRID_AND_BOTH_REQUIRED. |
| `epoch.json` | The epoch declaration: active epoch 1, genesis `SHA256(VVU-CHAIN-v1 · 'GENESIS-EPOCH-1')`, and the `previous_epoch` graveyard block — the frozen-evidence pointer every auditor reads first. |
| `epoch0-chain.jsonl` | The frozen epoch-0 evidence. 64,698 lines, byte-exact, never deleted, never repaired. Its valid prefix runs seq 0–32604; corruption begins where a restarted writer re-appended seq 32603. We keep the wound as proof of what happened. |
| `epoch0-identity.json` | The revoked epoch-0 identity — fingerprint only, `SHA256:b6228fb7…:REVOKED`. The old key had also been exposed in a public release clone (since cleaned); rotation was therefore not optional. |
| `identity.json` / `identity-key.json` | The active rotated hybrid identity (public) and its signing keys (local file only — untracked, behind the `.gitignore` firewall; a key that rides in a commit is a key that belongs to the world). |
| `tail.json`, `checkpoints.json`, `verify-status.json` | The fast-read index (last seq + head, fsync'd), Merkle checkpoints every 1,000 entries, and the cached full-verify result. |
| `dedup.json` | The ingest dedup ledger — fingerprints of external payloads, 15-minute window, the structural cure for the duplicate-writer disease (see below). |
| `custom.db` | The Prisma registry (SQLite) — the convenience layer. The chain is the truth; the registry is memory. |
| `chain.json.retired` | The very first ledger, retired, not deleted — WORM doctrine even for our own old mistakes. |

The story every engineer here must be able to tell: on a restart, a second
live writer held a stale tip in memory and re-appended seq numbers already
on disk — 303 duplicate seqs, 32,092 broken links. Under WORM doctrine you
do not repair such a wound; you freeze it and re-anchor. So we froze epoch
0 as evidence, revoked the old key, rotated a fresh Ed25519 key plus a
P-384 co-signer, and minted epoch 1 whose first entry is a REANCHOR receipt
carrying the graveyard on-chain. Then we closed the disease's door:
`appendDedup` fingerprints every external payload, and the fail-closed fork
guard reconciles the in-memory tip against the durable file tail before
every single append. The auditor runs
`node scripts/verify-chain.js db/chain.jsonl db/identity.json db/epoch.json`
on an air-gapped laptop and sees the green line. That is the whole gospel.

---

## 5. `firmware/` — The Boards

The hands of the house. Two ESP32-C3 SuperMini V2 boards in removable R12
female SIP sockets on a PR700 protoboard cut to 100×48 mm inside a 118×62×44 mm
enclosure — Node A (Cols 6–13, USB-C left) the gate sensor / field telemetry
node, Node B (Cols 26–33, rotated 180°, USB-C right) the Wi-Fi/WhatsApp bridge,
crossed UART on GPIO 20/21, independent per-board USB-C power (Row 1 stays NC),
Row 14 the shared GND bus. This is the **Rev B.1 engineering-signed baseline**
(procurement GREEN · engineering AMBER · assembly release HOLD; Rev B.2 retired;
QC-0A Doc `VVU-RB1-QC0A-01` is the drawing of record — the old 100×100×40 mm
stacked SOP-v3 enclosure is superseded for physical assembly).

| Path | What it is |
|---|---|
| `vvu-box-revb1/` | The Rev B.1 signed-off baseline package: `README_REVB1.md` (sign-off dashboard, frozen PR700 geometry, five-stage QC programme, Anne Gate Phase 1 wiring schedule, event vocabulary, standing holds), `anne-gate-phase1/` — the **Anne Gate Alert Phase 1 (no camera)** sketches: `anne_gate_node_a.ino` (debounced reed switch on GPIO 4 + NVR relay on GPIO 3, 15 s gate↔camera correlation, 45 s still-open reminder) and `anne_gate_node_b_n8n.ino` (UART listener + Wi-Fi bridge + port-80 `/camera-event` push endpoint + n8n JSON forwarder), the `vvu_anne_gate_cctv_n8n_workflow.json` snapshot-grabber workflow, and the flow diagram; plus `qc-stage1/` — the QC-0A measurement & freeze sheet, batch QC tracker (VVU-KGA-B01, units RB-0001–0015), the corrected audit package, and the QC-4/QC-5 bidirectional UART endurance echo sketches. |
| `vvu-box-v1/` | The SOP-v3 Arduino sketch package (security firmware of record): `board_a_signer` (mbedTLS HMAC-SHA256 signing engine), `board_b_bridge` (constant-time verifier + anti-replay), `board_a_demo` (the one-command tamper demonstration: `echo "TAMPER" > /dev/ttyACM0` or press the BOOT button, and watch Board B reject with `HMAC_TAMPER_DETECTED`), and `tools/provision_pair.py` — one 32-byte CSPRNG secret flashed to both boards' NVS in one step, logged to a 0600 git-ignored vault. Namespace `vvu_sec`; no secret ever compiled into source. |
| `vvu-box-bench/` | The PlatformIO bench harness (local-only behind the firewall): the QC-4 UART selftests (VVU_PING/VVU_PONG, 1 Hz sync = PASS), board1/board2 bench mains, the provisioner tool, and the vault directory. |
| `board1_csi_ble_dualstack.cpp` | Board 1's Wi-Fi CSI + BLE dual-stack — **local-only** until the CIPC provisional lodgement. Pre-filing disclosure destroys novelty; the firewall protects the invention, not our comfort. |
| `board2_voucher_host.cpp` | Board 2's public voucher host: 16-digit FibreTime micro-voucher codes, hardware HMAC, anti-replay, USB CDC-ACM receipts. |
| `provision_nvs.cpp` | The NVS provisioner sketch (fail-closed halt without a key). |
| `board2_daemon.js` | The host-side daemon for Board 2. |
| `c3-supermini/` | The MicroPython experiments (sensors, MQTT, config) from the early bench days. |
| `vvu_headless_pilot_node_schematic.png` | The pilot node schematic — a picture of the truth, for the technician's bench wall. |

---

## 6. `Kariega/` — The VAE V2 Brain

The Kariega Validated Asset Engine: our own small PyTorch brain that learned
the difference between a healthy pipe and a lying one. Ingest, clean, train,
validate, serve — `api/` (FastAPI), `mlops/` (the trained VAE,
`normalizer.pt`, `scalers.json`, `threshold.txt` = 6.1449, `train_vae.py`,
`serve_vae.py`), `tests/` (13/13 system tests green), `validate/`, and
`sentinel/` (the Security Sentinel wing — §11 below). Held-out
false positives: 0 in 30. When a man from the metro asks "how do you know?",
the answer is not a slogan — it is this folder.

---

## 7. `narrative/` — The Storyteller With a Conscience

A Qwen2.5-0.5B-Instruct LoRA (r = 8) that writes narrative summaries of
estate events. Its conscience is `validate_narrative.py` — a hardened
bidirectional validator that refuses to let the storyteller drift from the
facts — plus `test_validator_mutations.py`, the mutation regression suite.
Generators that lie are a dime a dozen; a generator that cannot lie, that is
engineering. The drift check rules apply: it may change how evidence is
told, never what the evidence is.

---

## 8. `gate0/` and `gate1/` — The Exam Rooms

`gate0/` — the A1 evidence checker: SIM rehearsal nodes, the 5-minute
simulation log, the checklist, and SHA-256 manifest of the frozen artifact.
`gate1/` — the three-model blind evaluation toolkit (prompts, dry-run
machinery, run script). We do not say a model is better; we run the exam and
read the marks out loud.

---

## 9. `vvu-whitepaper-src/` — The Evidence Pack

Epoch 1 evidence, reproducible: `01_freeze_genesis.py` → `02_collect_prooflog.py`
→ `03_fold_projection.py` → `04_lock_pack.py`, the frozen chart plates
(threshold ladders, severity sweeps, chain latency, verdict composition),
`Epoch_1_Evidence.xlsx`, `Epoch_1_Projection.pdf`, the ProofLog, and the
Provenance Register. Every number in the whitepaper can be regrown from
these seeds.

---

## 10. `vvu-preorders-site/` — The Shopfront

The static pre-orders site: `index.html` (with the one-pager route — prices,
Kariega numbers, WhatsApp QR), `PRIVACY.md`, `404.html`, the schematic
image, and its own `docs/`. Customers text us; their phone number is the
controls. POPIA-clean: no analytics, no tracking pixels, no phone-home.

---

## 11. The Security Sentinel Wing — `Kariega/sentinel/` + `kariega-engine/` + `kariega-ingestion/` + `scratch/`

The January wing of the house: the perimeter-security product that turns
the signed-truth spine into sellable evidence for private security
operators. `Kariega/sentinel/` holds the dual-stream CV pipeline —
`detector.py` (Stage-1 D1 sub-stream tracking with homography ground
velocity, Stage-2 full-res person-crop inspection, loiter / sprint /
wall-climb / dropped-bag threat states, a fail-closed stream watchdog, and
honest `WEAPON_MODEL_ABSENT` telemetry when the ONNX weights are not
installed — it will never fabricate a firearm), `correlator.py` (gate
reed-switch + vision fusion into `ALERT:CRITICAL_BREACH_CORRELATED`),
`calibrate_zone.py` + `config/zones.json`, and `tests/test_sentinel_e2e.py`
(7 tests, real-bytes snapshot hashes, `"sim": true` tags, house endpoints
defaulted to an unreachable sink so a bare test run can never write a live
ledger). `kariega-engine/` is the sole WORM writer for the bench chain —
loopback-locked, X-VVU-Token-guarded, ledger-isolated
(`kariega-engine/db/chain.jsonl`, never the production Epoch-2 spine), with
a genesis guard that answers any foreign ledger with 409 `GENESIS_MISMATCH`.
`kariega-ingestion/` is the honest forwarder. `comms-bridge/main.py` (the
LOCAL BENCH edition — the cloud Fly.io edition lives in `comms-bridge/app/`;
never mix the two) carries the `/agent-dvr` adapter: it translates iSpy Agent
DVR `{NAME}`/`{UNIX}` webhooks into canonical EdgeEvents, hashes the real
JPEG bytes from disk, and rejects the empty-file SHA-256 fail-closed.
`scratch/run_proof_tests.py` is the isolation proof: it spawns its own test
services on private ports with a tmp ledger, runs the 3-pass proof suite,
and hash-verifies the production spine is byte-identical before and after.
Status: 3/3 green, `CHAIN INTACT`.

---

## 12. The Storerooms — Everything Else

| Folder | What it keeps |
|---|---|
| `docs/` | The programme charter, the M0 baseline report, the Phase 3 water-meter spec, the prospectus draft, the Kariega operator's guide, `AGENT_DVR_SETUP.md` (Agent DVR wiring) and `SENTINEL_BENCH_README.md` (ships inside the sentinel release ZIP). |
| `comms-bridge/` | The **deployment bundle** (not a sandbox mini-service): the FastAPI knowledge & edge bridge on :3021 — `POST /event` ingests Node B's compact JSON gate packets and answers with a <200-byte action directive (deterministic rule first, 1 ms, zero hallucination risk), `GET /ask` runs SQLite FTS5 retrieval over the VVU doc corpus (fail-closed: never crashes, never invents prices/PINs, never returns empty) with an optional local 1.5B SLM hook, `GET /map` serves the MapLibre GL offline-first HUD (no Google key), `GET /health` for Fly.io. Dockerfile + `fly.toml` (JNB, auto-stop machines) for the local-laptop / Fly.io split — bulky ZIM/OSM packs stay on-prem (Geofabrik SA extract ~280 MB, not the 89 GB planet dump); only this stateless router goes to the cloud. |
| `agent-ctx/` | Agent working-notes: operational grid spec, Perry's routes, twin scene designs, neural observatory, ingestion and outreach verticals, the comms-bridge perimeter, the production transition plan. |
| `marketing/` | The R399 approved poster — and the R350 draft kept beside it deliberately, labelled as a price conflict, so nobody ever prints the wrong price again. That is how a family remembers a scar. |
| `schemas/` | `finding.schema.json` — the JSON Schema the findings must obey, with `scripts/verify-finding-schema.ts` to enforce it. |
| `scripts/` | The operators' bench: `verify-chain.js` (the standalone auditor's verifier — epoch-aware, hybrid-aware), `reanchor-epoch1.ts` (the one-time re-anchor executor), `smoke-chain.ts`, `verify-finding-schema.ts`, `render_rate_card_pdf.py`, `render_whitepaper_pdf.py`, `fieldnotes_ae.py`, the OCR batch scripts, `dev-supervisor.sh`. |
| `tests/` | Runtime build tests for the database and Python containers. |
| `prisma/` | `schema.prisma` — the 28+ registry models (ModelVersion, Deployment, PipelineRun, CVEvent, VerifyRecord, EdgeNode, Integration, PaymentEvent, HydroEvent, OutreachContact, EdgeEvent, GapReview, AuditReceipt, WorkflowItem, ContractVerdictLog, EstateSetting, Finding, …). |
| `public/` | The static faces: `life-twin.html` and its bridge, `surface-twin.html`, the GLB city models, Perry's face plates, field-notes, QR codes, the Life-Twin prospectus, the board schematic. |
| `screenshots/` | The picture album — boot terminal, command widgets, mobile views, Perry's gazes, the pre-sale one-pager captures, the rate-card board-types shots. |
| `skills/` | The SEARM/VVU skill library — from the WORM chain and fail-closed monitoring laws to the Unity HDRP and cartographic twin skills. Knowledge, in folders, with READMEs. |
| `examples/` | The websocket example — the pattern every live connection in this house follows. |
| `download/`, `tool-results/`, `upload/`, `.zscripts/` | The work benches: downloads, raw tool output, the burned upload room (cleaned after the leak — its lesson lives in the firewall list), and supervisor scripts. |
| `vvu-preorders-site.zip`, zips at root | Frozen shopfront and estate code artifacts. |

---

## 13. The Rules of the House (Again, Because They Bear Repeating)

```mermaid
flowchart TD
    R1[No-Primitives Law<br/>never invent a physical value] --> HOUSE[The House of Signed Truth]
    R2[Fail-closed<br/>silence is a receipt<br/>never fill a gap with a guess] --> HOUSE
    R3[Keys never ride in commits<br/>NVS + 0600 vaults only] --> HOUSE
    R4[Single writer to the chain<br/>engine only, fork-guarded] --> HOUSE
    R5[Publication firewall<br/>IP dossier + unpatented firmware stay local<br/>until CIPC lodgement] --> HOUSE
    R6[No public push until<br/>Poggi, Mtimka and Odendaal sign] --> HOUSE
```

Walk these rooms often enough and you will stop needing the map, cousin. But
keep the map anyway — a house this full of truth deserves a legend.

**January close-out (the last word of the season):** this caps our
operation for January. The target for the new year is **Private Security in
Gqeberha — operational capital** — pilots and leases on the Surveillance &
farms tier funding the business, with Struandale industry, non-equity
benefactors, and the municipal aspiration lined up behind it. The house
sells proof; the proof is green; go and turn it into payroll.

**The financial constitution (locked forever):** **0% debt taken · 0% equity
surrendered · 100% founder control.** A business built on loans belongs to
the lenders — this house borrows from no one. The 30-box Bird Street →
Struandale corridor is paid for entirely by pre-paid offtake (4× Factory
Annual = R19,960, or 14× Shadow Pilots = R20,986 — terms of record:
`VVU_OFFTAKE_TERMS_SHEET.md`) or non-repayable grants. No interest owed, no
lender owed, and Venture Vision Ubuntu stays 100% founder-owned forever.

*— Ndumiso Ngcobo, Gqeberha*
