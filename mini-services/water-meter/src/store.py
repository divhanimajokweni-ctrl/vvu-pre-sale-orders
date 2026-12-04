"""SQLite WAL store for the water-meter slice.

Schema follows the audited Postgres design, ported to SQLite for the
single-node slice:

  chain_head      one row; last_seq / last_hash / signed_head
  ledger_entries  append-only; UNIQUE(chain_id, prev_hash) is the fork
                  safety net; triggers block UPDATE/DELETE (WORM)
  findings        mutable until committed_at, then frozen by trigger
  devices         registry: public key, fw_hash allowlist, last_seq, prev hash
  rejected        every rejected ingest is recorded (attackers get no
                  invisibility)
  anchors         Merkle anchor stubs (seq_from/seq_to/root/target)

Fork prevention (same three layers as the Postgres design):
  1. A process-wide threading lock serializes writers (advisory lock).
  2. BEGIN IMMEDIATE transactions (FOR UPDATE equivalent).
  3. UNIQUE(chain_id, prev_hash) — the safety net if 1 or 2 is bypassed.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from datetime import datetime, timezone

from canonical import canonical
from crypto import sha256_hex, sign_head

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "db", "water_meter.db")
GENESIS = "0" * 64

_write_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS chain_head (
    chain_id      TEXT PRIMARY KEY DEFAULT 'main',
    last_seq      INTEGER NOT NULL DEFAULT 0,
    last_hash     TEXT NOT NULL DEFAULT '0000000000000000000000000000000000000000000000000000000000000000',
    signed_head   TEXT,
    signer_key_id TEXT,
    updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_entries (
    seq          INTEGER PRIMARY KEY AUTOINCREMENT,
    chain_id     TEXT NOT NULL DEFAULT 'main',
    finding_id   TEXT NOT NULL,
    payload      TEXT NOT NULL,          -- canonical JSON
    payload_hash TEXT NOT NULL,
    prev_hash    TEXT NOT NULL,
    entry_hash   TEXT NOT NULL,
    recorded_at  TEXT NOT NULL,
    recorded_by  TEXT NOT NULL,
    UNIQUE (chain_id, prev_hash)
);

CREATE TABLE IF NOT EXISTS findings (
    finding_id   TEXT PRIMARY KEY,
    schema_version TEXT NOT NULL DEFAULT '0.1.0',
    data         TEXT NOT NULL,          -- full finding JSON
    status       TEXT NOT NULL DEFAULT 'candidate',
    created_at   TEXT NOT NULL,
    device_ts    TEXT NOT NULL,          -- device-claimed ts (replay dedup key)
    committed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_findings_device_ts ON findings (device_ts);

CREATE TABLE IF NOT EXISTS devices (
    device_id    TEXT PRIMARY KEY,
    key_id       TEXT NOT NULL,
    public_key   TEXT NOT NULL,          -- PEM
    fw_hash      TEXT NOT NULL,          -- allowlisted firmware hash
    tank_area_m2 REAL NOT NULL,          -- for cross-check path B
    last_seq     INTEGER NOT NULL DEFAULT 0,
    prev_entry_hash TEXT NOT NULL DEFAULT '0000000000000000000000000000000000000000000000000000000000000000',
    registered_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rejected (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id    TEXT,
    reason       TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    payload      TEXT NOT NULL,          -- full rejected body (audit trail)
    ts           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS anchors (
    anchor_id     INTEGER PRIMARY KEY AUTOINCREMENT,
    chain_id      TEXT NOT NULL DEFAULT 'main',
    seq_from      INTEGER NOT NULL,
    seq_to        INTEGER NOT NULL,
    merkle_root   TEXT NOT NULL,
    anchor_target TEXT NOT NULL,
    anchor_tx     TEXT,
    anchored_at   TEXT NOT NULL,
    anchored_by   TEXT NOT NULL,
    UNIQUE (chain_id, seq_from, seq_to)
);

-- WORM: block mutation of the ledger
CREATE TRIGGER IF NOT EXISTS ledger_no_update
BEFORE UPDATE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger_entries is append-only: UPDATE is not permitted');
END;
CREATE TRIGGER IF NOT EXISTS ledger_no_delete
BEFORE DELETE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger_entries is append-only: DELETE is not permitted');
END;

-- Findings freeze after commit
CREATE TRIGGER IF NOT EXISTS findings_freeze_on_commit
BEFORE UPDATE ON findings
WHEN OLD.committed_at IS NOT NULL AND NEW.committed_at IS NOT NULL
     AND OLD.data IS NOT NEW.data
BEGIN
  SELECT RAISE(ABORT, 'finding is committed and immutable');
END;
"""


