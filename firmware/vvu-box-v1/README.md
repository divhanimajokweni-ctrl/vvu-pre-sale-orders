# VVU Box v1 — Arduino Sketch Package (Signer / Verifier-Bridge / Demo)

Paired ESP32-C3 SuperMini V2 firmware for the VVU Box v1 bench prototype
(Technician Work-Order & Wiring SOP v3). PlatformIO harness twins of the
selftests live in `../vvu-box-bench/` (QC-4 UART sync ping/pong).

> **Physical assembly superseded:** the SOP-v3 stacked enclosure (100×100×40 mm
> PVC, TP4056, SPDT front-wall cut-outs) is retired for physical assembly.
> The **Rev B.1 engineering-signed baseline** (PR700 protoboard cut to
> 100×48 mm in a 118×62×44 mm enclosure, Node A Cols 6–13 / Node B Cols 26–33,
> independent USB-C power, Row 14 shared GND) and the **Anne Gate Phase 1**
> firmware live in `../vvu-box-revb1/`. The HMAC signer/verifier sketches in
> this folder remain the security firmware of record.

## Sketches

| Sketch | Board | Function |
|---|---|---|
| `board_a_signer/` | Board A (Field Telemetry) | 3-second signed telemetry envelopes (mbedTLS HMAC-SHA256 over canonical JSON) across the GPIO 20/21 crossed UART link |
| `board_b_bridge/` | Board B (Voucher Host / Bridge) | Constant-time HMAC verification, strict (boot, seq) anti-replay, VERIFIED/REJECT status lines over USB-C serial (+ optional Wi-Fi uplink) |
| `board_a_demo/` | Board A | Board A signer + live 1-bit tamper demo trigger for the Mayoral & Advisory meeting: type `TAMPER` (or `echo "TAMPER" > /dev/ttyACM0`) or press the GPIO 9 BOOT button; Board B rejects the next packet with `HMAC_TAMPER_DETECTED` (triple LED strobe) and recovers on the following packet |

## Provisioning

`tools/provision_pair.py` — one-step paired NVS provisioner: generates one
32-byte CSPRNG shared secret, builds + flashes the same `vvu_sec` NVS
partition (0x9000) onto BOTH boards, and appends the key to the git-ignored
`vault_device_keys.jsonl` (0600):

```bash
python3 tools/provision_pair.py --serial VVU-KGA-0001 --port-a /dev/ttyACM0 --port-b /dev/ttyACM1
```

## Security rules enforced here (fixes vs. the pasted draft — keep in force)

1. **NVS namespace is `vvu_sec`** (underscore) — ESP-IDF's `nvs_partition_gen`
   rejects hyphens; sketches and provisioner standardised on `vvu_sec`.
2. **No hardcoded fallback secret.** Unprovisioned boards HALT
   (`UNPROVISIONED_NVS_KEY_HALT`, fast LED strobe) — fail-closed. The burned
   public string from the draft must never reappear in any repo.
3. **No `seq` writes to NVS.** `seqNum` is RAM-only; `boot_epoch` is persisted
   once per boot — (boot_epoch, ram_seq) stays monotonic without wearing flash.
4. **Secrets never in source.** The only key material lives in board NVS and
   the 0600, git-ignored vault file.

## BOM add-on (2026 procurement — Kariega bench)

R14 protoboard (cut-to-fit carrier) · R16 TP4056 LiPo USB-C charger ·
2 × R10 breadboards · R12 SIP 40-way female header kit · R24 M-F jumper wires
— **R76 add-on** on top of the 2 × ESP32-C3 SuperMini V2 + 100×100×40 PVC box.

## Demo cheat-sheet (Board B USB serial)

```
{"status":"VERIFIED","auth":"HMAC-SHA256","boot":1,"seq":4,"payload":{...}}   ← healthy
{"status":"REJECT","reason":"HMAC_TAMPER_DETECTED","boot":1,"seq":5}          ← on cue
```

One-command tamper injection from the laptop: `echo "TAMPER" > /dev/ttyACM0`
(replace with Board A's port, e.g. `COM5` on Windows).
