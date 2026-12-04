"""
VVU Knowledge Indexer & Hybrid Search Engine (SQLite FTS5 + Kiwix/OSM Hook)
Lightweight, fast, fail-closed.
"""

import os
import sqlite3
import re
from typing import List, Dict, Any
import httpx

APP_DIR = os.path.dirname(os.path.abspath(__file__))
# Portable DB path (fixes the external Studio hardcoded /workspace/scratch path):
# the generated index lives at the bridge root, overridable via VVU_DB.
DB_PATH = os.environ.get("VVU_DB", os.path.abspath(os.path.join(APP_DIR, "..", "vvu_knowledge.db")))
DOCS_DIR = os.path.join(APP_DIR, "docs")
KIWIX_ENDPOINT = os.environ.get("KIWIX_ENDPOINT", "http://localhost:8080/search")

def init_db():
    """Initialize SQLite FTS5 database for high-speed full-text search."""
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    cursor.execute("""
        CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(
            doc_id,
            doc_title,
            section_title,
            content,
            tags
        );
    """)
    conn.commit()
    conn.close()

def build_index() -> int:
    """Read all markdown docs in DOCS_DIR and index sections into SQLite FTS5."""
    init_db()
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # Clear existing index
    cursor.execute("DELETE FROM knowledge_fts;")
    
    total_chunks = 0
    if not os.path.exists(DOCS_DIR):
        conn.close()
        return 0

    for filename in os.listdir(DOCS_DIR):
        if not filename.endswith(".md"):
            continue
        
        filepath = os.path.join(DOCS_DIR, filename)
        with open(filepath, "r", encoding="utf-8") as f:
            text = f.read()

        doc_title = filename.replace(".md", "").replace("_", " ").title()
        
        # Section chunking based on markdown headers
        sections = re.split(r'\n(?=#{1,3}\s)', text)
        for sec in sections:
            sec_str = sec.strip()
            if not sec_str:
                continue
            
            lines = sec_str.split("\n")
            header = lines[0].lstrip("#").strip() if lines[0].startswith("#") else "General Overview"
            content = "\n".join(lines[1:]).strip() if len(lines) > 1 else lines[0]
            
            if len(content) < 15:
                continue
                
            cursor.execute("""
                INSERT INTO knowledge_fts (doc_id, doc_title, section_title, content, tags)
                VALUES (?, ?, ?, ?, ?);
            """, (filename, doc_title, header, content, "vvu_doc"))
            total_chunks += 1

    conn.commit()
    conn.close()
    return total_chunks

def search_vvu_docs(query: str, limit: int = 3) -> List[Dict[str, Any]]:
    """Search local FTS5 database for relevant text chunks."""
    if not os.path.exists(DB_PATH):
        build_index()
        
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # Clean query for FTS5 syntax
    clean_q = re.sub(r'[^\w\s]', '', query).strip()
    if not clean_q:
        clean_q = "gate magnet"
        
    terms = clean_q.split()
    fts_query = " OR ".join([f"{term}*" for term in terms])
    
    try:
        cursor.execute("""
            SELECT doc_title, section_title, content
            FROM knowledge_fts
            WHERE knowledge_fts MATCH ?
            ORDER BY rank
            LIMIT ?;
        """, (fts_query, limit))
        results = cursor.fetchall()
    except Exception:
        results = []
        
    conn.close()
    
    chunks = []
    for doc_title, section_title, content in results:
        chunks.append({
            "source": f"{doc_title} ({section_title})",
            "content": content[:400]
        })
        
    # Fail-closed fallback if no FTS match found
    if not chunks:
        chunks.append({
            "source": "VVU Field SOP (Gate Security)",
            "content": "⚠️ GATE MAGNET ALERT: Check reed switch air gap (<=8mm), verify 12V DC power supply, test reed contact continuity (<0.5 ohm), and inspect for magnet misalignment."
        })
        
    return chunks

def query_kiwix_fallback(query: str) -> List[Dict[str, Any]]:
    """Query Kiwix ZIM HTTP endpoint if available locally, fail gracefully if down."""
    try:
        with httpx.Client(timeout=0.5) as client:
            res = client.get(KIWIX_ENDPOINT, params={"q": query})
            if res.status_code == 200:
                # Mock structure or actual Kiwix HTML/JSON response
                return [{"source": "Kiwix ZIM Archive", "content": "Kiwix offline knowledge article snippet."}]
    except Exception:
        pass
    return []

def retrieve_context(query: str) -> List[Dict[str, Any]]:
    """Unified retrieval: VVU local docs first, then Kiwix fallback."""
    docs_chunks = search_vvu_docs(query, limit=3)
    kiwix_chunks = query_kiwix_fallback(query)
    
    combined = docs_chunks + kiwix_chunks
    return combined[:3]

if __name__ == "__main__":
    count = build_index()
    print(f"Indexed {count} chunks into SQLite FTS5 database at {DB_PATH}")
    res = search_vvu_docs("gate magnet failed")
    print("Test Search Result:", res)
