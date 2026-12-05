# VVU Whitepaper — Vaguely Vanity Unit
*Signed Truth, Not Sensors.*

*Author:* Divhani Majokweni
*Contact:*
- WhatsApp Business: Vaguely Vanity
- X: @divhVVU
- Instagram: @mino_enchilotto
- Discord: divhanimajokwenictrl_21197
- LinkedIn: Divhani Majokweni

*Version:* V2 — Kariega Validated

---

## 1. The Problem

South Africa runs on systems nobody can prove.

- A farmer says cattle were stolen, but there is no proof where they were.
- A factory says a machine failed, but there is no proof when it failed.
- A municipality says water was delivered, but there is no proof it arrived.
- A house says internet is slow, but there is no proof of speed.

We don't have a sensor problem. We have a *truth problem.*

VVU fixes that with two cheap boards and an agent you text on WhatsApp. Your phone number is the controls. No IT guy needed.

## 2. The Product — Two Boards

VVU is not one device. It is a pair.

### Board 1 — Field Node (The Ear)
Sealed 100x100 box. SuperMini + sensor + OLED.
It listens. It measures. It signs what it saw.

It can be:
- A water / soil / temperature sensor in the field
- A machine telemetry tap in a factory
- A WiFi client that grabs public WiFi or fibre

### Board 2 — Host Dongle (The Mouth)
USB-C dongle. It verifies. It streams to PC / phone.
It speaks. It acts on signed commands.

It can be:
- A telemetry host that proves data to WhatsApp
- A WiFi extender that re-broadcasts your private network
- A VPN + Agent in one board
- A Host Keypad Voucher Box — the pay-as-you-go terminal: type a 16-digit FibreTime voucher code on its 4x4 keypad and the WiFi turns on. No bank account. No app. No contract.

*Together:* Ear hears truth. Mouth speaks truth. Agent proves it.

You can buy them once and own them. No rental.

## 3. Two Products, One System

### A. VVU Telemetry — For Water / Farm / Factory / Software

Passive, read-only proof. We do not control your machine, valve, or pump. We prove what happened.

Use cases:
- *Water:* Did the tank fill? Did the pump run? Prove it.
- *Farm:* Where are my cattle? Is the soil dry? Did the sprinkler run?
- *Factory / Isuzu:* When did the machine stop? Who was on shift? Audit log for compliance.
- *Software / DevOps:* Is the server up? Did it restart? Verified log, not a screenshot.

Agent commands:
`STATUS` — `WHERE ARE MY CATTLE?` — `SOIL?` — `MACHINE?` — `UPTIME?`

Agent replies with signed proof: PASS / SUSPECT / SENSOR_ABSENT + timestamp + hash.

### B. VVU Net — For WiFi / House / Shop / School

Internet slow? Buy our two boards. One grabs WiFi, one boosts it. You text it to control it.

Board 1 connects to fibre / LTE / public WiFi.
Board 2 becomes your private WiFi + VPN + Agent.

Agent commands:
- `SPEED` — test and report real speed
- `WHO` — who is on my WiFi
- `BOOST` — restart, pick best channel, kick idle devices
- `GUEST 1H` — make a 1-hour guest code
- `BLOCK TIKTOK` / `UNBLOCK`
- `KIDS OFF 9PM` — schedule

Public WiFi Mode: Buy 1 public WiFi voucher, share it safely to your whole house with VPN and agent watching it. Built for townships, schools, taxis, spazas.

### The VVU Voucher Model — FibreTime, R5/Day Pay-As-You-Go

Not everyone can afford R199/month. Nobody trusts a debit order. So VVU Net also runs on **FibreTime micro-vouchers: R5 buys one day of WiFi.**

How it works:
1. Customer buys a voucher (spaza, agent, or WhatsApp) — gets a **16-digit code**.
2. Customer types the code on the **Board 2 keypad** (4x4, like a phone).
3. The box verifies the code itself — hardware HMAC-SHA256, anti-replay — no server call needed.
4. OLED shows "VOUCHER ACCEPTED — FibreTime R5/DAY: ON". WiFi turns on for the day.

No contract. No bank account. No app. Cash buys WiFi, exactly like buying airtime — because that's the model every South African already understands.

## 4. How It Works — Signed Truth

1. Field Node measures and signs the reading with its private key.
2. Host Dongle verifies the signature.
3. Agent receives only verified data.
4. Agent writes to WORM ledger — Write Once, Read Many. Cannot be edited after.
5. Customer gets proof on WhatsApp / Telegram / Discord.

If data is tampered, signature fails. Agent says SUSPECT, not PASS.

No screenshots. No "trust me." Proof.

### The Firmware — Board 2 (Host Keypad Voucher Box) — `firmware/board2_voucher_host.cpp`

Target MCU: ESP32-C3 SuperMini V2 @ 240 MHz. The voucher box is a self-contained verification engine — it trusts no server, no cloud, no phone.

