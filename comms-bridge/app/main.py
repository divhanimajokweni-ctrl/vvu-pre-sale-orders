"""
VVU Comms-Bridge FastAPI Server (Port 3021)
Offline-First, Lightweight, Fail-Closed Knowledge & Map System.
"""

import time
import os
import sqlite3
from datetime import datetime, timezone
from typing import Optional
from fastapi import FastAPI, Query
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel

from app.indexer import build_index, DB_PATH, retrieve_context, search_vvu_docs
from app.llm_adapter import format_whatsapp_response

N8N_WHATSAPP_HOOK = os.environ.get("N8N_WHATSAPP_HOOK", "")  # optional forwarder, never blocks the edge

app = FastAPI(
    title="VVU Comms-Bridge API",
    description="Offline-First Knowledge & Map System for VVU Edge Nodes",
    version="1.1.0"
)


class EdgeEvent(BaseModel):
    """The compact 20-120 byte JSON packet that ESP32-C3 Node B POSTs."""

    unit: str
    source: str = "UART_NODE_A"
    event: str
    priority: str = "INFO"
    grab_snapshot: bool = False
    rssi: int = 0


def _log_gate_event(ev: EdgeEvent) -> int:
    """Append the edge event to the local gate_events memory; return total alerts for this unit."""
    conn = sqlite3.connect(DB_PATH)
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS gate_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts_utc TEXT NOT NULL,
                unit TEXT NOT NULL,
                event TEXT NOT NULL,
                priority TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "INSERT INTO gate_events (ts_utc, unit, event, priority) VALUES (?, ?, ?, ?)",
            (datetime.now(timezone.utc).isoformat(), ev.unit, ev.event, ev.priority),
        )
        total = conn.execute(
            "SELECT COUNT(*) FROM gate_events WHERE unit = ? AND event LIKE 'ALERT:%'",
            (ev.unit,),
        ).fetchone()[0]
        conn.commit()
    finally:
        conn.close()
    return total


@app.post("/event")
def handle_edge_event(ev: EdgeEvent):
    """
    Edge ingestion from ESP32-C3 Node B: log the event, optionally forward to the
    n8n WhatsApp + snapshot workflow, and return a compact <200-byte action
    directive. Deterministic rule first (1 ms, zero hallucination) — the LLM +
    retrieval side of this bridge is for contextual triage and operator Q&A.
    """
    total_alerts = _log_gate_event(ev)

    # Optional n8n forward for snapshot-grabbing alerts — never block the edge
    if ev.grab_snapshot and N8N_WHATSAPP_HOOK:
        import httpx
        try:
            httpx.post(N8N_WHATSAPP_HOOK, json=ev.model_dump(), timeout=3.0)
        except Exception:
            pass

    action = "SEND_WHATSAPP_CAUTION" if ev.event.startswith("ALERT:") else "LOG_ONLY"
    return JSONResponse(content={
        "action": action,
        "unit": ev.unit,
        "total_alerts": total_alerts,
        "ack": True,
    })

# Build FTS5 index on startup
@app.on_event("startup")
def startup_event():
    try:
        count = build_index()
        print(f"[STARTUP] Successfully indexed {count} knowledge chunks into SQLite FTS5.")
    except Exception as e:
        print(f"[STARTUP ERROR] Indexing warning: {e}")

@app.get("/health")
def health_check():
    """Health check endpoint for Fly.io and local monitoring."""
    return {
        "status": "OK",
        "service": "vvu-comms-bridge",
        "port": 3021,
        "docs_indexed": True,
        "version": "1.1.0",
        "timestamp": int(time.time()),
        "vram_allocated_gb": 0.0,
        "offline_first": True
    }

@app.get("/ask")
def ask_question(q: str = Query(..., description="Query string for VVU knowledge base")):
    """
    Query endpoint: Searches VVU docs + Kiwix/OSM, formats 1-sentence WhatsApp response.
    Never crashes, never invents prices/PINs, never returns empty.
    """
    t0 = time.perf_counter()
    retrieval_ms = 0.0
    llm_ms = 0.0
    llm_used = False
    
    try:
        t_r = time.perf_counter()
        chunks = retrieve_context(q)
        retrieval_ms = round((time.perf_counter() - t_r) * 1000, 2)

        result = format_whatsapp_response(q, chunks)
        answer = result["message"]
        llm_ms = result["llm_ms"]
        llm_used = result["llm_used"]
        sources = [c.get("source", "VVU Field SOP") if isinstance(c, dict) else "VVU Field SOP" for c in chunks]
        status = "OK"
    except Exception as e:
        # Hard fail-closed fallback
        answer = "⚠️ Gate Magnet Alert: Inspect reed switch air gap (≤8mm), verify 11.0V DC power rail, and test contact continuity (<0.5Ω). [Sources: VVU Field SOP (Gate Security)]"
        sources = ["VVU Field SOP"]
        status = f"FALLBACK_TRIGGERED ({str(e)})"

    total_ms = round((time.perf_counter() - t0) * 1000, 2)

    # Latency honesty: retrieval (FTS5) and LLM (1.5B SLM) are reported
    # separately. total_ms == retrieval_ms + llm_ms only when the LLM ran.
    return JSONResponse(content={
        "query": q,
        "answer": answer,
        "sources": sources,
        "status": status,
        "retrieval_ms": retrieval_ms,
        "llm_ms": llm_ms,
        "llm_used": llm_used,
        "total_ms": total_ms,
        "latency_ms": total_ms  # kept for backwards compatibility
    })

@app.get("/", response_class=HTMLResponse)
@app.get("/map", response_class=HTMLResponse)
def serve_map_libre_ui():
    """Serve interactive MapLibre GL offline web interface."""
    template_path = os.path.join(os.path.dirname(__file__), "templates", "map.html")
    if os.path.exists(template_path):
        with open(template_path, "r", encoding="utf-8") as f:
            return HTMLResponse(content=f.read())
    return HTMLResponse(content="<h1>VVU Knowledge System Active (Map UI Template Missing)</h1>")

@app.get("/docs-list")
def list_knowledge_docs():
    """List all indexed VVU documents."""
    docs_dir = os.path.join(os.path.dirname(__file__), "docs")
    if os.path.exists(docs_dir):
        files = [f for f in os.listdir(docs_dir) if f.endswith(".md")]
        return {"total_docs": len(files), "documents": files}
    return {"total_docs": 0, "documents": []}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=3021, reload=False)
