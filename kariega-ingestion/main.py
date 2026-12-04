#!/usr/bin/env python3
"""
VVU House Architecture - Kariega Ingestion Service (:3013)
File: kariega-ingestion/main.py

Honest boundary service receiving edge/sentinel events and forwarding
valid payloads to kariega-engine :3012 for WORM chain commitment.

Rev 3 hardening (Engineering Audit Part 2, Finding #4):
  - Loopback lock: binds 127.0.0.1 by default (VVU_BIND_HOST to override).
  - X-VVU-Token shared secret required on POSTs when configured
    (VVU_INGESTION_TOKEN or VVU_SERVICE_TOKEN). The token is forwarded
    to kariega-engine so the whole loopback chain is authenticated.
"""

import os
from typing import Any, Dict

import requests
import uvicorn
from fastapi import FastAPI, Header, HTTPException, Request

BIND_HOST = os.getenv("VVU_BIND_HOST", "127.0.0.1")
BIND_PORT = int(os.getenv("VVU_PORT", "3013"))
SERVICE_TOKEN = os.getenv("VVU_INGESTION_TOKEN") or os.getenv("VVU_SERVICE_TOKEN") or ""
ENGINE_URL = os.getenv("ENGINE_URL", "http://127.0.0.1:3012/api/worm/append")

app = FastAPI(title="VVU Kariega Ingestion Service", version="3.0.0")


def verify_local_token(x_vvu_token) -> None:
    if SERVICE_TOKEN and x_vvu_token != SERVICE_TOKEN:
        raise HTTPException(status_code=401, detail="UNAUTHORIZED_INGESTION_TOKEN")


@app.get("/health")
def health():
    return {
        "status": "OK",
        "service": "kariega-ingestion",
        "port": BIND_PORT,
        "bind_host": BIND_HOST,
        "token_enforced": bool(SERVICE_TOKEN),
    }


@app.post("/api/ingest")
async def ingest_event(
    request: Request,
    x_vvu_token: str = Header(default=None, alias="X-VVU-Token"),
):
    verify_local_token(x_vvu_token)
    try:
        payload: Dict[str, Any] = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="INVALID_JSON_BODY")
    if not isinstance(payload, dict) or not payload:
        raise HTTPException(status_code=400, detail="EMPTY_OR_NON_OBJECT_PAYLOAD")

    headers = {"X-VVU-Token": SERVICE_TOKEN} if SERVICE_TOKEN else {}
    try:
        resp = requests.post(ENGINE_URL, json=payload, headers=headers, timeout=2.0)
        if resp.status_code == 200:
            return resp.json()
        return {"status": "FORWARDED", "engine_code": resp.status_code, "detail": resp.text[:200]}
    except Exception as e:
        return {"status": "INGESTED_LOCAL_ONLY", "note": str(e)}


if __name__ == "__main__":
    print(f"[KARIEGA-INGESTION] binding {BIND_HOST}:{BIND_PORT} | token_enforced={bool(SERVICE_TOKEN)}")
    uvicorn.run(app, host=BIND_HOST, port=BIND_PORT)
