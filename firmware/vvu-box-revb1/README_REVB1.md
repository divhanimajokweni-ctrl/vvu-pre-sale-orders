# VVU Box Rev B.1 — Engineering-Signed Baseline (Anne Gate Phase 1)

> **Status: Procurement GREEN · Engineering AMBER · Physical assembly release HOLD.**
> Rev B.1 is the frozen design baseline. **Rev B.2 is retired** (Doc `VVU-RB1-QC0A-01`).
> This package supersedes the SOP-v3 stacked-box layout (100×100×40 PVC, TP4056, SPDT
> front-wall cut-outs) for physical assembly; the `../vvu-box-v1/` HMAC signer/verifier
> sketches remain the security firmware of record.

---

## 1. Rev B.1 Sign-Off Dashboard

| Engineering requirement | Status |
|---|---|
| ESP32-C3 SuperMini V2 × 2 | 🟢 GREEN |
| PR700 protoboard | 🟢 GREEN |
| SIP 40-way male/female header kit | 🟢 GREEN |
| Male-to-female jumper wires | 🟢 GREEN |
| Breadboards removed | 🟢 GREEN |
| LiPo charger removed | 🟢 GREEN |
| Enclosure dimensions | 🟢 GREEN — drawing verified |
| Controller mounting geometry | 🟠 AMBER |
| Protoboard cutting coordinates | 🟠 AMBER |
| USB-C port alignment | 🟠 AMBER |
| UART wiring | 🟠 AMBER |
| Independent power distribution | 🟠 AMBER |
| Ground continuity and isolation | 🟠 AMBER |
| Firmware communication test | 🟠 AMBER |
| Final enclosure fitment | 🔴 NOT TESTED |

**Sign-off decision (recorded):** the Rev B.1 procurement configuration is approved
as the design baseline. Final manufacturing is **not** yet authorized and physical
assembly is **not** yet claimed as verified.

**Target release:** *VVU Box Rev B.1 — ENGINEERING VERIFIED / ASSEMBLY APPROVED.*

### What remains before full GREEN — four verification packages

1. **Mechanical** — controller spacing, header heights, mounting positions, USB-C alignment.
2. **Electrical** — wiring schematic freeze, UART connections, independent 5 V supplies, common ground.
3. **Functional** — bidirectional board-to-board communication + endurance test.
4. **Assembly** — completed electronics fit inside the enclosure without interference.

The focus is now on **completing the mechanical and electrical drawings** — not on
changing components or redesigning the architecture.

---

## 2. Rev B.1 Baseline Geometry (frozen, pending QC-0A measurements)

| Item | Baseline |
|---|---|
| Carrier | PR700 protoboard cut to **100.0 × 48.0 mm** (39 cols kept from the uniform left zone, cut along the 40th col gap) |
| Enclosure | **118 × 62 × 44 mm** outer, 2 mm wall, 4 mm lid → 114 × 58 mm cavity; standoffs M1(13,11), M2(105,11), M3(13,51), M4(105,51) |
| Node A (Gate Sensor / Telemetry) | ESP32-C3 SuperMini V2 in R12 female SIP sockets, **Cols 6–13**, USB-C facing left (~19 mm inboard) |
| Node B (Wi-Fi / WhatsApp Bridge) | ESP32-C3 SuperMini V2 in R12 female SIP sockets, **Cols 26–33, rotated 180°**, USB-C facing right |
| PR700 copper map | Row 1 (−) rail **left NC** · Rows 2–6 upper 5-hole vertical strips · Rows 7–8 isolation trench · Rows 9–13 lower 5-hole vertical strips · **Row 14 (+) rail = shared GND bus** · right ~6 cols of the 175 mm board have horizontal strips — cut off |
| Inter-board UART | **Crossed:** Node A TX (GPIO 21) ↔ Node B RX (GPIO 20); Node A RX (GPIO 20) ↔ Node B TX (GPIO 21), 115200 8N1 |
| Power | **Independent** per-board USB-C supplies — **no 5V-to-5V bridge** (Row 1 stays empty); Row 14 ties GND only |
| Seated USB-C center height (Z) | 16.5–18.0 mm above inner floor (6 mm standoff + 1.1 mm PCB + ~8.5 mm R12 female SIP + port center) |

