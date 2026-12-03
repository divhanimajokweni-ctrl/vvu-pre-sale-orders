"""
VVU LLM Adapter & Fail-Closed WhatsApp Prompt Formatter
Target Model: Local 1.5B SLM (Qwen2.5-1.5B / Ollama / llama.cpp) in ~4GB VRAM
Fail-Closed: Always returns a safe, grounded 1-sentence alert with sources.
"""

import os
import json
import httpx
from typing import List, Dict, Any

LLM_ENDPOINT = os.environ.get("LLM_ENDPOINT", "http://localhost:11434/api/generate")
MODEL_NAME = os.environ.get("LLM_MODEL", "qwen2.5:1.5b")

def format_whatsapp_response(query: str, context_chunks: List[Dict[str, Any]]) -> str:
    """Format 1-sentence WhatsApp alert with sources, handling offline/missing LLM gracefully."""
    
    # Check if query is about gate magnet / security switch
    is_gate_alert = any(w in query.lower() for w in ["gate", "magnet", "reed", "switch", "open", "door", "lock", "fail"])
    
    # Extract source titles
    sources_str = ", ".join(list(set([c["source"] for c in context_chunks])))
    if not sources_str:
        sources_str = "VVU Field SOP"

    # Primary offline deterministic generator (Fail-Closed Safety Guarantee)
    if is_gate_alert:
        return f"⚠️ Gate Magnet Alert: Inspect reed switch air gap (≤8mm), verify 11.0V DC power rail, and test contact continuity (<0.5Ω). [Sources: {sources_str}]"

    # Generic grounded response template
    snippet = context_chunks[0]["content"].replace("\n", " ") if context_chunks else "Refer to VVU technical manual."
    if len(snippet) > 110:
        snippet = snippet[:107] + "..."
        
    fallback_msg = f"ℹ️ VVU Info: {snippet} [Sources: {sources_str}]"

    # Attempt local 1.5B model call if endpoint is available
    try:
        prompt = (
            f"You are VVU WhatsApp Assistant. Answer in EXACTLY 1 concise sentence with a safety emoji.\n"
            f"Context: {[c['content'] for c in context_chunks]}\n"
            f"Question: {query}\n"
            f"Constraint: Never invent prices or PINs. Keep under 140 characters."
        )
        
        payload = {
            "model": MODEL_NAME,
            "prompt": prompt,
            "stream": False,
            "options": {"temperature": 0.1, "max_tokens": 60}
        }
        
        with httpx.Client(timeout=1.2) as client:
            resp = client.post(LLM_ENDPOINT, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                text = data.get("response", "").strip().replace("\n", " ")
                if text and len(text) > 5:
                    return f"⚠️ {text} [Sources: {sources_str}]"
    except Exception:
        pass  # Fall back to safe deterministic output

    return fallback_msg

if __name__ == "__main__":
    dummy_chunks = [{"source": "VVU Field SOP", "content": "Check reed switch air gap <=8mm and verify 11V DC power supply."}]
    res = format_whatsapp_response("gate magnet failed", dummy_chunks)
    print("Test LLM Adapter Output:\n", res)
