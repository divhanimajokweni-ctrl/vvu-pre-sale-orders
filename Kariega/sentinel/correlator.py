#!/usr/bin/env python3
"""
VVU Security Sentinel - Cross-Modal Event Correlator
File: Kariega/sentinel/correlator.py

Correlates vision security threat alerts with physical gate reed-switch events
within a 15-second window. Escalates to ALERT:CRITICAL_BREACH_CORRELATED.
Presents explicit weapon_model_status and dual-stream metadata in WORM-bound payload.
"""

import os
import time
import json
import hashlib
import requests

COMMS_BRIDGE_URL = os.getenv("COMMS_BRIDGE_URL", "http://127.0.0.1:3021/event")
INGESTION_URL = os.getenv("INGESTION_URL", "http://127.0.0.1:3013/api/ingest")
ENGINE_URL = os.getenv("ENGINE_URL", "http://127.0.0.1:3012/api/worm/append")
# Loopback shared secret (Audit Part 2, Finding #4): attached to every house POST.
SERVICE_TOKEN = os.getenv("VVU_SERVICE_TOKEN", "")
HOUSE_HEADERS = {"X-VVU-Token": SERVICE_TOKEN} if SERVICE_TOKEN else {}

class SentinelCorrelator:
    def __init__(self, window_s=15.0):
        self.window_s = window_s
        self.recent_gate_events = []
        self.recent_vision_events = []

    def record_gate_event(self, gate_payload):
        now = time.time()
        gate_payload["received_at"] = now
        self.recent_gate_events.append(gate_payload)
        self._prune(now)
        return self.evaluate_correlation(now)

    def record_vision_event(self, vision_payload):
        now = time.time()
        vision_payload["received_at"] = now
        self.recent_vision_events.append(vision_payload)
        self._prune(now)
        return self.evaluate_correlation(now)

    def _prune(self, now):
        self.recent_gate_events = [
            e for e in self.recent_gate_events if (now - e.get("received_at", now)) <= self.window_s
        ]
        self.recent_vision_events = [
            e for e in self.recent_vision_events if (now - e.get("received_at", now)) <= self.window_s
        ]

    def evaluate_correlation(self, now):
        self._prune(now)
        if not self.recent_gate_events or not self.recent_vision_events:
            return None

        for g_event in self.recent_gate_events:
            g_type = g_event.get("event", g_event.get("type", g_event.get("event_type", "")))
            if "GATE_OPEN" in g_type or "GATE_ALERT" in g_type or "REED_SWITCH" in g_type:
                for v_event in self.recent_vision_events:
                    threat_type = v_event.get("threat_type", v_event.get("type", ""))
                    if threat_type in ["TIER1_HOT_PERIMETER", "GATE_LOITER", "SPRINT_INTRUDER", "WALL_CLIMB_POSTURE", "WEAPON_DETECTED"]:
                        correlated_event = {
                            "event_type": "ALERT:CRITICAL_BREACH_CORRELATED",
                            "status": "CRITICAL_BREACH",
                            "timestamp": int(now),
                            "timestamp_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now)),
                            "correlation_window_s": self.window_s,
                            "gate_event": g_event,
                            "vision_event": v_event,
                            "camera_id": v_event.get("camera_id", "CAM-01"),
                            "track_id": v_event.get("track_id", 0),
                            "threat_type": threat_type,
                            "weapon_model_status": v_event.get("weapon_model_status", "WEAPON_MODEL_ABSENT"),
                            "snapshot_filename": v_event.get("snapshot_filename", ""),
                            "snapshot_sha256": v_event.get("snapshot_sha256", ""),
                            "note": f"Cross-modal correlation: Gate event ({g_type}) + Vision threat ({threat_type}) within {self.window_s}s. Weapon Model Status: {v_event.get('weapon_model_status', 'WEAPON_MODEL_ABSENT')}"
                        }
                        self.dispatch_correlated_event(correlated_event)
                        return correlated_event
        return None

    def dispatch_correlated_event(self, event_data):
        for url in [COMMS_BRIDGE_URL, INGESTION_URL, ENGINE_URL]:
            try:
                requests.post(url, json=event_data, headers=HOUSE_HEADERS, timeout=1.0)
            except Exception:
                pass

if __name__ == "__main__":
    correlator = SentinelCorrelator(window_s=15.0)
    print("=== VVU Security Sentinel - Cross-Modal Correlator Testing ===")

    now = time.time()
    # No-Primitives Law: hash REAL bytes from a real (synthetic) JPEG snapshot —
    # never the empty-file placeholder hash sha256("").
    import numpy as np
    import cv2
    demo_frame = np.zeros((480, 640, 3), dtype=np.uint8)
    ok, demo_jpg = cv2.imencode(".jpg", demo_frame)
    demo_sha = hashlib.sha256(demo_jpg.tobytes()).hexdigest() if ok else "SNAPSHOT_ABSENT"

    v_alert = {
        "camera_id": "CAM-01",
        "threat_type": "GATE_LOITER",
        "track_id": 42,
        "speed_kmh": 1.2,
        "dwell_s": 11.5,
        "weapon_model_status": "WEAPON_MODEL_ABSENT",
        "snapshot_sha256": demo_sha,
        "sim": True
    }
    correlator.record_vision_event(v_alert)

    g_alert = {
        "event": "ALERT:GATE_OPEN_NO_CODE",
        "node": "VVU-BOX-RB1",
        "reed_switch": "OPEN",
        "sim": True
    }
    res = correlator.record_gate_event(g_alert)
    print("Correlated Result:", json.dumps(res, indent=2))