**QC-0A gate rule:** no board cutting, enclosure drilling, or permanent soldering is
authorized until measurements A1–D1 on the QC-0A sheet are recorded with calipers and
a multimeter and STAGE 1: DESIGN VERIFIED is signed off. If the bench board has 17/18
rows instead of the provisional 14, record actual row indices in A1/A2 — do not
guess. (This retires the old SOP-v3 front-wall X-coordinate conflict: the Rev B.1
enclosure drawing is the drawing of record.)

### Five-stage sign-off programme

| Stage | Work package | Exit criteria | Tier |
|---|---|---|---|
| 1 | Geometry verification (QC-0A) — **current gate** | Row/strip counts, MCU pitch span, seated USB-C Z, M1–M4 boss clearance, plug reach recorded | DESIGN VERIFIED (Part A) |
| 2 | Component placement | Frozen col/row coordinate spec + 1:1 drill/cutout stencil from Stage 1 measurements | DESIGN VERIFIED (Part B) |
| 3 | Electrical verification | Power, common GND, GPIO 20↔21 UART schedule, decoupling, cold continuity (QC-1 → QC-3) | ASSEMBLY VERIFIED |
| 4 | Firmware verification | Compilable Node A & B sketches passing repeatable bidirectional echo tests (QC-4) | FUNCTIONALLY VERIFIED |
| 5 | QC validation | Signed physical inspection, endurance run log (QC-5/QC-6), formal Rev B.1 assembly release | RELEASED FOR BUILD |

Batch tracking: `qc-stage1/VVU_Box_RevB_Batch_QC_Tracker_v2.csv` (Batch `VVU-KGA-B01`,
units `VVU-RB-0001…0015`, columns QC-0 socket layout → QC-6 lid/grommet/switch fit).

---

## 3. Anne Gate Alert — Phase 1 (Reed Switch + WhatsApp, No Camera)

Runs on the existing Rev B.1 dual-board with **zero hardware redesign**: two twisted
wires from the gate reed switch onto two free pins of Node A, plus optionally two more
from the NVR alarm relay.

### 3.1 Hardware hookup on the Rev B.1 PR700 (2 wires + optional 2)

| Gate component | Connect to (Node A strip) | PR700 tap hole | Electrical behavior |
|---|---|---|---|
| Reed switch wire 1 | Node A GPIO 4 | **Col 9, Row 10** (same vertical strip as GPIO 4) | `INPUT_PULLUP` — HIGH = gate open, LOW = closed/magnet held |
| Reed switch wire 2 | Node A GND | **Row 14 bus** (or Col 7, Row 10) | Common ground return, zero voltage on the gate wire |
| Optional: keypad / code-valid | Node A GPIO 3 | **Col 10, Row 10** | Pull LOW when a valid code is entered; leave floating if none |
| Optional: NVR Alarm Out 1 NO | Node A GPIO 3 | **Col 10, Row 10** | Dry-contact relay, LOW = camera triggered (Dahua/Hikvision) |
| Optional: NVR COM | Node A GND | **Row 14 bus** | Common ground reference |

- **Cable:** twisted pair (spare Cat5/Cat6 or alarm wire), 20–30 m runs are reliable
  with a 10 kΩ pull-up (internal) + **100 nF ceramic cap across GPIO 4/3 and GND** to
  filter noise on runs > 5 m.
- **Keep the enclosure unsealed** until the magnet test passes on the bench: hold a
  magnet to the reed switch (CLOSED), pull it away (OPEN), watch the WhatsApp alert fire.

### 3.2 Firmware (`anne-gate-phase1/`)

| Sketch | Board | Function |
|---|---|---|
| `anne_gate_node_a.ino` | Node A (Cols 6–13) | Debounced reed switch on GPIO 4 + NVR relay on GPIO 3, 15 s gate↔camera correlation window, 8 s relay cooldown, 45 s still-open reminder; emits the event vocabulary over the crossed UART |
| `anne_gate_node_b_n8n.ino` | Node B (Cols 26–33, rotated 180°) | UART listener + Wi-Fi auto-reconnect + optional HTTP push listener on port 80 (`/camera-event`) for relay-less IP cameras; forwards JSON `{"unit":"VVU-AG-01","source":...,"event":...,"priority":...,"grab_snapshot":...,"rssi":...}` to the n8n webhook with one automatic retry on alerts |

**Flashing checklist (Arduino IDE):**

1. Board → **ESP32C3 Dev Module**, Tools → **USB CDC On Boot → Enabled**
   (keeps USB console on GPIO 18/19, so HardwareSerial(1) runs cleanly on GPIO 20/21).
