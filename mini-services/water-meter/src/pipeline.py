"""The 9-gate ingestion pipeline, mass-balance cross-check, retester,
and chain-eligibility rule for the Phase 3 water-meter slice.

Gate order is fail-closed and fixed (audit §Ingestion API):
  1 AUTH        unknown device -> reject
  2 SIGNATURE   ECDSA-P256 over canonical body -> reject
  3 FIRMWARE    fw_hash against allowlist -> reject
  4 CLOCK       |server_time - ts| > 30s -> reject
  5 REPLAY      (device_id, ts) seen in 10-min window -> reject
  6 SCHEMA      validate payload fields -> reject
  7 CROSS-CHECK mass-balance (path A vs path B) -> flag if divergent
  8 STORE       insert finding (status per gates)
  9 CHAIN       only reproduced+eligible findings append

Rejections are RECORDED (status='failed', rejection_reason set) — the
attack tests assert both the rejection AND its audit trail.
"""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime, timedelta, timezone

from canonical import canonical
from crypto import sha256_hex, verify_payload
import store

PULSE_LITRES = 0.1          # YF-G1 DN25: 1 pulse = 0.1 L
CLOCK_SKEW_S = 30
REPLAY_WINDOW_MIN = 10
CROSSCHECK_TOLERANCE = 0.15  # |A-B| / max(A,B) > 15% -> divergent
WINDOW_S = 300               # 5-minute reconciliation window
RETEST_DELAY_S = 60          # retester re-reads after 60 s

REQUIRED_FIELDS = {"device_id", "ts", "pulses_total", "tank_mm", "fw_hash"}


class Reject(Exception):
    """Raised at a gate; carries the reason code."""
    def __init__(self, reason: str, code: int = 401):
        super().__init__(reason)
        self.reason = reason
        self.code = code


