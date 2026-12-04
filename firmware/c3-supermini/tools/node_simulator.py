#!/usr/bin/env python3
"""NODE SIMULATOR — pretend to be Phase 1 C3 nodes from your laptop.

Publishes the EXACT JSON contract of firmware/c3-supermini (mqtt_client.py)
to the kariega-ingestion broker (:1883), so the Twin side is proven before
the boards land. When the real boards arrive, nothing changes server-side —
the same topics, the same payloads.

Usage:
  python3 node_simulator.py                                # node-01, nominal, forever
  python3 node_simulator.py --nodes node-01,node-02        # both nodes
  python3 node_simulator.py --scenario leak                # leak signature
  python3 node_simulator.py --scenario absent --metric flow  # SENSOR_ABSENT
  python3 node_simulator.py --duration 30                  # exit after 30s

Scenarios (transparent heuristics, documented in life-twin infer.py):
  nominal : pressure 420 kPa, flow 35 L/min + small noise
  leak    : pressure sags to ~330 kPa, flow rises to ~48 L/min (leak signature)
  absent  : one/all metrics publish value:null quality:SENSOR_ABSENT
"""

from __future__ import annotations

import argparse
import json
import random
import time

import paho.mqtt.client as mqtt

BROKER = "127.0.0.1"
PORT = 1883
SITE, ASSET = "struandale", "pipe-01"

NOMINAL = {"pressure": (420.0, 3.0, "kPa"), "flow": (35.0, 1.5, "L/min")}
LEAK = {"pressure": (330.0, 4.0, "kPa"), "flow": (48.0, 2.0, "L/min")}


def payload(node_id: str, metric: str, value, unit: str, quality: str) -> str:
    return json.dumps({
        "node_id": node_id,
        "timestamp": int(time.time()),
        "metric": metric,
        "value": value,
        "unit": unit,
        "quality": quality,
    })


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--broker", default=BROKER)
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--nodes", default="node-01",
                    help="comma-separated node ids (only difference per node)")
    ap.add_argument("--scenario", default="nominal",
                    choices=["nominal", "leak", "absent"])
    ap.add_argument("--metric", default=None,
                    help="with --scenario absent: only this metric goes absent")
    ap.add_argument("--interval", type=float, default=5.0)
    ap.add_argument("--duration", type=float, default=None,
                    help="stop after N seconds (default: run forever)")
    args = ap.parse_args()

    nodes = [n.strip() for n in args.nodes.split(",") if n.strip()]

    clients = []
    for node_id in nodes:
        c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"sim-{node_id}")
        c.connect(args.broker, args.port, keepalive=60)
        c.loop_start()
        # boot: ONLINE status, exactly like main.py
        c.publish(f"kariega/{SITE}/{ASSET}/{node_id}/status",
                  json.dumps({"node_id": node_id, "status": "ONLINE"}), qos=1)
        clients.append((node_id, c))
    print(f"[SIM] {len(nodes)} node(s) online: {nodes} — scenario: {args.scenario}")

    profiles = NOMINAL if args.scenario != "leak" else LEAK
    t0 = time.time()
    try:
        while True:
            for node_id, c in clients:
                for metric, (base, jitter, unit) in profiles.items():
                    topic = f"kariega/{SITE}/{ASSET}/{node_id}/telemetry/{metric}"
                    if args.scenario == "absent" and args.metric in (None, metric):
                        c.publish(topic, payload(node_id, metric, None, unit,
                                                  "SENSOR_ABSENT"), qos=1)
                    else:
                        value = round(base + random.uniform(-jitter, jitter), 2)
                        c.publish(topic, payload(node_id, metric, value, unit,
                                                  "OK"), qos=1)
            if args.scenario == "leak":
                print(f"[SIM] leak signature published "
                      f"(p~{LEAK['pressure'][0]} kPa, f~{LEAK['flow'][0]} L/min)")
            else:
                print("[SIM] tick")
            if args.duration and time.time() - t0 >= args.duration:
                break
            time.sleep(args.interval)
    except KeyboardInterrupt:
        pass
    finally:
        for node_id, c in clients:
            c.publish(f"kariega/{SITE}/{ASSET}/{node_id}/status",
                      json.dumps({"node_id": node_id, "status": "OFFLINE"}), qos=1)
            c.loop_stop()
        print("[SIM] offline (Last Will semantics published)")


if __name__ == "__main__":
    main()
