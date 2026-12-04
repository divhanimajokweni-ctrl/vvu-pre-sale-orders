"""LIFE TWIN MQTT BRIDGE — subscribe to C3 node telemetry from the broker.

The Twin stays the source of truth: real node readings arrive over MQTT
(kariega-ingestion broker, :1883) exactly as the Phase 1 firmware will send
them, and are kept SEPARATE from the synthetic 5-node hydraulic view:

  - Synthetic nodes (_build_nodes) are SIM — fabricated for the 3D twin demo.
  - MQTT nodes are MEASURED — real (or, pre-hardware, simulated-by-script)
    telemetry with the firmware's exact JSON contract.

Fail-closed (15s rule, mirrors the firmware): a node whose last reading is
older than STALE_S is reported as SENSOR_ABSENT — never interpolated.

Thread-safety: paho callbacks run on its own thread; state writes/reads go
through a lock.
"""

from __future__ import annotations

import json
import threading
import time

import paho.mqtt.client as mqtt

BROKER_HOST = "127.0.0.1"
BROKER_PORT = 1883
STALE_S = 15          # firmware SENSOR_TIMEOUT mirror

TELEMETRY_TOPIC = "kariega/+/+/+/telemetry/+"
STATUS_TOPIC = "kariega/+/+/+/status"

_lock = threading.Lock()
_readings: dict[str, dict] = {}   # node_id -> {metric -> {value, unit, quality, ts}}
_status: dict[str, dict] = {}     # node_id -> {"status":..., "ts":...}
_started = False


def _on_connect(client, userdata, flags, rc, props=None):
    if rc == 0:
        client.subscribe([(TELEMETRY_TOPIC, 1), (STATUS_TOPIC, 1)])
    # non-zero: keepalive loop reconnects; absence surfaces via staleness


def _on_message(client, userdata, msg):
    try:
        data = json.loads(msg.payload)
    except (ValueError, TypeError):
        return
    parts = msg.topic.split("/")   # kariega/{site}/{asset}/{id}/telemetry/{metric}
    now = time.time()
    if len(parts) == 6 and parts[4] == "telemetry":
        node_id = data.get("node_id") or parts[3]
        metric = parts[5]
        with _lock:
            node = _readings.setdefault(node_id, {})
            node[metric] = {
                "value": data.get("value"),
                "unit": data.get("unit"),
                "quality": data.get("quality", "UNKNOWN"),
                "ts": now,
                "source": "mqtt",
            }
    elif len(parts) == 5 and parts[4] == "status":
        node_id = data.get("node_id") or parts[3]
        with _lock:
            _status[node_id] = {"status": data.get("status"), "ts": now}


def start() -> None:
    """Start the bridge thread once (idempotent — safe with --hot reload)."""
    global _started
    if _started:
        return
    _started = True
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,
                         client_id="life-twin-bridge")
    client.on_connect = _on_connect
    client.on_message = _on_message
    client.reconnect_delay_set(min_delay=1, max_delay=30)
    try:
        client.connect_async(BROKER_HOST, BROKER_PORT, keepalive=60)
        client.loop_start()   # background thread with auto-reconnect
    except Exception:
        # bridge failure must never take the Twin down — absence is honest
        _started = False


def snapshot() -> dict:
    """Current MQTT node view with staleness applied (fail-closed 15s)."""
    now = time.time()
    with _lock:
        out: dict[str, dict] = {}
        for node_id, metrics in _readings.items():
            m_out = {}
            for metric, m in metrics.items():
                quality = m["quality"]
                if now - m["ts"] > STALE_S:
                    # stale: report absent, never a held-over value
                    quality = "SENSOR_ABSENT"
                m_out[metric] = {"value": m["value"] if quality != "SENSOR_ABSENT" else None,
                                 "unit": m["unit"], "quality": quality}
            out[node_id] = {"metrics": m_out,
                            "online": _status.get(node_id, {}).get("status")}
        return out


def real_nodes_present() -> bool:
    with _lock:
        return len(_readings) > 0