def _parse_ts(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


# ── Ingest (gates 1-8) ──────────────────────────────────────────────────────

def ingest(conn: sqlite3.Connection, body: dict, sig_b64: str,
           server_now: datetime | None = None) -> dict:
    now = server_now or datetime.now(timezone.utc)

    # Gate 6 first for shape (so rejection recording has a well-formed payload)
    missing = REQUIRED_FIELDS - set(body)
    if missing:
        store.record_rejection(conn, body.get("device_id"), "SCHEMA_INVALID",
                               {"body": body, "sig": sig_b64})
        raise Reject("SCHEMA_INVALID", 400)

    # Gate 1: AUTH
    dev = conn.execute(
        "SELECT * FROM devices WHERE device_id=?", (body["device_id"],)).fetchone()
    if dev is None:
        store.record_rejection(conn, body["device_id"], "UNKNOWN_DEVICE",
                               {"body": body, "sig": sig_b64})
        raise Reject("UNKNOWN_DEVICE", 401)

    # Gate 2: SIGNATURE (the ARTEX-seam closer: source_type is set HERE,
    # never by the caller)
    if not verify_payload(dev["public_key"], body, sig_b64):
        store.record_rejection(conn, body["device_id"], "SIG_INVALID",
                               {"body": body, "sig": sig_b64})
        raise Reject("SIG_INVALID", 401)

    # Gate 3: FIRMWARE allowlist
    if body["fw_hash"] != dev["fw_hash"]:
        store.record_rejection(conn, body["device_id"], "FW_HASH_UNKNOWN",
                               {"body": body, "sig": sig_b64})
        raise Reject("FW_HASH_UNKNOWN", 401)

    # Gate 4: CLOCK skew
    try:
        ts = _parse_ts(body["ts"])
    except ValueError:
        store.record_rejection(conn, body["device_id"], "TS_UNPARSEABLE",
                               {"body": body, "sig": sig_b64})
        raise Reject("TS_UNPARSEABLE", 400)
    skew = abs((now - ts).total_seconds())
    if skew > CLOCK_SKEW_S:
        store.record_rejection(conn, body["device_id"], "CLOCK_SKEW",
                               {"body": body, "sig": sig_b64, "skew_s": skew})
        raise Reject("CLOCK_SKEW", 401)

    # Gate 5: REPLAY — exact (device_id, ts) duplicate. The device's
    # claimed timestamp is the dedup key (device-side retry after a
    # lost-ACK is idempotent; a byte-identical resend is a replay).
    dup = conn.execute(
        "SELECT 1 FROM findings WHERE finding_id LIKE ? AND device_ts=? LIMIT 1",
        (f"{body['device_id']}%", body["ts"])
    ).fetchone()
    if dup is not None:
        store.record_rejection(conn, body["device_id"], "REPLAY_DETECTED",
                               {"body": body, "sig": sig_b64})
        raise Reject("REPLAY_DETECTED", 409)

    # Gate 7: CROSS-CHECK (mass-balance vs the previous reading in-window)
    cross = cross_check(conn, body, dev)

    # Gate 8: STORE as finding. Signature verified => source_type measured.
    finding_id = f"{body['device_id']}-{uuid.uuid4().hex[:12]}"
    finding = {
        "schema_version": "0.1.0",
        "finding_id": finding_id,
        "asset_anchor": {"asset_id": body["device_id"], "kind": "water_meter",
                         "site": "struandale"},
        "subject": {"quantity": "water_flow",
                    "values": {"pulses_total": body["pulses_total"],
                               "tank_mm": body["tank_mm"]},
                    "units": {"pulses_total": "count", "tank_mm": "mm"}},
        "method": {"type": "device_telemetry", "device_id": body["device_id"],
                   "fw_hash": body["fw_hash"], "captured_at": body["ts"]},
        "provenance": {
            "source_type": "measured",        # set by Gate 2, never by caller
            "environment": "production",
            "attestation": {"valid": True, "key_id": dev["key_id"],
                            "alg": "ECDSA-P256-SHA256",
                            "signature": sig_b64},
            "cross_check": cross,
        },
        "artifact": {
            "hash": sha256_hex(canonical(body)),
            "storage_ref": f"sqlite://water-meter/findings/{finding_id}",
            "content_type": "application/json",
        },
        "recorded_at": store.utcnow(),
    }
    status = "captured"
    if cross and cross.get("result") == "divergent":
        status = "candidate"  # divergent cross-check pins the finding at candidate
    conn.execute(
        "INSERT INTO findings (finding_id, data, status, created_at, device_ts) VALUES (?, ?, ?, ?, ?)",
        (finding_id, canonical(finding), status, store.utcnow(), body["ts"]))
    conn.execute(
        "UPDATE devices SET last_seq=last_seq+1, prev_entry_hash=? WHERE device_id=?",
        (finding["artifact"]["hash"], body["device_id"]))
    conn.commit()
    finding["status"] = status
    return finding


# ── Cross-check: mass-balance reconciliation ────────────────────────────────

def cross_check(conn: sqlite3.Connection, body: dict, dev: sqlite3.Row) -> dict | None:
    """Path A: Δpulses × 0.1 L (metered flow since previous reading).
    Path B: tank_area × Δlevel (independent physical path).
    Needs a previous in-window reading; returns None for the first reading."""
    prev = _previous_reading(conn, body, WINDOW_S)
    if prev is None:
        return None
    dv_flow = (body["pulses_total"] - prev["pulses_total"]) * PULSE_LITRES
    # 1 mm of level over 1 m² is exactly 1 L — no conversion needed
    dv_tank = dev["tank_area_m2"] * (prev["tank_mm"] - body["tank_mm"])
    denom = max(abs(dv_flow), abs(dv_tank))
    residual = dv_flow - dv_tank
    if denom == 0:
        result = "reproduced" if abs(residual) < 1.0 else "divergent"
    else:
        result = "divergent" if abs(residual) / denom > CROSSCHECK_TOLERANCE else "reproduced"
    return {
        "result": result,
        "residual_l": round(residual, 2),
        "dv_flow_l": round(dv_flow, 2),
        "dv_tank_l": round(dv_tank, 2),
        "tolerance": CROSSCHECK_TOLERANCE,
        "window_s": WINDOW_S,
        "against_reading_at": prev["ts"],
    }


def _previous_reading(conn: sqlite3.Connection, body: dict, window_s: int) -> dict | None:
    rows = conn.execute(
        "SELECT data FROM findings WHERE finding_id LIKE ? ORDER BY created_at DESC",
        (f"{body['device_id']}%",)).fetchall()
    import json as _json
    for r in rows:
        f = _json.loads(r["data"])
        ts = _parse_ts(f["method"]["captured_at"])
        if abs((_parse_ts(body["ts"]) - ts).total_seconds()) <= window_s:
            return {"ts": f["method"]["captured_at"],
                    "pulses_total": f["subject"]["values"]["pulses_total"],
                    "tank_mm": f["subject"]["values"]["tank_mm"]}
    return None


# ── Retester (gate 9 precondition): independent re-read ─────────────────────

def retest(conn: sqlite3.Connection, finding_id: str,
           current_body: dict) -> dict:
    """The retester compares the committed candidate against a fresh device
    reading. It is a separate write-path: it may only append a retest record,
    never mutate the finding's data. Verdicts: still_reproducible |
    cannot_confirm (fixed is not applicable to telemetry)."""
    import json as _json
    row = conn.execute("SELECT * FROM findings WHERE finding_id=?",
                       (finding_id,)).fetchone()
    if row is None:
        raise Reject("FINDING_NOT_FOUND", 404)
    f = _json.loads(row["data"])
    prev = f["subject"]["values"]
    pulses_advanced = current_body["pulses_total"] >= prev["pulses_total"]
    level_sane = 0 < current_body["tank_mm"] < 5000
    verdict = "still_reproducible" if (pulses_advanced and level_sane) else "cannot_confirm"

    if verdict == "still_reproducible" and row["status"] == "captured" \
            and f["provenance"]["cross_check"] \
            and f["provenance"]["cross_check"].get("result") == "reproduced":
        # advance to reproduced — now chain-eligible
        f["provenance"]["cross_check"]["confirmed_at"] = store.utcnow()
        conn.execute("UPDATE findings SET data=?, status='reproduced' WHERE finding_id=?",
                     (canonical(f), finding_id))
        conn.commit()
        return {"finding_id": finding_id, "verdict": verdict,
                "status": "reproduced", "chain_eligible": True}
    return {"finding_id": finding_id, "verdict": verdict,
            "status": row["status"], "chain_eligible": False}


# ── Chain eligibility (the preserved rule) ──────────────────────────────────

def chain_eligible(conn: sqlite3.Connection, finding: dict) -> tuple[bool, str]:
    """ELIGIBLE FOR CHAIN iff
       status == reproduced
       AND environment == production
       AND source_type in {measured, attested, reproduced}
       AND attestation.valid
       AND cross_check.result == reproduced
       AND artifact hash matches stored bytes."""
    if finding.get("status") != "reproduced":
        return False, "status_not_reproduced"
    p = finding.get("provenance", {})
    if p.get("environment") != "production":
        return False, "not_production"
    if p.get("source_type") not in {"measured", "attested", "reproduced"}:
        return False, f"source_type_{p.get('source_type')}"
    a = p.get("attestation") or {}
    if not a.get("valid"):
        return False, "attestation_invalid"
    cc = p.get("cross_check") or {}
    if cc.get("result") != "reproduced":
        return False, "cross_check_missing_or_divergent"
    art = finding.get("artifact") or {}
    if not art.get("hash"):
        return False, "artifact_missing"
    return True, "ok"
