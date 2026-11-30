# VVU — Pre-Sale Orders

**Signed Truth, Not Sensors.** Two boards, one agent — customers text it on WhatsApp. Their phone number is the controls.

This repository is the pre-sale package for Venture Vision Ubuntu (VVU):
the Kariega Command & Control console, the pre-orders site, the Kariega VAE V2
evidence pack, the WORM chain evidence, and the narrative + gate toolkits.

## Start Here

| Document | What it is |
|---|---|
| **[WHITEPAPER.md](WHITEPAPER.md)** | The VVU Whitepaper V2 — Kariega Validated. Problem, product, pricing, go-to-market. |
| **[VVU_PRODUCTS.md](VVU_PRODUCTS.md)** | Product cards + sell-router: **VVU Telemetry** vs **VVU Net** — which product for which customer. Prices of record: WHITEPAPER.md §6. |
| **[VVU_MAP.md](VVU_MAP.md)** | Map of all twins, war room, SIM mesh. |
| **[vvu-preorders-site/](vvu-preorders-site/index.html)** | The pre-orders site (static). Includes the **1-page one-pager** (`#/one-pager`): prices + Kariega numbers + QR. |
| **[MANIFEST.md](MANIFEST.md)** · **[RUN_ORDER.md](RUN_ORDER.md)** | Repo manifest and run order. |

## The Two Products

- **VVU Telemetry** — water / farm / factory (Isuzu) / software. Passive, read-only proof. The agent replies with signed proof: PASS / SUSPECT / SENSOR_ABSENT + timestamp + hash. We never control a customer's machine, valve, or pump.
- **VVU Net** — WiFi / house / shop / school. Board 1 grabs fibre / LTE / public WiFi; Board 2 becomes the customer's private WiFi + VPN + Agent. Commands: `SPEED` · `WHO` · `BOOST` · `GUEST 1H` · `BLOCK TIKTOK` · `KIDS OFF 9PM`. Pay-as-you-go: **FibreTime micro-vouchers — R5/day**, 16-digit codes typed on the Board 2 keypad (`firmware/board2_voucher_host.cpp` — ESP32-C3 SuperMini V2, hardware HMAC-SHA256, anti-replay, USB CDC-ACM receipts).

## Prices (of record — WHITEPAPER.md §6)

| Item | Price |
|---|---|
| Bundle (1 Field Node + 1 Host Dongle), once-off | **R649** |
| Starter | R99/mo (annual R990 — pay 10, get 12) |
| Farm | R199/mo (annual R1,990) |
| DevOps / Software | R299/mo (annual R2,990) |
| Factory / Isuzu | R499/mo (annual R4,990) |
| VVU Net | R199/mo (annual R1,990) |
| 90-Day Shadow Pilot (hardware included) | **R1,499 fixed** |

## Kariega V2 — Validation Numbers

- **Threshold:** 6.1449
- **Held-out false positives:** 0 / 30
- **System tests:** 13 / 13

Every reading is signed and written to a WORM ledger — hash-chained, cannot be edited. Tamper = SUSPECT, never PASS.

## Contents

- `Kariega/` — Kariega VAE V2: ingest, clean, train, validate, serve, tests (13/13)
- `narrative/` — Narrative LoRA (Qwen2.5-0.5B-Instruct, r=8): generator, hardened bidirectional validator, mutation regression tests, inference
- `gate0/`, `gate1/` — Gate 0 A1 evidence checker + SIM rehearsal; Gate 1 three-model blind evaluation toolkit
- `db/` — WORM chain evidence (`chain.jsonl`, retired chain, identity, verifier status)
- `firmware/` — firmware payload contract (`%U %t %p`; SENSOR_ABSENT ⇒ value=null)
- `docs/` — programme charter, baseline report, specs
- `src/` — Kariega Command & Control console (Next.js 16)
- `vvu-whitepaper-src/` — Epoch 1 evidence pack (charts, projection, provenance register)
- `schemas/`, `tests/`, `scripts/` — JSON schemas, system tests, tooling

## Contact & Pre-Order

To book a 90-day pilot, send **Name + Location + what you want to monitor** (water / farm / machine / WiFi / software):

- **WhatsApp Business:** Vaguely Vanity — scan the QR on the pre-orders site (`vvu-preorders-site/index.html` → One-Pager)
- X: @divhVVU · Instagram: @mino_enchilotto · Discord: divhanimajokwenictrl_21197 · LinkedIn: Divhani Majokweni

---

© 2026 Venture Vision Ubuntu — Confidential. Do not copy, share or use without written permission.
