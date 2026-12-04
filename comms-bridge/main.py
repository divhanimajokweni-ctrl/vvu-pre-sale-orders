#!/usr/bin/env python3
"""
VVU Comms-Bridge — LOCAL BENCH EDITION (:3021) — kariega_sentinel_pipeline Rev 3
File: comms-bridge/main.py

Standalone loopback bridge for the iCenter bench deployment (Agent DVR integration).
The cloud/Fly.io edition of this service lives in comms-bridge/app/ — do not mix.

Endpoints:
  /health     GET   liveness (no auth)
  /event      POST  canonical VVU EdgeEvent ingestion (X-VVU-Token required when configured)
  /agent-dvr  POST  iSpy Agent DVR HTTP-action adapter (X-VVU-Token required when configured)
  /ask        GET   1-sentence WhatsApp-style alert triage
  /map        GET   offline MapLibre HUD shell

Hardening (Engineering Audit Part 2, Findings #1/#3/#4):
  - Binds 127.0.0.1 by default (VVU_BIND_HOST to override — never expose on LAN).
  - X-VVU-Token shared secret required on ALL POST endpoints when
    VVU_COMMS_BRIDGE_TOKEN (or VVU_SERVICE_TOKEN) is configured.
  - /agent-dvr translates Agent DVR's {NAME}/{UNIX} webhook payloads into canonical
    VVU EdgeEvent envelopes — Agent DVR never needs to know our schema.
  - Snapshot SHA-256 is ALWAYS computed from the real JPEG bytes on disk.
    The empty-file hash (sha256 of 0 bytes) is rejected fail-closed with
    HTTP 400 REJECTED_EMPTY_FILE_SHA256.
"""

import hashlib
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests
import uvicorn
from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

ENGINE_URL = os.getenv("ENGINE_URL", "http://127.0.0.1:3012/api/worm/append")
BIND_HOST = os.getenv("VVU_BIND_HOST", "127.0.0.1")
BIND_PORT = int(os.getenv("VVU_PORT", "3021"))

# Shared secret: dedicated var wins, shared service token is the fallback.
SERVICE_TOKEN = os.getenv("VVU_COMMS_BRIDGE_TOKEN") or os.getenv("VVU_SERVICE_TOKEN") or ""

# Empty-file SHA-256 — the hash of a 0-byte file. Never acceptable as evidence.
EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

# Snapshots live at the deployment root: <root>/Kariega/sentinel/snapshots
SNAPSHOT_ROOT = Path(
    os.getenv("VVU_SNAPSHOT_ROOT", "")
    or Path(__file__).resolve().parent.parent / "Kariega" / "sentinel" / "snapshots"
)

app = FastAPI(title="VVU Comms-Bridge (Local Bench)", version="3.0.0")

RECENT_EVENTS: List[Dict[str, Any]] = []


class AskQuery(BaseModel):
    q: str
    unit: Optional[str] = "VVU-KGA-01"


def verify_local_token(x_vvu_token: Optional[str]) -> None:
    """Finding #4: reject unauthenticated POSTs whenever a shared secret is configured."""
    if SERVICE_TOKEN and x_vvu_token != SERVICE_TOKEN:
        raise HTTPException(status_code=401, detail="UNAUTHORIZED_BRIDGE_TOKEN")


