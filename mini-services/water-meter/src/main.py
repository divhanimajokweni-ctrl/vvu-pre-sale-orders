"""PHASE 3 WATER METER SLICE — FastAPI service (:8010).

Endpoints:
  POST /ingest/reading        signed device telemetry -> finding
  GET  /findings              list findings w/ provenance
  GET  /findings/{id}         single finding
  POST /findings/{id}/retest  independent retester (fresh device reading)
  POST /findings/{id}/commit  chain-eligibility gate -> ledger append
  GET  /chain/head            signed head
  GET  /chain/export          full ledger (outsider verification)
  GET  /chain/verify          server-side self-verification
  GET  /health                honest status
  POST /admin/device          register a device (test harness / provisioning)
"""

from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from canonical import self_test as canonical_self_test  # noqa: E402
import pipeline  # noqa: E402
import store  # noqa: E402

app = FastAPI(title="VVU Water Meter Slice — Phase 3", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"],
                   allow_headers=["*"])

_conn = None


def conn():
    global _conn
    if _conn is None:
        _conn = store.init()
    return _conn


@app.on_event("startup")
def _startup():
    canonical_self_test()
    conn()


@app.get("/health")
def health():
    ok, detail = store.verify_chain(conn())
    return {"ok": ok, "service": "water-meter-slice", "phase": "3",
            "chain": detail, "schema": "finding-0.1.0"}


@app.post("/ingest/reading")
async def ingest_reading(request: Request):
    body = await request.json()
    sig = request.headers.get("X-Signature", "")
    try:
        finding = pipeline.ingest(conn(), body, sig)
    except pipeline.Reject as r:
        raise HTTPException(r.code, r.reason)
    return {"finding_id": finding["finding_id"], "status": finding["status"],
            "cross_check": finding["provenance"]["cross_check"]}


@app.get("/findings")
def list_findings(status: str | None = None, limit: int = 50):
    q = "SELECT finding_id, status, created_at, committed_at FROM findings"
    args: tuple = ()
    if status:
        q += " WHERE status=?"
        args = (status,)
    q += " ORDER BY created_at DESC LIMIT ?"
    rows = conn().execute(q, args + (limit,)).fetchall()
    return [dict(r) for r in rows]


@app.get("/findings/{finding_id}")
def get_finding(finding_id: str):
    row = conn().execute("SELECT * FROM findings WHERE finding_id=?",
                         (finding_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "FINDING_NOT_FOUND")
    return {"finding_id": row["finding_id"], "status": row["status"],
            "committed_at": row["committed_at"],
            "finding": json.loads(row["data"])}


@app.post("/findings/{finding_id}/retest")
async def retest_finding(finding_id: str, request: Request):
    body = await request.json()
    sig = request.headers.get("X-Signature", "")
    # the retest reading must itself pass signature verification
    dev = conn().execute("SELECT * FROM devices WHERE device_id=?",
                         (body.get("device_id", ""),)).fetchone()
    from crypto import verify_payload
    if dev is None or not verify_payload(dev["public_key"], body, sig):
        store.record_rejection(conn(), body.get("device_id"), "RETEST_SIG_INVALID",
                               {"body": body, "sig": sig})
        raise HTTPException(401, "SIG_INVALID")
    try:
        return pipeline.retest(conn(), finding_id, body)
    except pipeline.Reject as r:
        raise HTTPException(r.code, r.reason)


@app.post("/findings/{finding_id}/commit")
def commit_finding(finding_id: str):
    row = conn().execute("SELECT * FROM findings WHERE finding_id=?",
                         (finding_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "FINDING_NOT_FOUND")
    finding = json.loads(row["data"])
    finding["status"] = row["status"]
    eligible, reason = pipeline.chain_eligible(conn(), finding)
    if not eligible:
        raise HTTPException(403, f"CHAIN_INELIGIBLE {reason}")
    result = store.append_entry(conn(), finding)
    return {"ok": True, **result}


@app.get("/chain/head")
def chain_head():
    row = conn().execute("SELECT * FROM chain_head WHERE chain_id='main'").fetchone()
    return dict(row)


@app.get("/chain/export")
def chain_export():
    rows = conn().execute(
        "SELECT * FROM ledger_entries WHERE chain_id='main' ORDER BY seq").fetchall()
    head = conn().execute("SELECT * FROM chain_head WHERE chain_id='main'").fetchone()
    return {"head": dict(head), "entries": [dict(r) for r in rows]}


@app.get("/chain/verify")
def chain_verify():
    ok, detail = store.verify_chain(conn())
    return {"ok": ok, "detail": detail}


@app.post("/admin/device")
async def register_device(request: Request):
    """Provisioning endpoint (two-person ceremony in production)."""
    body = await request.json()
    store.register_device(conn(), body["device_id"], body["key_id"],
                          body["public_key_pem"], body["fw_hash"],
                          float(body.get("tank_area_m2", 1.0)))
    return {"ok": True, "device_id": body["device_id"]}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8010, log_level="warning")
