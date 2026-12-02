# VVU Products — Sell The Right One

Two products, one system, one agent. Never mix the prices. Never invent a price.
If unsure, say: "Let me check with Divhani."

*Source of truth for prices: `WHITEPAPER.md` §6. If a price is not in the whitepaper, it does not exist.*

---

## Product Router — Which One Are They Asking About?

| They say... | You sell... |
|---|---|
| Water, tank, pump, borehole, irrigation | **VVU Telemetry** |
| Cattle, sheep, soil, farm, sprinkler, theft | **VVU Telemetry** |
| Machine, press, weld, factory, Isuzu, shift, compliance, audit | **VVU Telemetry** |
| Server, uptime, restart, DevOps, software, logs | **VVU Telemetry** |
| Internet slow, WiFi, signal, dead spot, bedroom, back room | **VVU Net** |
| Spaza, shop, classroom, school, taxi rank WiFi | **VVU Net** |
| Kids eating data, neighbours stealing WiFi, TikTok blocking | **VVU Net** |
| Public WiFi voucher, share one voucher with the house | **VVU Net** |
| "I can't afford R199/month" / no bank account / cash only / like airtime | **VVU Net — FibreTime voucher, R5/day** |

One-liners:
- **Telemetry:** "Your machine talks. We make it sign what it says. You get proof on WhatsApp."
- **Net:** "Internet slow? Buy our two boards. One grabs WiFi, one boosts it. You text it to control it."

---

## Discovery Script — What The Agent Auto-Sends (VVU-AGMT-2026-V1)

When the customer selects **Business / Shop / Farm / Factory** (or says shop, office, clinic, perimeter, irrigation, plant, manufacturing), the agent ALWAYS sends — in the SAME reply:

1. **The R1,499 Fixed 90-Day Shadow Pilot link** (the canonical activation link):
   `https://wa.me/27623506594?text=Hi%20VVU%20%E2%80%94%20I%20want%20the%20R1%2C499%20Fixed%2090-Day%20Shadow%20Pilot%20(VVU-AGMT-2026-V1).`
2. **The price ladder**, exactly as written (never edited, never invented):
   - Business & Retail (shops, offices, clinics): **From R799/mo**
   - Surveillance & Farms (perimeter & irrigation): **From R1,499/mo**
   - Industrial & OEM (manufacturing & plants): **From R2,499/mo**

Template reply (keep it short, plain WhatsApp language):

> Here's what it costs for your kind of site:
> • Shop / office / clinic — from R799/month
> • Farm / perimeter / irrigation — from R1,499/month
> • Factory / plant — from R2,499/month
>
> Every tier starts with the R1,499 Fixed 90-Day Shadow Pilot — passive, read-only, 100% of the fee credited back if you convert. Tap to activate: {pilot link}

Rules:
- **ALWAYS send the pilot link with the ladder** — never the ladder alone, never the link alone.
- Home / house customer → offer **R399/mo all-in** (or R500 once + R199/mo) + the 14-Day Free Take-Back Pilot, not the R1,499 pilot.
- Cash / unbanked / "like airtime" → **FibreTime voucher, R5/day** (16-digit code on the Board 2 keypad).
- Community / stokvel / school SGB / committee → send the **Ubuntu Pools waiting-list link**: `https://wa.me/27623506594?text=Ubuntu%20Pools%20waiting%20list%20%E2%80%94%20add%20me%20(stokvel%20model).`
- Municipal / metro / water corridor → **do not quote**. Book a discovery call: "Custom scope — governed by written MoA. Let me set up a call with Divhani."
- Prices of record for this ladder: `VVU_RATE_CARD.md` (VVU-AGMT-2026-V1). If a price is not there or in WHITEPAPER.md §6, it does not exist.

---

## Board Types & Scale Pricing — Full Matrix (of record: `VVU_BOARD_TYPES_PRICING.csv`)

The 10-configuration fleet matrix. If a configuration is not in this table, it does not exist.