def connect(db_path: str | None = None) -> sqlite3.Connection:
    path = os.path.abspath(db_path or DB_PATH)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path, timeout=30, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init(db_path: str | None = None) -> sqlite3.Connection:
    conn = connect(db_path)
    conn.executescript(SCHEMA)
    now = utcnow()
    conn.execute(
        "INSERT OR IGNORE INTO chain_head (chain_id, last_seq, last_hash, updated_at) "
        "VALUES ('main', 0, ?, ?)", (GENESIS, now))
    conn.commit()
    return conn


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── Ledger append (single-writer, fork-proof) ────────────────────────────────

def append_entry(conn: sqlite3.Connection, finding: dict,
                 service_id: str = "water-meter-slice") -> dict:
    """Append a finding to the chain. Caller must have run chain_eligible().
    Raises on any failure — never silently swallows (Rule 14)."""
    with _write_lock:
        conn.execute("BEGIN IMMEDIATE")
        try:
            head = conn.execute(
                "SELECT last_seq, last_hash FROM chain_head WHERE chain_id='main'").fetchone()
            last_seq, last_hash = head["last_seq"], head["last_hash"]

            payload = canonical(finding)
            payload_hash = sha256_hex(payload)
            next_seq = last_seq + 1
            entry_hash = sha256_hex(f"{last_hash}{payload_hash}{next_seq}")

            conn.execute(
                "INSERT INTO ledger_entries "
                "(chain_id, finding_id, payload, payload_hash, prev_hash, entry_hash, recorded_at, recorded_by) "
                "VALUES ('main', ?, ?, ?, ?, ?, ?, ?)",
                (finding["finding_id"], payload, payload_hash, last_hash,
                 entry_hash, utcnow(), service_id))
            conn.execute(
                "UPDATE chain_head SET last_seq=?, last_hash=?, signed_head=?, "
                "signer_key_id=?, updated_at=? WHERE chain_id='main'",
                (next_seq, entry_hash, sign_head(next_seq, entry_hash),
                 "server-ed25519", utcnow()))
            conn.execute(
                "UPDATE findings SET status='reproduced', committed_at=? WHERE finding_id=?",
                (utcnow(), finding["finding_id"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
    return {"seq": next_seq, "entry_hash": entry_hash, "finding_id": finding["finding_id"]}


def verify_chain(conn: sqlite3.Connection) -> tuple[bool, str]:
    """Outsider verification: walk the chain, recompute every hash."""
    rows = conn.execute(
        "SELECT * FROM ledger_entries WHERE chain_id='main' ORDER BY seq").fetchall()
    prev = GENESIS
    for r in rows:
        if r["prev_hash"] != prev:
            return False, f"CHAIN_LINK_BROKEN at seq {r['seq']}"
        if r["payload_hash"] != sha256_hex(r["payload"]):
            return False, f"PAYLOAD_TAMPERED at seq {r['seq']}"
        if r["entry_hash"] != sha256_hex(f"{r['prev_hash']}{r['payload_hash']}{r['seq']}"):
            return False, f"HASH_MISMATCH at seq {r['seq']}"
        prev = r["entry_hash"]
    head = conn.execute(
        "SELECT last_seq, last_hash FROM chain_head WHERE chain_id='main'").fetchone()
    if head["last_hash"] != prev:
        return False, "HEAD_MISMATCH"
    return True, f"chain verified: {len(rows)} entries, head {prev[:16]}…"


def merkle_root(hashes: list[str]) -> str:
    """Pairwise sha256 until a single root. Odd leaf count: duplicate last."""
    if not hashes:
        return GENESIS
    level = list(hashes)
    while len(level) > 1:
        if len(level) % 2:
            level.append(level[-1])
        level = [sha256_hex(level[i] + level[i + 1]) for i in range(0, len(level), 2)]
    return level[0]


# ── Registry / findings helpers ──────────────────────────────────────────────

def register_device(conn: sqlite3.Connection, device_id: str, key_id: str,
                    public_pem: str, fw_hash: str, tank_area_m2: float) -> None:
    conn.execute(
        "INSERT OR REPLACE INTO devices "
        "(device_id, key_id, public_key, fw_hash, tank_area_m2, registered_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (device_id, key_id, public_pem, fw_hash, tank_area_m2, utcnow()))
    conn.commit()


def record_rejection(conn: sqlite3.Connection, device_id: str | None,
                     reason: str, payload: dict) -> None:
    """Every rejected ingest is recorded — attackers get no invisibility."""
    conn.execute(
        "INSERT INTO rejected (device_id, reason, payload_hash, payload, ts) "
        "VALUES (?, ?, ?, ?, ?)",
        (device_id, reason, sha256_hex(canonical(payload)),
         json.dumps(payload, sort_keys=True), utcnow()))
    conn.commit()