| Subsystem | Implementation |
|---|---|
| Keypad matrix ingest | 4x4 matrix, rows GPIO 0/1/2/3, columns GPIO 6/7/10/20; debounced scan; accepts 16-digit FibreTime R5/day micro-voucher codes |
| Voucher verification | Hardware-accelerated HMAC-SHA256 (mbedTLS) against the pre-shared device secret; constant-time digest comparison — no timing side-channels |
| Anti-replay | Monotonic sequence number check (`last_seen_seq`) — a stale or reused packet is rejected as `REPLAY_DETECTED` |
| Peer-to-peer ingest | 2.4 GHz ESP-NOW receiver callback for Board 1 (Field Node) telemetry packets |
| Status signaling | GPIO 8 green LED (Pass) / GPIO 9 red LED (Alarm) — hardware-visible verdict, no screen needed |
| Display | 0.96" SSD1306 128x64 OLED, I2C on GPIO 4 (SDA) / GPIO 5 (SCL) — voucher prompts, FibreTime state, live readings |
| Receipts | Driverless USB CDC-ACM streaming over native USB (/dev/ttyACM0) — canonical JSON, one receipt per verified packet |

Verified receipt, exactly as it goes over the wire:

```json
{"verified":true,"node":"PIPE-01","seq":172,"p_bar":4.25,"temp_c":31.0,"vib_g":0.42,"status":"NOMINAL"}
```

And the fail-closed rejects — the box never invents a reading:

```json
{"verified":false,"error":"HMAC_MISMATCH","seq":173}
{"verified":false,"error":"REPLAY_DETECTED","seq":172}
```

### The Host Software — `firmware/board2_daemon.js` — The Zero-API-Cost Stack

Board 2's host side is a plain Node.js daemon (`board2_daemon.js`) that reads the CDC-ACM JSON stream from `/dev/ttyACM0` and runs a four-stage pipeline. The design goal: **zero external cloud API dependencies, zero recurring SaaS fees (no Twilio, no Firebase, no paid AWS subscriptions), zero vendor lock-in.**

```
[ Board 1: Headless Field Node ]
               │
               ▼  2.4 GHz ESP-NOW peer-to-peer packet
[ Board 2: Host Mesh Dongle ]
               │
               ▼  USB CDC-ACM /dev/ttyACM0 serial JSON stream
[ Node.js Host Daemon — board2_daemon.js ]
               │
               ├─► 1. Local HMAC-SHA256 verification + monotonicity check
               ├─► 2. Puter.js KV storage (api.puter.com/v2/kv/set)
               │       └─ zero-cost serverless key-value persistence + web app hosting
               ├─► 3. Webhook event dispatcher (WhatsApp / Discord / custom bridge)
               └─► 4. Local Whisper / audio bus — offline voice announcements
```

| Stage | Implementation |
|---|---|
| Signature & replay gate | Canonical core (`{node,seq,ts,p_bar,t_c,db,state}`) re-verified against the pre-shared secret with HMAC-SHA256; any packet with `seq <= lastSeq` for that node is rejected as a replay — the daemon trusts nothing the voucher box has not already proven, and proves it again |
| Persistence | Verified telemetry snapshots written to Puter's free key-value cloud store (`vvu:node:<node_id>:telemetry`) via `api.puter.com/v2/kv/set` — zero monthly infrastructure CapEx; static dashboards host on Puter the same way |
| Alerting | Direct webhook POST dispatch (WhatsApp bridge / Discord / custom) on any `state !== 'PASS'` verdict (e.g. `BEARING_CAVITATION`, `PRESSURE_DROP`) — no paid messaging API in the loop |
| Offline audio | Local Whisper / audio bus fires on-critical announcements (e.g. `p_bar < 2.0`) on the host machine — telemetry voice alerts keep working through fibre / internet cuts |

Configuration is environment-only (`BOARD2_PORT`, `VVU_HMAC_KEY`, `VVU_WEBHOOK_URL`) — no secrets in the repo. Headless Board 1 pilot node reference: `firmware/vvu_headless_pilot_node_schematic.png` (IP67 PVC box, G1/4 brass transducer, DS18B20 probe, ESP-NOW to the Board 2 USB-C host dongle).

## 5. Kariega V2 — Validation

This is not theory. Kariega V2 was tested.

*Kariega V2 Results:*
- *Threshold:* 6.1449
- *Held-out false positives:* 0 / 30
- *Tests passed:* 13 / 13

What that means in plain language:
We set a strict threshold at 6.1449. We tested it on 30 cases it had never seen before. It got zero false alarms. It passed all 13 system tests.

That is why we can sell this to Isuzu, to Water, to a farmer. We don't guess. We prove.

*Full mathematical justification:* **Appendix B+C+D — The VVU Reasoning
Engine** (`VVU_APPENDIX_BCD_REASONING_ENGINE.md`). The Gaussian shell
proof behind the 6.1449 threshold (B.1), the vector-operator physics
layer between pipe and model (B.2), the model map and what each model
must beat (B.3), the complete Bird St → Struandale E2E construct (B.4),
the 7 equations that run VVU (B.7), the water reasoning engine —
time-to-disaster, leak location, money saved, payback (C.1–C.10), and
the private-security translation of the same engine, people instead of
water (D.1–D.10). Field Calculus + VAE + WORM = Signed Truth.

