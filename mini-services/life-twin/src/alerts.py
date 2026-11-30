"""LIFE TWIN ALERTS — Phase 1 leak alerts with manual phone-photo proof.

Rule (Phase 1, no CAM): when the Twin score > 0.62, create alert
LEAK_SUSPECTED with photo_proof=PENDING_MANUAL, photo_source=phone_manual.
Alert creation NEVER waits for or fails on a camera.

POST /api/alerts/{alert_id}/photo accepts a phone JPG and updates the alert
to photo_proof=MANUAL_PHONE_PHOTO, recording file path + timestamp + uploader.

Store: JSON file (data/alerts.json) — the Twin server is the source of truth.
Photos: data/photos/ on disk, referenced by path from the alert.
"""

from __future__ import annotations

import json
import os
import re
import time
import uuid

ALERT_THRESHOLD = 0.62
_DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
_PHOTOS_DIR = os.path.join(_DATA_DIR, "photos")
_ALERTS_PATH = os.path.join(_DATA_DIR, "alerts.json")

_SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{4,64}$")


def _load() -> dict:
    if os.path.exists(_ALERTS_PATH):
        with open(_ALERTS_PATH) as f:
            return json.load(f)
    return {"alerts": []}


def _save(store: dict) -> None:
    os.makedirs(_DATA_DIR, exist_ok=True)
    tmp = _ALERTS_PATH + ".tmp"
    with open(tmp, "w") as f:
        json.dump(store, f, indent=2)
    os.replace(tmp, _ALERTS_PATH)


def maybe_create_alert(score: float | None, context: dict) -> dict | None:
    """Called by the Twin when a window is scored. Creates LEAK_SUSPECTED if
    score > 0.62 AND no open alert exists for the same fault window.
    Never raises — alerting must not break telemetry."""
    if score is None or score <= ALERT_THRESHOLD:
        return None
    store = _load()
    # dedup: one open alert per fault signature (fault type + node + hour)
    sig = f'{context.get("faultType")}:{context.get("nodeId", "-")}:{int(time.time()) // 3600}'
    for a in store["alerts"]:
        if a.get("_sig") == sig and a["status"] == "OPEN":
            return a
    alert = {
        "alert_id": f"ALT-{uuid.uuid4().hex[:10]}",
        "type": "LEAK_SUSPECTED",
        "status": "OPEN",
        "score": round(float(score), 3),
        "threshold": ALERT_THRESHOLD,
        "context": context,
        "photo_proof": "PENDING_MANUAL",
        "photo_source": "phone_manual",
        "photo": None,
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "note": "Photo: Manual phone photo — CAM auto-burst coming in Phase 2",
    }
    alert["_sig"] = sig
    store["alerts"].append(alert)
    _save(store)
    return alert


def list_alerts() -> list[dict]:
    return [{k: v for k, v in a.items() if k != "_sig"}
            for a in _load()["alerts"]]


def get_alert(alert_id: str) -> dict | None:
    for a in _load()["alerts"]:
        if a["alert_id"] == alert_id:
            return {k: v for k, v in a.items() if k != "_sig"}
    return None


def attach_photo(alert_id: str, jpg_bytes: bytes, uploaded_by: str) -> dict:
    """Store the phone photo and update the alert. Returns the updated alert.
    Raises ValueError on bad input (caller maps to 4xx)."""
    if not _SAFE_ID.match(alert_id or ""):
        raise ValueError("BAD_ALERT_ID")
    if not jpg_bytes:
        raise ValueError("EMPTY_FILE")
    if not jpg_bytes.startswith(b"\xff\xd8"):  # JPEG magic
        raise ValueError("NOT_A_JPEG")

    store = _load()
    alert = next((a for a in store["alerts"] if a["alert_id"] == alert_id), None)
    if alert is None:
        raise LookupError("ALERT_NOT_FOUND")

    os.makedirs(_PHOTOS_DIR, exist_ok=True)
    fname = f"{alert_id}-{uuid.uuid4().hex[:6]}.jpg"
    path = os.path.join(_PHOTOS_DIR, fname)
    with open(path, "wb") as f:
        f.write(jpg_bytes)

    alert["photo_proof"] = "MANUAL_PHONE_PHOTO"
    alert["photo_source"] = "phone_manual"
    alert["photo"] = {
        "file_path": path,
        "size_bytes": len(jpg_bytes),
        "uploaded_by": uploaded_by or "unknown",
        "uploaded_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    _save(store)
    return {k: v for k, v in alert.items() if k != "_sig"}
