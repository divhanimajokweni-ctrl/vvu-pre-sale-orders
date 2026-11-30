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
- We never promise a job. We never promise money. We never invent a reading.
