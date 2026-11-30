# VVU_MAP.md — All Twins + War Room + SIM
Last updated: 2026-11-30
Status: CLASS A · ACTIVE · SIM 6/6 online

## 0. VVU PRODUCTS — Two Products, One System
Full product cards + sell-router + fixed prices: **`VVU_PRODUCTS.md`** (prices of record: **`WHITEPAPER.md`** §6).
- **VVU Telemetry** — water / farm / factory (Isuzu) / software. Passive read-only proof. PASS / SUSPECT / SENSOR_ABSENT.
- **VVU Net** — WiFi / house / shop / school. One board grabs WiFi, one boosts it. VPN + WhatsApp controls (SPEED / WHO / BOOST / GUEST 1H / BLOCK / KIDS OFF). Bundle R649 once, Agent R199/mo, 90-Day Pilot R1,499 fixed.
Rule: never mix product prices; never invent a price. Unsure -> "Let me check with Divhani."

## 1. VVU WAR ROOM — The Brain
Home base. Obsidian vault. Phone-only ops.
Rule: Mino decides, evidence wins.

- **Core Agent** — Full control operator
- **Lindiwe Agent** — Read-only teacher / challenger / keeper

Products watched:
- Ubuntu Pools, ProofBridge Liner, SafeKrypte, SafeGrid, Ekasi Games

## 2. SIM MESH — The Engine
CLASS A · ACTIVE
6/6 Online · 299 WORM commits
WORM HEAD 27c9e8e2… · 42479 entries
Engine booted: 6m ago (at time of screenshot)
Rule: Every outbound message carries a WORM hash generated on send

- **AT - ATLAS v2.4.1** — Orchestrator
  Headless orchestrator with DVR + VLM + MLOps expertise.
  Coordinates all sub-agents. Full control access.

- **SN - SENTINEL v1.9.0** — DVR Specialist
  Multi-camera event detection, motion tracking, WORM log commitment.
  288 events (at screenshot)

- **OR - ORACLE v3.1.2** — VLM Captioner
  Vision-language model captioning, scene understanding, semantic tagging.

- **PL - PIPELINE v1.4.7** — MLOps Runner
  Training job orchestration, model versioning, drift detection, batch inference.

- **LT - LINTER v0.8.3** — Code Reviewer
  Static analysis, security review, PR suggestions, bash -n + shellcheck CI gates.

- **FG - FORGE v2.1.0** — Inference Server
  Model serving, sandbox inference, GPU allocation, batch/streaming endpoints.

## 3. TWIN — Kariega / Struandale Pipe-01
Physical twin. SafeGrid domain. Gate 0.

- Nodes: node-01, node-02 — real boards, arriving December
- Topic: kariega/struandale/pipe-01/+/telemetry/#
- Twin-side computed: score + state — sensors NEVER publish them
- Status:
    - Checklist v2: gate0/CHECKLIST_v2.md — commit 28a840a
    - A1: PARKED until hardware, hardware-only, SIM c94e56e does NOT count
    - A2-A5: PARKED
    - Narrative v0.1: CLOSED, fallback-only
- Runner: hands in sandbox, does captures/commits. Bridge between War Room and Twin. Not in War Room list, not in SIM list.

## 4. Other Twins / Products under VVU

- **SafeGrid** — Water infrastructure twin. Kariega pipe-01 lives here.
- **ProofBridge Liner** — ZK compliance twin. Gates, TEE attestation, FSCA CASP.
- **Ubuntu Pools** — Stokvel / ROSCA money twin. WhatsApp-native.
- **SafeKrypte** — HSM + FROST-DAML security twin.
- **Ekasi Games** — Pan-African RPG world twin.

## 5. How They Connect

War Room (Core + Lindiwe)
  |
  |---> SIM Mesh (ATLAS coordinates 5 sub-agents)
  |         |
  |         |---> PIPELINE + FORGE = MLOps for all twins
  |         |---> SENTINEL + ORACLE = eyes for all twins
  |         |---> LINTER = gates for all twins
  |
  |---> Twin: Kariega Pipe-01 (SafeGrid)
  |---> Twin: ProofBridge (compliance)
  |---> Twin: Ubuntu Pools (money)
  |---> Twin: SafeKrypte (keys)
  |---> Twin: Ekasi Games (world)

## 6. MLOps Count — Final

- In SIM: PIPELINE + FORGE = 2 MLOps agents
- Coordinated by: ATLAS = 1
- Gated by: LINTER = 1
- War Room: 0 dedicated MLOps agents — Core + Lindiwe orchestrate + challenge

Total named agents we can see:
- War Room: 2
- SIM Mesh: 6
- Twin Runner: 1 bridge role
- Total: 9 roles across 3 systems

## 7. VAE Leak-Detector — Where It Lives (PARKED)

- Status: PARKED until December hardware A1 passes. No SIM training.
- Owner: PIPELINE trains, FORGE serves, LINTER gates, ATLAS orchestrates
- Consumer: Twin consumes ONLY the flag (SUSPECT / NORMAL)
- Rule: VAE can NEVER create a pressure value. VAE can NEVER turn validator FAIL into PASS. Flag is advisory only, sensor log is truth.
- Training data: Real hardware only, 2-4 weeks normal, SIM excluded.
- Sketch: gate0/VAE_DETECTOR_SKETCH.md (to be created)

## 8. Fail-Closed Rules (Apply Everywhere)

1. Evidence wins. No evidence = NOT DONE.
2. SIM does NOT count as hardware evidence.
3. Compression is for exploration, never for evidence.
4. Validator can block. Detector can only flag.
5. Every outbound message in SIM = WORM hash.

## 9. SIM Console — Command Palette / Navigation

From screenshot: Kariega command palette — Type a command, view, or node code

Top bar / Views:
- **Command** — Command palette, run anything
- **Protocol** — Protocol definitions, message formats, WORM rules
- **Grid** — Grid view, nodes / agents / state overview
- **Rails** — Guardrails, fail-closed rules, gates
- **Ledger** — WORM ledger, commits, hashes, audit trail
- **Outreach** — External comms, notifications, WhatsApp / Slack
- **Twin** — Twin view — Kariega Pipe-01 live twin
- **Perry** — Perry view (assistant / helper surface)
- **VVU** — VVU War Room view
- **Estate** — Estate view — full SIM estate, all systems
- **Pipeline** — PIPELINE view — training jobs, versioning, drift
- **Models** — Models view — registry, FORGE serving, endpoints
- **Events** — Events view — SENTINEL + ORACLE events, timeline
- **Agents** — Agents view — 6/6 mesh status
- **Hydro** — Hydro view — water / SafeGrid / Kariega hydraulics

### Quick mental model for the palette:

- Want to *see*? -> Grid / Twin / Estate / Hydro / Events
- Want to *prove*? -> Ledger / Protocol / Rails
- Want to *build*? -> Pipeline / Models / Agents
- Want to *talk*? -> Command / Outreach / Perry / VVU

### Where Twin lives in the console:
Twin -> Kariega / Struandale / pipe-01
Hydro -> Same pipe, hydraulics view
Ledger -> WORM proof for Twin captures
Rails -> A1 gate rules live here
Agents -> PIPELINE + FORGE are the MLOps pair for Twin