2. In `anne_gate_node_b_n8n.ino` update `WIFI_SSID`, `WIFI_PASSWORD`, `N8N_WEBHOOK_URL`.
3. Bench test before sealing: jumper GPIO 4 tap (Col 9, Row 10) to GND (Row 14), pull
   it off — Node B must print `[BOARD B RX] ALERT:GATE_OPEN_NO_CODE` and the n8n
   webhook must fire.

### 3.3 Event vocabulary (canonical — do not invent strings)

| Event (UART, Node A → Node B) | Priority (Node B) | Meaning |
|---|---|---|
| `ALERT:CRITICAL_GATE_AND_CCTV` | `CRITICAL_BREACH` | Gate open + camera correlated within 15 s — Tier 2, < 2% false alarms |
| `ALERT:GATE_OPEN_NO_CODE` | `HIGH_GATE_BREACH` | Gate opened without valid code — magnet failed/weak |
| `ALERT:CCTV_PERIMETER_SPOT` | `TIER1_HOT_PERIMETER` | Camera-only trigger — deliberate ~35% false-alarm band (Gqeberha control-room logic) |
| `ALERT:GATE_STILL_OPEN` | `REMINDER_OPEN` | Gate open > 45 s |
| `INFO:GATE_CLOSED` | `INFO` | Gate closed again — log silently, no alert |

### 3.4 CCTV integration (existing Dahua / Hikvision, zero camera replacement)

- **Method A — dry-contact relay (fastest, < 200 ms):** NVR **Alarm Out 1 NO →
  Node A GPIO 3 (Col 10, Row 10)**, **COM → Row 14 GND**. On the NVR enable
  SMD/IVS with Human target, sensitivity 70–75, threshold 65 (the intentional
  65% confidence floor / 35% false-alarm band), trigger Alarm Output 1, latch 5 s.
- **Method B — LAN push (relay-less):** Dahua AlarmServer / Hikvision ISAPI alarm
  host posts to `http://<NODE_B_IP>/camera-event`; n8n grabs the JPEG snapshot via
  Digest Auth — Dahua `http://<cam>/cgi-bin/snapshot.cgi?channel=1`, Hikvision
  `http://<cam>/ISAPI/Streaming/channels/101/picture` — and attaches it to the
  WhatsApp alert (text fallback if the snapshot is offline).
- ESP32-C3 has neither the RAM nor the TLS headroom to decode 1080p/4K RTSP on-chip;
  the split is deliberate: VVU Box = instant hardware trigger, n8n/local server =
  snapshot grab + inference.

### 3.5 n8n workflow

`vvu_anne_gate_cctv_n8n_workflow.json` — import from clipboard onto the n8n canvas.
After pasting:

1. **Camera Config & SAST Caption** — set `camera_brand` (`DAHUA`/`HIKVISION`) and
   `camera_ip`.
2. **Grab Live JPEG** — select/create an HTTP Digest Auth credential for the NVR.
3. Both WhatsApp nodes — set the recipient number (`27…`).

---

## 4. QC-4 Bench Echo Test (`qc-stage1/`)

`VVU_RevB_NodeA_Telemetry_QC4.ino` / `VVU_RevB_NodeB_Host_QC4.ino` are the Stage-4
bidirectional UART endurance pair (ping/echo + reverse probe/ack, 60 s QC-5 log line
`{"gate":"QC-5",...,"qc5":"PASS"}` when ≥ 55 echoes and ≥ 50 reverse acks). Their
header comments carry the earlier provisional "B.2" nomenclature and a provisional
Node B column span (Cols 31–38) — **kept verbatim from the QC package for traceability;
Rev B.2 is retired and Node B column indices are frozen only after the QC-0A B2
plug-reach measurement** (baseline Cols 26–33, shift if a standard USB-C plug boot
cannot reach through the 2 mm wall).

---

## 5. Standing holds (do not lift)

- **No public pushes** until the three signatures (Poggi / Mtimka / Odendaal) are in
  hand; the GitHub PAT was one-time use for push `7b675a8` and its revocation is the
  user's responsibility.
- **Do not cut, drill, or permanently solder** until QC-0A Stage 1 is signed.
- **Do not seal the enclosure lid** until all 5 bench ticks pass (sockets, USB-C fit,
  0.00 V/5.0 V power & ground isolation, crossed UART, live magnet-to-WhatsApp alert).
- No HMAC signing key ever compiled into source; secrets live only in board NVS and
  the 0600 git-ignored vault (see `../vvu-box-v1/`).
