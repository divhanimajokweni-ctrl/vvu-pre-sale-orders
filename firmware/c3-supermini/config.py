# PHASE 1 CONFIG — Life Twin pilot node
# Copy to each board as config.py. NODE_ID is the ONLY difference
# between node-01 and node-02 (two boards, one firmware image).
#
# Credentials live HERE ONLY — never in main.py (per the brief).
# For the pilot, fill these in after flashing (Thonny: open, edit, save).

# ── Wi-Fi ────────────────────────────────────────────────────────────────────
WIFI_SSID = "LIFE-TWIN-PILOT"
WIFI_PASS = "CHANGE-ME"

# ── MQTT broker (Twin server / Kariega ingestion) ────────────────────────────
MQTT_BROKER = "192.168.1.100"   # Pi gateway / broker LAN address
MQTT_PORT = 1883
MQTT_USER = "node-01"           # per-node MQTT credentials
MQTT_PASS = "CHANGE-ME"

# ── Identity: topic = kariega/{SITE}/{ASSET}/{NODE_ID}/... ───────────────────
SITE = "struandale"
ASSET = "pipe-01"
NODE_ID = "node-01"             # <<< change to "node-02" on the second board

# ── Cadence & fail-closed windows (Skill: 15s absence, never interpolate) ────
PUBLISH_INTERVAL = 5            # seconds between telemetry publishes
SENSOR_TIMEOUT = 15             # no valid reading for this long -> SENSOR_ABSENT
WATCHDOG_TIMEOUT = 30           # loop hang > this -> hardware reset (ms*1000)
WIFI_RETRIES = 10               # then deep reboot

# ── Sensor pins (ESP32-C3 SuperMini V2) ──────────────────────────────────────
# pressure: analog voltage output (e.g. Dwyer 626 series) on ADC pin
# flow:     hall-effect pulse output (YF-G1) on a digital pin with pull-up
SENSOR_PINS = {
    "pressure": 0,   # ADC1 (GPIO0) — 0..3.3V
    "flow": 1,       # GPIO1 — pulse input, internal pull-up
}
