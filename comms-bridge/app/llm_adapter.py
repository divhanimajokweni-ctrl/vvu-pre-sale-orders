"""
VVU LLM Adapter & Fail-Closed WhatsApp Prompt Formatter
Target Model: Local 1.5B SLM (Qwen2.5-1.5B / Ollama / llama.cpp) in ~4GB VRAM
Fail-Closed: Always returns a safe, grounded 1-sentence alert with sources.

Latency honesty: this module reports its OWN latency (llm_ms) separately from
retrieval latency (retrieval_ms, measured in main.py). Never claim LLM speed
when only the deterministic fallback ran.
"""

import os
import time
import httpx
from typing import Any, Dict, List

LLM_ENDPOINT = os.environ.get("LLM_ENDPOINT", "http://localhost:11434/api/generate")
MODEL_NAME = os.environ.get("LLM_MODEL", "qwen2.5:1.5b")
# Real 1.5B via Ollama: 800ms - 3s. Give it room but never block the edge.
LLM_TIMEOUT_S = float(os.environ.get("LLM_TIMEOUT_S", "3.0"))


def _normalize_chunks(context_chunks: Any) -> List[Dict[str, Any]]:
    """
    Coerce any retrieval result shape into a list of chunk dicts. NEVER raises.
    Handles: list-of-dicts, single dict, list-of-strings, None, anything else.
    """
    if context_chunks is None:
        return []
    if isinstance(context_chunks, dict):
        # A single chunk dict slipped through (the classic caller bug) — wrap it.
        return [context_chunks]
    if isinstance(context_chunks, (list, tuple)):
        return [c for c in context_chunks if isinstance(c, (dict, str))]
    return []


def _extract_snippet(context_chunks: Any, limit: int = 110) -> str:
    """
    Safely pull the first content snippet out of the retrieval chunks.
    Robust against: empty list, dict-instead-of-list, plain strings,
    missing/None 'content' keys. NEVER raises.
    """
    chunks = _normalize_chunks(context_chunks)
    if not chunks:
        return "Refer to the VVU technical manual."
    first = chunks[0]
    if isinstance(first, dict):
        content = str(first.get("content") or "")
    elif isinstance(first, str):
        content = first
    else:
        content = ""
    content = " ".join(content.split())  # collapse newlines/whitespace
    if len(content) > limit:
        content = content[: limit - 3].rstrip() + "..."
    return content or "Refer to the VVU technical manual."


def _sources_str(context_chunks: Any) -> str:
    """Deduplicated, order-stable source list; NEVER raises."""
    seen: List[str] = []
    for c in _normalize_chunks(context_chunks):
        if isinstance(c, dict):
            src = str(c.get("source") or "").strip()
            if src and src not in seen:
                seen.append(src)
        elif isinstance(c, str) and c not in seen:
            seen.append(c)
    return ", ".join(seen) or "VVU Field SOP"


def format_whatsapp_response(query: str, context_chunks: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Format 1-sentence WhatsApp alert with sources, handling offline/missing LLM
    gracefully. Returns a structured result:

        {
            "message": str,        # the WhatsApp-safe answer
            "llm_used": bool,     # True only if the SLM actually answered
            "llm_ms": float,      # time spent inside the SLM call (0.0 if unused)
        }
    """
    q = str(query or "").lower()

    # Check if query is about gate magnet / security switch
    is_gate_alert = any(
        w in q for w in ["gate", "magnet", "reed", "switch", "open", "door", "lock", "fail"]
    )

    sources_str = _sources_str(context_chunks)
    chunks = _normalize_chunks(context_chunks)

    # Deterministic offline generator (Fail-Closed Safety Guarantee)
    if is_gate_alert:
        return {
            "message": (
                f"\u26a0\ufe0f Gate Magnet Alert: Inspect reed switch air gap (\u22648mm), "
                f"verify 11.0V DC power rail, and test contact continuity (<0.5\u03a9). "
                f"[Sources: {sources_str}]"
            ),
            "llm_used": False,
            "llm_ms": 0.0,
        }

    # Generic grounded response template (safe fallback, no crash on shape)
    snippet = _extract_snippet(context_chunks)
    fallback_msg = f"\u2139\ufe0f VVU Info: {snippet} [Sources: {sources_str}]"

    # Attempt local 1.5B model call if endpoint is available (timed, reported)
    llm_ms = 0.0
    llm_used = False
    try:
        prompt = (
            f"You are VVU WhatsApp Assistant. Answer in EXACTLY 1 concise sentence with a safety emoji.\n"
            f"Context: {[c.get('content', '') if isinstance(c, dict) else str(c) for c in chunks]}\n"
            f"Question: {query}\n"
            f"Constraint: Never invent prices or PINs. Keep under 140 characters."
        )
        payload = {
            "model": MODEL_NAME,
            "prompt": prompt,
            "stream": False,
            "options": {"temperature": 0.1, "max_tokens": 60},
        }

        t0 = time.perf_counter()
        with httpx.Client(timeout=LLM_TIMEOUT_S) as client:
            resp = client.post(LLM_ENDPOINT, json=payload)
        llm_ms = round((time.perf_counter() - t0) * 1000, 2)

        if resp.status_code == 200:
            data = resp.json()
            text = str(data.get("response", "")).strip().replace("\n", " ")
            if len(text) > 5:
                llm_used = True
                return {
                    "message": f"\u26a0\ufe0f {text} [Sources: {sources_str}]",
                    "llm_used": llm_used,
                    "llm_ms": llm_ms,
                }
    except Exception:
        pass  # Fall back to safe deterministic output — never crash, never block

    return {"message": fallback_msg, "llm_used": llm_used, "llm_ms": llm_ms}


if __name__ == "__main__":
    dummy_chunks = [
        {"source": "VVU Field SOP", "content": "Check reed switch air gap <=8mm and verify 11V DC power supply."}
    ]
    print("gate query  ->", format_whatsapp_response("gate magnet failed", dummy_chunks))
    print("info query  ->", format_whatsapp_response("what is the warranty period", dummy_chunks))
    print("empty list  ->", format_whatsapp_response("warranty", []))
    print("dict shape  ->", format_whatsapp_response("warranty", {"content": "oops"}))  # wrong shape: must NOT crash