## 6. Pricing — Real Prices

### Hardware — Once-Off, You Own It

| Item | Price |
|---|---|
| Field Node (Ear) | R399 |
| Host Dongle (Mouth) | R299 |
| **Bundle (1 Field + 1 Host)** | **R649** |

Hardware is yours. No rental. If it breaks, replace the box.

### Subscription — Hosting + Agent + Ledger — Monthly

| Tier | Monthly | Annual (Pay 10, Get 12) | For |
|---|---|---|---|
| Starter | R99/mo | R990/year | 1 Field + 1 Host, WhatsApp alerts, PASS / SUSPECT / SENSOR_ABSENT, daily summary |
| Farm | R199/mo | R1,990/year | 1-3 Field Nodes, WhatsApp agent, cattle / soil / sprinkler, CCTV snapshot link |
| DevOps / Software | R299/mo | R2,990/year | 1-5 Software Nodes, Discord agent, uptime, error alerts, verified restart log |
| Factory / Isuzu | R499/mo | R4,990/year | 1-5 Field Nodes, Telegram agent, machine telemetry, shift summary, MMR audit log |
| VVU Net | R199/mo | R1,990/year | WiFi extender + VPN + WhatsApp controls, speed proof, guest codes, blocking |
| FibreTime Voucher | R5/day | — | 1 day of VVU Net WiFi for one house — pay-as-you-go, no contract, no bank account |

### 90-Day Shadow Pilot — Fixed Price

*R1,499 fixed for 90 days*

Includes:
- 1 Bundle (R649 value)
- 3 months hosting (up to R499 x 3 value)
- Install + WhatsApp agent setup

After 90 days: Hardware is yours. Subscription drops to normal monthly. Or return the bundle and pay R0 more.

*Rule:* Passive, read-only tap only. We don't control your machine / valve / pump in pilot. We only prove telemetry. POPIA / MNDA signed before install.

Why R1,499? It covers hardware + time. It is cheap enough for a manager to approve without procurement. It is high enough that they take it seriously. Free pilots get ignored.

### Fleet Lease Ladder — VVU-AGMT-2026-V1

For customers who prefer rent-first / Hardware-as-a-Service over buying, the full 6-tier fleet-lease ladder is a separate agreement of record: **VVU_RATE_CARD.md (VVU-AGMT-2026-V1)**. Summary: VVU Net Voucher R5/day · VVU Net Home R399/mo (or R500 once + R199/mo) · Business & Retail from R799/mo · Surveillance & Farms from R1,499/mo · Industrial & OEM from R2,499/mo · Municipal & Enterprise custom quote. Under every fleet tier the hardware remains VVU-owned capital property; the R1,499 pilot fee is 100% credited on conversion to a 12–36 month HaaS lease. The WhatsApp agent auto-sends the pilot link with this ladder whenever a customer selects Business / Shop / Farm / Factory (see VVU_PRODUCTS.md — Discovery Script).

## 7. Why VVU Wins

- *Cheap:* R649 for hardware. Built from off-the-shelf parts.
- *No IT Guy:* You text it. Your number is the controls.
- *Proven:* Kariega V2: 0/30 false positives, 13/13 tests.
- *Local:* Built in Eastern Cape, for Eastern Cape. Speaks isiXhosa and English. Knows Dutywa, Steynsburg, Kariega, Cape Town.
- *Ledger:* WORM chain. Cannot be edited. Court-ready proof.

## 8. Go-To-Market

*Phase 1 — Pilot (Now)*
- 5x Farms, 2x Shops, 1x School in Eastern Cape on VVU Net + Telemetry
- 1x Factory / Isuzu shadow pilot
- 1x Water pilot

*Phase 2 — WISP / ISP Deal*
Partner with local WISP first, then big ISP.
Pitch: "We sell your data + our boxes. You get a customer who never calls support because they just text the box."
White-label: ISP sells it, VVU supplies boards + agent + ledger, revenue split.

*Phase 3 — Scale*
Pre-sale orders -> Local assembly -> National distribution via Builders / online.

## 9. What We Will Not Do

- We will not invent a price.
- We will not promise a job.
- We will not promise money.
- We will not invent a sensor reading.
- We will not control a customer's machine in pilot without signed approval.
- If we don't know, we say: "Let me check with Divhani."

## 10. Contact & Pre-Order

To book a 90-day pilot, send:
Name + Location + What you want to monitor (water / farm / machine / WiFi / software)

*WhatsApp Business:* Vaguely Vanity — scan QR to start
*X:* @divhVVU
*Instagram:* @mino_enchilotto
*Discord:* divhanimajokwenictrl_21197
*LinkedIn:* Divhani Majokweni

> "VVU sells signed truth, not sensors. R649 for the two boards once, R99-R499 per month for the agent that watches it for you on WhatsApp. 90-day pilot is R1,499 fixed, hardware included."
