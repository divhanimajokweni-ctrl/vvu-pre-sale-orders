#!/usr/bin/env python3
"""
LIFE TWIN - Infer stage (FastAPI).

Serves the 3D Twin frontend. GET /api/telemetry returns the 5-node
Gqeberha->Struandale hydraulic state; POST /api/fault injects a fault and
returns the predicted node states (from the trained LeakNet model when
available, otherwise an honest baseline).

This is the THIRD step of the MLOps loop:
    ingest.py -> train.py (PyTorch) -> infer.py (FastAPI) -> 3D Twin

Resilient by design:
    - torch is lazy-imported, so the service STARTS and serves baseline
      telemetry even when torch is not installed (model_status=BASELINE_NO_TORCH).
    - if torch is installed but no model file exists: BASELINE_NO_MODEL.
    - if torch + models/leaknet.pt exist: LIVE (the model classifies the
      live window and the fault response carries the prediction).

No-Primitives Law: model_status is always reported honestly; the service
never claims a model is running when it isn't.

Run:
    python3 src/infer.py
    # then the 3D twin at public/life-twin.html polls
    #   GET  /api/life-twin/telemetry?XTransformPort=8000
    #   POST /api/life-twin/fault?XTransformPort=8000
    # via the Caddy gateway (same-origin), OR directly on :8000.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
import alerts
import mqtt_bridge
from fastapi.middleware.cors import CORSMiddleware

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "models"
PROC_DIR = ROOT / "data" / "processed"
MODEL_PATH = MODELS_DIR / "leaknet.pt"

# 5-node Gqeberha->Struandale trunk corridor (matches the 3D twin)
NODES = [
    {"id": "N1", "name": "Central Bird St / Donkin", "km": 0.0, "baseP": 5.85, "baseF": 142.4},
    {"id": "N2", "name": "North End PRV Station", "km": 2.35, "baseP": 5.52, "baseF": 138.9},
    {"id": "N3", "name": "Neave / Korsten Hub", "km": 4.95, "baseP": 5.18, "baseF": 135.2},
    {"id": "N4", "name": "Algoa Park Bulk Junction", "km": 7.35, "baseP": 4.74, "baseF": 112.6},
    {"id": "N5", "name": "Struandale Industrial Center", "km": 9.2, "baseP": 4.36, "baseF": 81.4},
]

CLASS_NAMES = ["nominal", "leak", "cavitation_pressure"]

# Current fault state (mutated by POST /api/fault, read by GET /api/telemetry)
_fault_state: dict[str, Any] = {
    "faultType": "nominal",
    "faultKm": 4.6,
    "leakRateLs": 0.0,
}

# ---------------------------------------------------------------------------
# Model loader (lazy + guarded)
# ---------------------------------------------------------------------------

_model = None
_model_status = "UNKNOWN"


def _try_load_model() -> str:
    """Lazy-import torch + load the model. Returns the honest status."""
    global _model, _model_status
    try:
        import torch  # noqa: F401
        import torch.nn as nn
    except Exception:
        _model = None
        return "BASELINE_NO_TORCH"

    class LeakNet(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.net = nn.Sequential(
                nn.Linear(10, 32), nn.ReLU(),
                nn.Linear(32, 16), nn.ReLU(),
                nn.Linear(16, 3),
            )

        def forward(self, x):
            return self.net(x)

    if not MODEL_PATH.is_file():
        _model = None
        return "BASELINE_NO_MODEL"
    try:
        m = LeakNet()
        m.load_state_dict(torch.load(str(MODEL_PATH), map_location="cpu", weights_only=True))
        m.eval()
        _model = m
        return "LIVE"
    except Exception:
        _model = None
        return "BASELINE_MODEL_LOAD_FAILED"


_model_status = _try_load_model()


def _classify_window(nodes: list[dict]) -> int | None:
    """Run the model on a 10-feature window (5 nodes x [p,f]). Returns class idx or None."""
    if _model is None:
        return None
    try:
        import torch
        feats = []
        for n in nodes:
            feats.append(n["p"])
            feats.append(n["f"])
        x = torch.tensor([feats], dtype=torch.float32)
        with torch.no_grad():
            logits = _model(x)
        return int(logits.argmax(1).item())
    except Exception:
        return None


def _leak_score(nodes: list[dict]) -> float | None:
    """Leak posterior score for alerting (threshold 0.62).

    Priority: REAL MQTT node data > injected fault > synthetic baseline.
    - MQTT path (Phase 1): transparent hydraulic heuristic over the real
      readings — pressure sag + flow rise vs commissioning baselines,
      amplified 2.5x so a simultaneous ~25% sag and ~35% rise crosses 0.62
      while sensor noise (~1%) stays far below. SENSOR_ABSENT metrics are
      excluded, never zero-filled.
    - LIVE model (when leaknet.pt exists): softmax probability of leak class.
    - BASELINE synthetic: labelled heuristic on the injected fault state —
      test path only, never presented as model output.
    """
    mqtt_nodes = mqtt_bridge.snapshot()
    if mqtt_nodes:
        # REAL DATA PATH (Phase 1 pre-hardware: fed by node_simulator.py;
        # post-hardware: fed by the C3 boards — identical contract)
        P_BASE, F_BASE = 420.0, 35.0   # commissioning baselines (documented)
        p_devs, f_devs = [], []
        for node in mqtt_nodes.values():
            p = node["metrics"].get("pressure", {})
            f = node["metrics"].get("flow", {})
            if p.get("quality") == "OK" and isinstance(p.get("value"), (int, float)):
                p_devs.append(1.0 - p["value"] / P_BASE)
            if f.get("quality") == "OK" and isinstance(f.get("value"), (int, float)):
                f_devs.append(f["value"] / F_BASE - 1.0)
        if p_devs or f_devs:
            p_dev = max(p_devs) if p_devs else 0.0
            f_dev = max(f_devs) if f_devs else 0.0
            return min(0.99, 2.5 * (0.5 * p_dev + 0.5 * f_dev))
        return None   # all metrics SENSOR_ABSENT — nothing to score, no alert
    if _fault_state["faultType"] not in ("leak", "cavitation_pressure"):
        return None
    if _model is not None:
        try:
            import torch
            feats = []
            for n in nodes:
                feats.extend([n["p"], n["f"]])
            x = torch.tensor([feats], dtype=torch.float32)
            with torch.no_grad():
                probs = torch.softmax(_model(x), dim=1)[0]
            return float(probs[CLASS_NAMES.index("leak")])
        except Exception:
            return None
    # BASELINE heuristic (honest label — this is not the trained model):
    # posterior grows with leak rate; 1.0 L/s -> ~0.62, saturating at 0.99.
    rate = float(_fault_state["leakRateLs"])
    return min(0.99, 0.62 * rate) if rate > 0 else 0.0


# ---------------------------------------------------------------------------
# Hydraulic response builder
# ---------------------------------------------------------------------------

def _build_nodes(fault_type: str, leak_rate: float, fault_km: float) -> list[dict]:
    """Build the 5-node telemetry array for a given fault state."""
    nodes = []
    for n in NODES:
        is_downstream = n["km"] >= fault_km
        near_fault = abs(n["km"] - fault_km) < 2.0
        if fault_type == "leak":
            p = n["baseP"] - (leak_rate * 0.095 if is_downstream else leak_rate * 0.035)
            f = max(12.0, n["baseF"] - leak_rate) if is_downstream else n["baseF"]
            a_freq = 4.6 if near_fault else 0.42
            a_db = -18 if near_fault else -48
            status = "CANDIDATE" if near_fault else "VERIFIED"
        elif fault_type == "cavitation_pressure":
            p = n["baseP"] - (0.4 if is_downstream else 0.1)
            f = n["baseF"]
            a_freq = 8.2 if near_fault else 0.6
            a_db = -9 if near_fault else -46
            status = "CANDIDATE" if near_fault else "VERIFIED"
        else:  # nominal
            p = n["baseP"]
            f = n["baseF"]
            a_freq = 0.42
            a_db = -48
            status = "VERIFIED"
        nodes.append({
            "id": n["id"], "name": n["name"], "km": n["km"],
            "p": round(p, 2), "f": round(f, 1),
            "aFreq": round(a_freq, 2), "aDb": a_db,
            "t": 18.4, "status": status, "dropped": False,
        })
    return nodes


# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------

app = FastAPI(title="LIFE TWIN Infer", version="1.1.0")

@app.on_event("startup")
def _start_bridge():
    # MQTT bridge to the kariega-ingestion broker (:1883) — Phase 1 nodes.
    # Failure to connect never takes the Twin down (absence is honest).
    mqtt_bridge.start()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root() -> dict:
    return {
        "service": "LIFE TWIN Infer",
        "model_status": _model_status,
        "endpoints": ["/api/telemetry", "/api/fault", "/health"],
    }


@app.get("/health")
def health() -> dict:
    return {"ok": True, "model_status": _model_status}


@app.get("/api/telemetry")
def telemetry() -> dict:
    """Return the current 5-node state + fault state + model status.
    Scores the window; score > 0.62 creates a LEAK_SUSPECTED alert with
    photo_proof=PENDING_MANUAL (Phase 1: manual phone photo, no CAM)."""
    nodes = _build_nodes(_fault_state["faultType"], _fault_state["leakRateLs"], _fault_state["faultKm"])
    pred = _classify_window(nodes)
    score = _leak_score(nodes)
    alert = alerts.maybe_create_alert(score, {
        "faultType": _fault_state["faultType"],
        "leakRateLs": _fault_state["leakRateLs"],
        "faultKm": _fault_state["faultKm"],
        "model_status": _model_status,
    })
    return {
        "nodes": nodes,
        "mqtt_nodes": mqtt_bridge.snapshot(),
        "faultType": _fault_state["faultType"],
        "faultKm": _fault_state["faultKm"],
        "leakRateLs": _fault_state["leakRateLs"],
        "model_status": _model_status,
        "model_prediction": CLASS_NAMES[pred] if pred is not None else None,
        "leak_score": score,
        "alert": alert,
    }


@app.post("/api/fault")
def set_fault(payload: dict) -> dict:
    """Inject a fault and return the predicted node states."""
    fault_type = payload.get("faultType", "nominal")
    leak_rate = float(payload.get("leakRateLs", 0.0))
    fault_km = float(payload.get("faultKm", 4.6))
    _fault_state.update({"faultType": fault_type, "leakRateLs": leak_rate, "faultKm": fault_km})
    nodes = _build_nodes(fault_type, leak_rate, fault_km)
    pred = _classify_window(nodes)
    return {
        "nodes": nodes,
        "faultType": fault_type,
        "faultKm": fault_km,
        "leakRateLs": leak_rate,
        "model_status": _model_status,
        "model_prediction": CLASS_NAMES[pred] if pred is not None else None,
    }


@app.get("/api/alerts")
def list_alerts_ep() -> dict:
    """Open + closed leak alerts, newest last, with photo status."""
    return {"alerts": alerts.list_alerts()}


@app.get("/api/alerts/{alert_id}")
def get_alert_ep(alert_id: str) -> dict:
    a = alerts.get_alert(alert_id)
    if a is None:
        raise HTTPException(404, "ALERT_NOT_FOUND")
    return a


@app.post("/api/alerts/{alert_id}/photo")
async def upload_photo(alert_id: str, request: Request):
    """Phase 1 manual proof: accept a phone JPG, mark the alert
    MANUAL_PHONE_PHOTO with file path + timestamp + uploader.
    multipart/form-data: file=<jpg>, uploaded_by=<name>."""
    import uuid
    content_type = request.headers.get("content-type", "")
    jpg_bytes = b""
    uploaded_by = ""
    if "multipart/form-data" in content_type:
        form = await request.form()
        up = form.get("file")
        if up is None or isinstance(up, str):
            raise HTTPException(400, "FILE_MISSING")
        jpg_bytes = await up.read()
        uploaded_by = str(form.get("uploaded_by") or "unknown")
    else:
        # raw body upload: ?uploaded_by=name
        jpg_bytes = await request.body()
        uploaded_by = str(request.query_params.get("uploaded_by") or "unknown")
    try:
        alert = alerts.attach_photo(alert_id, jpg_bytes, uploaded_by)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except LookupError as e:
        raise HTTPException(404, str(e))
    return {"ok": True, "alert": alert}


if __name__ == "__main__":
    import uvicorn
    print(f"[INFER] model_status={_model_status}  (LIVE = trained model running)")
    print("[INFER] LIFE TWIN FastAPI on http://0.0.0.0:8000  (gateway: ?XTransformPort=8000)")
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="info")