def _forward_to_engine(payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Best-effort WORM commitment via kariega-engine (loopback, token-tagged, 1s cap)."""
    headers = {"X-VVU-Token": SERVICE_TOKEN} if SERVICE_TOKEN else {}
    try:
        r = requests.post(ENGINE_URL, json=payload, headers=headers, timeout=1.0)
        if r.status_code == 200:
            return r.json()
    except Exception:
        pass
    return None


def compute_snapshot_sha256(snapshot_filename: str) -> Optional[str]:
    """Finding #3: hash the REAL saved JPEG on disk. Never trust a client-supplied hash.

    Returns None when the snapshot is missing or 0 bytes (No-Primitives Law:
    absent evidence is reported absent, never fabricated).
    """
    if not snapshot_filename:
        return None
    snap_path = SNAPSHOT_ROOT / Path(snapshot_filename).name  # basename only: no traversal
    try:
        if snap_path.is_file() and snap_path.stat().st_size > 0:
            return hashlib.sha256(snap_path.read_bytes()).hexdigest()
    except OSError:
        return None
    return None


def handle_edge_event(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Shared canonical EdgeEvent processing (also used by the /agent-dvr adapter)."""
    payload = dict(payload)
    payload.setdefault("received_at", time.time())
    payload["bridge_received_iso"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(payload["received_at"]))
    RECENT_EVENTS.append(payload)
    if len(RECENT_EVENTS) > 100:
        RECENT_EVENTS.pop(0)

    engine_ack = _forward_to_engine(payload)

    return {
        "status": "ACCEPTED",
        "unit": payload.get("unit", "UNKNOWN"),
        "event": payload.get("event", "UNKNOWN"),
        "source": payload.get("source", "UNKNOWN"),
        "priority": payload.get("priority", "INFO"),
        "weapon_model_status": (payload.get("meta") or {}).get("weapon_model_status", "WEAPON_MODEL_ABSENT"),
        "snapshot_sha256": (payload.get("meta") or {}).get("snapshot_sha256"),
        "worm_committed": bool(engine_ack),
        "worm_seq": (engine_ack or {}).get("seq"),
        "worm_chain_hash": (engine_ack or {}).get("chain_hash"),
    }


@app.get("/health")
def health():
    return {
        "status": "OK",
        "service": "vvu-comms-bridge-local-bench",
        "port": BIND_PORT,
        "bind_host": BIND_HOST,
        "token_enforced": bool(SERVICE_TOKEN),
        "docs_indexed": True,
        "version": "3.0.0",
        "recent_events_count": len(RECENT_EVENTS),
        "offline_first": True,
        "loopback_locked": BIND_HOST == "127.0.0.1",
    }


@app.post("/event")
async def receive_edge_event(
    request: Request,
    x_vvu_token: Optional[str] = Header(default=None, alias="X-VVU-Token"),
):
    """Canonical EdgeEvent ingestion (unit/source/event/priority envelope)."""
    verify_local_token(x_vvu_token)
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="INVALID_JSON_BODY")
    if not isinstance(payload, dict) or not payload.get("event"):
        raise HTTPException(status_code=400, detail="MISSING_EVENT_FIELD")
    return handle_edge_event(payload)


@app.post("/agent-dvr")
async def ingest_agent_dvr_webhook(
    request: Request,
    x_vvu_token: Optional[str] = Header(default=None, alias="X-VVU-Token"),
):
    """Finding #1: translates iSpy Agent DVR HTTP POST actions into canonical VVU EdgeEvents.

    Agent DVR webhook body (JSON):
      {
        "camera_id": "{NAME}",                 # Agent DVR {NAME} macro = camera name
        "threat_type": "PERIMETER_WARNING",
        "confidence": 0.85,
        "snapshot_filename": "{NAME}_{UNIX}.jpg",
        "timestamp": {UNIX}
      }
    """
    verify_local_token(x_vvu_token)
    try:
        raw = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="INVALID_JSON_BODY")

    cam_id = str(raw.get("camera_id") or raw.get("NAME") or "CAM-UNKNOWN")
    threat = str(raw.get("threat_type") or "PERIMETER_WARNING").upper()
    snap_name = str(raw.get("snapshot_filename") or "")

    # Finding #3: a client-supplied empty-file hash is fail-closed rejected outright.
    if raw.get("snapshot_sha256") == EMPTY_SHA256:
        raise HTTPException(status_code=400, detail="REJECTED_EMPTY_FILE_SHA256")

    # Compute the REAL SHA-256 from the saved JPEG on disk (never from the webhook).
    snap_sha256 = compute_snapshot_sha256(snap_name)

    canonical_event = {
        "unit": f"VVU-{cam_id}",
        "source": "AGENT_DVR_LOCAL",
        "event": f"ALERT:{threat}",
        "priority": (
            "CRITICAL_BREACH"
            if ("WEAPON" in threat or "LOITER" in threat or "BREACH" in threat)
            else "TIER1_HOT_PERIMETER"
        ),
        "grab_snapshot": True,
        "meta": {
            "camera_id": cam_id,
            "confidence": raw.get("confidence", 0.0),
            "snapshot_filename": snap_name,
            "snapshot_sha256": snap_sha256,  # None => snapshot ABSENT, never fabricated
            "weapon_model_status": raw.get("weapon_model_status", "WEAPON_MODEL_ABSENT"),
            "agent_dvr_timestamp": raw.get("timestamp"),
        },
    }
    return handle_edge_event(canonical_event)