| Board type | Acquisition | Upfront | Recurring | Segment |
|---|---|---|---|---|
| Board 1: Headless Mesh Node (Pilot) | 14-Day Free Take-Back Pilot | R0 (lent) | R0 (pilot period) | Residential / starter pilot validation |
| Board 1 & 2: Home Internet & Telemetry | RENT (primary push) | R0 | R399/mo | Home internet + sensor telemetry |
| Board 1 & 2: Home Internet (Buy) | BUY — only if customer insists | R500 once | R199/mo | Home ownership preference (6-mo breakeven disincentive) |
| Board 2: FibreTime Voucher Box | Micro-voucher PAYG | R500 once | R5/day | Low-income / off-grid cash economy |
| Board 1 & 2: Home+ Smart Home | RENT (fleet) | R0 | From R499/mo | Smart home / multi-room telemetry |
| Board 1 & 2: Business & Spaza Pack | RENT (fleet) | R0 | From R799/mo | Spaza shops, salons, small commercial |
| Board 1 & 2: Surveillance & VLM Vision | RENT / HaaS | R0 | From R1,499/mo | Commercial estates, private security |
| Board 1 & 2: Industrial Manufacturing | HaaS / Shadow Pilot | R1,499 (90-day pilot) | From R2,499/mo | Tier-1 automotive (Isuzu), stamping press lines |
| Board 1 & 2: Municipal Infrastructure | Custom / tender | Custom | Custom (annual) | Nelson Mandela Bay / municipal water utilities |

Handoff rules (verbatim from the CSV — the agent never overrides these):

- **Home is a RENT push.** Poster price R399/mo, auto-quote on 1:1 WhatsApp. The buy option (R500 + R199/mo) is only quoted if the customer explicitly insists on buying.
- **Spaza / Business & Surveillance: NEVER quote R399.** These are R799+ / R1,499+ tiers. Trigger: "Let me check with Divhani" → pre-order call.
- **Industrial:** R1,499 90-Day Shadow Pilot → 100% credited to the Year-1 invoice on conversion.
- **Municipal:** strictly "Book a Demo" → direct founder consultation (Divhani). Never self-serve.
- Headless pilot node: R0 lent for 14 days — WhatsApp agent control, ESP-NOW mesh, zero-risk take-back → converts to Home rent R399/mo.

*Price ruling (Divhani, 2026): the Home poster price is R399/mo — R350/mo was below cost and has been withdrawn from every document of record. The marketing poster (`marketing/vvu-net-poster-R399-APPROVED.jpg`) headline "HOME INTERNET FROM R399/MO" is now aligned with the CSV and VVU-AGMT-2026-V1. Still open: the poster's R120/MO / R200/MO callout matches no document of record — do not quote those figures until separately ruled.*

---

## VVU Telemetry — for Water / Farm / Factory / Software

Passive, read-only proof. We do NOT control the customer's machine, valve, or pump. We prove what happened.

Commands the agent answers (with signed proof: PASS / SUSPECT / SENSOR_ABSENT + timestamp + hash):
`STATUS` · `WHERE ARE MY CATTLE?` · `SOIL?` · `MACHINE?` · `UPTIME?`

Prices (Telemetry only):
- Bundle (1 Field Node + 1 Host Dongle): **R649 once-off**
- Starter: **R99/mo** (annual R990 — pay 10, get 12)
- Farm: **R199/mo** (annual R1,990)
- DevOps / Software: **R299/mo** (annual R2,990)
- Factory / Isuzu: **R499/mo** (annual R4,990)

---

## VVU Box v1 — Single Enclosure (Locked Fleet Standard)

Both boards in ONE 100 × 100 × 40 mm IP67 PVC box (per the 1:1 edge drill template + Technician Work-Order SOP v2): Board 1 (Field Node) on the floor, Board 2 (Voucher Host) 12 mm above on standoffs. 10-minute single-visit install · one USB-C 5V power input · hardwired inter-board UART (GPIO 20↔21 crossed) replacing open-air ESP-NOW RF · lid carries the 4×4 voucher keypad + 0.96" OLED · USB-C + master ON/OFF switch share the same front wall · PG7 sensor gland + breather on the bottom · single VVU security tamper screw seals the lid. Hardware BOM ~R285.

