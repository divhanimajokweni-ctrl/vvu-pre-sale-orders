# ESP32-C3 SuperMini V2 — Life Twin Phase 1 firmware

2 nodes, no camera. Clean telemetry over MQTT, fail-closed sensors,
manual phone-photo proof for leak alerts. CAM burst comes in Phase 2.

## Files

| File | Role |
|---|---|
| `config.py` | Wi-Fi/MQTT credentials + `NODE_ID` — the ONLY file you edit per board |
| `sensors.py` | Pressure (ADC) + flow (pulse) readers; `None` on any fault |
| `mqtt_client.py` | Wi-Fi + MQTT connect/reconnect, Last Will, LED codes |
| `main.py` | Boot + 5s loop + 30s watchdog + SENSOR_ABSENT logic |
| `cam_phase2_TODO.md` | Phase 2 placeholder — not in scope now |

## Flashing (Thonny)

1. Install MicroPython ESP32-C3 firmware (generic `ESP32_GENERIC_C3-*.bin`)
   once per board: hold BOOT, plug in, flash at 921600 baud.
2. In Thonny: **File → Save as… → MicroPython device**, copy all 4 `.py`
   files across (`config.py`, `sensors.py`, `mqtt_client.py`, `main.py`).
3. Edit `config.py` on the device: fill `WIFI_SSID/PASS`, `MQTT_*`, and set
   `NODE_ID`.

## Flashing (mpremote, no IDE)

```bash
mpremote cp config.py sensors.py mqtt_client.py main.py :/
mpremote reset
mpremote exec "import config; print(config.NODE_ID)"   # sanity check
```

## node-01 vs node-02

Flash BOTH boards with the same four files. The **only** change is
`config.py`:

- node-01: `NODE_ID = "node-01"` (also set `MQTT_USER = "node-01"`)
- node-02: `NODE_ID = "node-02"` (also set `MQTT_USER = "node-02"`)

Topics (no collisions — identity is in the topic):
```
kariega/struandale/pipe-01/node-01/telemetry/pressure
kariega/struandale/pipe-01/node-02/telemetry/pressure
```

## Verify telemetry

```bash
mosquitto_sub -h <broker> -t 'kariega/struandale/pipe-01/+/telemetry/+' -v
```
Expected every 5s per node, per metric:
```json
{"node_id":"node-01","timestamp":1763908327,"metric":"pressure","value":412.5,"unit":"kPa","quality":"OK"}
```

## Testing SENSOR_ABSENT (the fail-closed test)

1. Let the node publish normally.
2. **Unplug the pressure sensor.** The line goes floating/low.
3. Within **15 seconds** (`SENSOR_TIMEOUT`) the node publishes:
```json
{"node_id":"node-01","timestamp":1763908342,"metric":"pressure","value":null,"unit":"kPa","quality":"SENSOR_ABSENT"}
```
4. Replug — the next 5s cycle publishes a real value again (`quality":"OK"`).
5. Unplug flow sensor the same way; same behaviour on `telemetry/flow`.

**Never** will you see an interpolated or held-over value after an unplug —
a missing sensor is published as absent, not papered over.

## LED codes

| Pattern | Meaning |
|---|---|
| 1 blink every 5s | Publishing OK |
| 3 fast blinks | Wi-Fi/MQTT error, recovering (board reboots if recovery fails) |

## Last Will

If a node dies (power cut, crash past the watchdog), the broker publishes
`{"node_id":"node-01","status":"OFFLINE"}` to
`kariega/struandale/pipe-01/node-01/status` — the Twin sees honest absence.

## Phase 1 manual photo workflow (no CAM this phase)

1. Twin model score **> 0.62** → Twin creates alert `LEAK_SUSPECTED` with
   `photo_proof: "PENDING_MANUAL"`, `photo_source: "phone_manual"`.
   Alert creation does NOT wait for a camera and never fails for lack of one.
2. Person goes to site with a phone.
3. Takes a photo of the suspected leak point (JPG).
4. Uploads it:
   ```bash
   curl -X POST "http://<twin>/api/alerts/<alert_id>/photo?XTransformPort=8000" \
        -F "file=@site-photo.jpg" -F "uploaded_by=<name>"
   ```
5. Alert updates to `photo_proof: "MANUAL_PHONE_PHOTO"` with file path,
   timestamp, and uploader recorded.

UI/logs show: **"Photo: Manual phone photo — CAM auto-burst coming in Phase 2"**.

## Acceptance (from the brief)

- [ ] node-01 publishes `telemetry/pressure` every 5s
- [ ] Unplug sensor → `SENSOR_ABSENT` within 15s
- [ ] node-02 (only `NODE_ID` changed) publishes alongside, no collision
- [ ] Score > 0.62 → alert with `photo_proof: "PENDING_MANUAL"`
- [ ] Phone JPG uploaded → alert shows `MANUAL_PHONE_PHOTO`

## Test the server WITHOUT boards (pre-hardware, from your laptop)

The Twin subscribes to the broker (kariega-ingestion, :1883). The simulator
publishes the **exact** firmware JSON contract, so the server cannot tell it
apart from a real board — proving the Twin side before hardware lands:

```bash
# nominal (both nodes) — no alert expected
python3 firmware/c3-supermini/tools/node_simulator.py --nodes node-01,node-02

# leak signature (pressure sags, flow rises) — alert fires > 0.62
python3 firmware/c3-supermini/tools/node_simulator.py --nodes node-01,node-02 --scenario leak

# sensor absence
python3 firmware/c3-supermini/tools/node_simulator.py --scenario absent --metric flow
```

Verified 2026-11-25 (pre-hardware run, all on the live broker):
- nominal → score 0.06, no alert
- leak → score 0.69 → `LEAK_SUSPECTED`, `photo_proof: PENDING_MANUAL`
- absent → `value: null, quality: SENSOR_ABSENT` — no fabricated value
- simulator stopped → both nodes `SENSOR_ABSENT` within 15s (staleness rule)
- phone photo uploaded to the MQTT-driven alert → `MANUAL_PHONE_PHOTO`

When the real boards land, nothing changes server-side.

## Flashing readiness

`mpremote` is installed (`mpremote 1.29.0`). When a board arrives:
```bash
mpremote fs cp firmware/c3-supermini/{config,sensors,mqtt_client,main}.py :/
mpremote reset
```