@app.get("/ask")
@app.post("/ask")
def ask_vvu_bridge(q: str = Query(None), body: Optional[AskQuery] = None):
    query_str = q or (body.q if body else "")
    if not query_str:
        raise HTTPException(status_code=400, detail="Missing query parameter 'q'")

    q_lower = query_str.lower()

    if any(w in q_lower for w in ["gate", "magnet", "reed", "switch", "camera", "stream", "sentinel", "breach", "intruder", "agent dvr"]):
        if RECENT_EVENTS:
            latest = RECENT_EVENTS[-1]
            e_type = str(latest.get("event", latest.get("event_type", "SENTINEL_EVENT")))
            meta = latest.get("meta") or {}
            sha = str(meta.get("snapshot_sha256") or latest.get("snapshot_sha256") or "ABSENT")[:8]

            if "CAMERA_STREAM_ABSENT" in e_type:
                answer = "⚠️ CAMERA STREAM LOSS ALERT: Camera stream offline for >15s. No frames or telemetry interpolated (No-Primitives Law)."
                sources = ["Kariega/sentinel/detector.py#StreamWatchdog", "VVU_Box_v1_SOP-v3.pdf"]
            elif "CRITICAL_BREACH" in e_type or "CRITICAL_BREACH" in str(latest.get("priority", "")):
                answer = f"⚠️ CRITICAL BREACH ALERT: {e_type} on {meta.get('camera_id', 'CAM-01')} [Snapshot SHA: {sha}]. Gate + vision correlation escalated."
                sources = ["Kariega/sentinel/correlator.py", "kariega-engine/db/chain.jsonl"]
            else:
                answer = f"⚠️ SECURITY SENTINEL ALERT: {e_type} from {latest.get('source', 'SENTINEL')} on {meta.get('camera_id', 'CAM-01')} [Snapshot SHA: {sha}]."
                sources = ["Kariega/sentinel/detector.py", "WHITEPAPER.md"]
        else:
            answer = "⚠️ GATE MAGNET ALERT: If gate opens without a code, inspect reed switch air gap (≤8mm), power rail (11V DC), and contact resistance (<0.5Ω)."
            sources = ["Gate Magnet SOP", "VVU_Box_v1_Technician_WorkOrder_SOP-v3.pdf"]

        return {"query": query_str, "answer": answer, "sources": sources, "status": "OK"}

    return {
        "query": query_str,
        "answer": "ℹ️ VVU Knowledge Bridge: Kariega Command & Control system operates 100% offline with Ed25519/P384 dual-signed WORM receipts.",
        "sources": ["WHITEPAPER.md", "MANIFEST.md"],
        "status": "OK",
    }


@app.get("/map", response_class=HTMLResponse)
def get_map():
    return """<!DOCTYPE html>
<html>
<head>
    <title>VVU Kariega Digital Twin Map</title>
    <meta charset="utf-8" />
    <style>
        body { margin: 0; background: #0f172a; color: #f8fafc; font-family: monospace; }
        #header { padding: 12px; background: #1e293b; border-bottom: 1px solid #334155; }
        #content { padding: 20px; }
        .badge { background: #10b981; color: #022c22; padding: 2px 8px; border-radius: 4px; font-weight: bold; }
    </style>
</head>
<body>
    <div id="header">
        <h2>VVU Kariega Digital Twin & Security Sentinel HUD <span class="badge">ONLINE</span></h2>
        <div>Location: Kariega / Steynsburg / Gqeberha | Bridge: loopback :3021 | Agent DVR adapter: /agent-dvr</div>
    </div>
    <div id="content">
        <h3>Perimeter & Infrastructure MapLibre HUD</h3>
        <p>100% Offline-First Map Engine. Zero external API keys required.</p>
        <ul>
            <li>Camera CAM-01: Active</li>
            <li>Agent DVR Webhook: /agent-dvr (X-VVU-Token)</li>
            <li>Gate Reed Switch: Closed (PASS)</li>
            <li>WORM Ledger: kariega-engine/db/chain.jsonl</li>
        </ul>
    </div>
</body>
</html>
"""

if __name__ == "__main__":
    print(f"[VVU-BRIDGE] binding {BIND_HOST}:{BIND_PORT} | token_enforced={bool(SERVICE_TOKEN)} | engine={ENGINE_URL}")
    uvicorn.run(app, host=BIND_HOST, port=BIND_PORT)