- **Price of record: R399/mo all-in Home rent (VVU-AGMT-2026-V1).** The single-enclosure spec v1.0 still prints "R350/mo" — that figure is superseded by the 2026 price ruling (R350 withdrawn, below cost). Never quote R350 for the box.
- The console PRE-SALE view carries an interactive 3D viewer of the box turning by R = R_z(ψ) R_y(θ) R_x(φ) with live cos/sin matrices — the corner (1,1,1) never changes length (RRᵀ = I, det R = 1).

## VVU Net — for WiFi / House / Shop / School

Board 1 (Router / Ear) plugs into fibre / LTE router, or connects to public WiFi (taxi rank, school, shop). It does the handshake, the VPN, the filtering.
Board 2 (Extender / Mouth + Agent) goes where signal dies. It re-broadcasts WiFi and it is the agent.

The killer line: **Your phone number is the controls.** No app. No 192.168.0.1. No IT guy.

V1 commands — keep it stupid simple:
- `SPEED` — test and report real speed
- `WHO` — who is on my WiFi
- `BOOST` — restart, pick best channel, kick idle devices
- `GUEST 1H` — make a 1-hour guest code
- `BLOCK TIKTOK` / `UNBLOCK`
- `KIDS OFF 9PM` — schedule

Public WiFi Mode: Board 1 connects to public WiFi as a client. Board 2 creates the customer's private WiFi + VPN on top. One public voucher, shared safely to the whole house. Built for townships, schools, taxis, spazas.

**The VVU Voucher Model — FibreTime, R5/day pay-as-you-go.** Not everyone can afford R199/month; nobody trusts a debit order. The customer buys a 16-digit FibreTime code (spaza / agent / WhatsApp), types it on the Board 2 keypad (4x4), and the box verifies it on-device — hardware HMAC-SHA256 + anti-replay, no server call. OLED shows "VOUCHER ACCEPTED — FibreTime R5/DAY: ON". Sell it like airtime: cash buys a day of WiFi, no contract, no bank account, no app. Firmware of record: `firmware/board2_voucher_host.cpp` (ESP32-C3 SuperMini V2).

Flow: Customer texts WhatsApp Business (Vaguely Vanity) -> VVU Agent -> Signed command -> Board 1 / Board 2 -> Board replies with proof: "Done. TikTok blocked. 3 devices connected. Speed now 18Mbps."

ISP / WISP white-label pitch:
"We sell your data + our boxes. You get a customer who never calls support because they just text the box." ISP sells it under their own name; VVU supplies boards + agent + ledger; revenue split (e.g. on the R199/month).

Prices (Net only):
- VVU Net Bundle (same two boards): **R649 once-off**
- VVU Net Agent: **R199/mo** (includes VPN, extender, WhatsApp controls, speed proof)
- FibreTime Voucher: **R5/day pay-as-you-go** — 1 day of VVU Net WiFi, no contract, no bank account (16-digit code, typed on the Board 2 keypad)
- 90-Day Net Pilot: **R1,499 fixed** (shop / school / house with dead WiFi)

MVP path (do not build a custom router from scratch):
- Week 1: Board 1 = SuperMini + USB WiFi dongle (client/router). Board 2 = SuperMini + USB WiFi dongle (extender/AP). Both talk to the existing VVU agent over WhatsApp.
- Week 2: WireGuard VPN baked in + the 6 commands.
- Week 3: Demo video to a local WISP (Eastern Cape WISP says yes faster than a big ISP — they hate support calls).

---

## Shared Rules (Both Products)

- 90-Day Shadow Pilot: **R1,499 fixed** — 1 Bundle + 3 months hosting + install + agent setup. Hardware is the customer's after 90 days.
- Pilot payment: bank transfer only, receipted under WORM chain.
- Phone number = the customer's single ID. Reference format is issued 1:1 after they join.
- POPIA / MNDA signed before any install.
- IP protection & licensing of record: `VVU_IP_PROTECTION.md` (VVU-IP-2026-V1) — patent pipeline, copyright headers, MNDA `VVU-NDA-AUT-001`, licensing tiers A/B/C, Three Doors. Pre-filing confidential — Class A only.
- We never promise a job. We never promise money. We never invent a reading.
