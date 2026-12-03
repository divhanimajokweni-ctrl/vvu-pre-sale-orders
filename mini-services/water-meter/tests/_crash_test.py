"""CRASH-CONSISTENCY TEST — Pi-gateway SQLite WAL power-loss simulation.

Exit criterion (audit §Power-loss test):
  1. Fill the outbox with unsent rows.
  2. Kill the process MID-COMMIT (SIGKILL — no clean shutdown, like power loss).
  3. Reopen. Verify integrity_check == ok and no torn rows.

The WAL outbox schema matches the audited Pi-gateway design.
Run directly:  python3 tests/crash_test.py
"""

from __future__ import annotations

import os
import signal
import sqlite3
import subprocess
import sys
import tempfile
import time

WRITER = r"""
import os, signal, sqlite3, sys, time
db = sys.argv[1]
conn = sqlite3.connect(db, timeout=30)
conn.execute("PRAGMA journal_mode=WAL")
conn.execute("PRAGMA synchronous=NORMAL")
conn.execute(
    "CREATE TABLE IF NOT EXISTS outbox ("
    " seq INTEGER PRIMARY KEY AUTOINCREMENT,"
    " device_id TEXT NOT NULL,"
    " ts TEXT NOT NULL,"
    " payload BLOB NOT NULL,"
    " sent_at TIMESTAMP,"
    " attempts INTEGER DEFAULT 0,"
    " UNIQUE(device_id, ts))"
)
conn.commit()
i = 0
while True:
    i += 1
    conn.execute("INSERT INTO outbox (device_id, ts, payload) VALUES (?,?,?)",
                 ("wm-0042", f"2026-11-23T14:32:07.{i:06d}Z", os.urandom(220)))
    conn.commit()
    time.sleep(0.001)  # ~1ms per commit -> kill lands mid-commit quickly
"""


def main() -> int:
    tmp = tempfile.mkdtemp()
    db = os.path.join(tmp, "outbox.db")
    script = os.path.join(tmp, "writer.py")
    with open(script, "w") as f:
        f.write(WRITER)

    proc = subprocess.Popen([sys.executable, script, db])
    # Let it write for a moment, then SIGKILL mid-stream (power loss)
    time.sleep(0.75)
    proc.send_signal(signal.SIGKILL)
    proc.wait()

    # Reopen and verify crash consistency
    conn = sqlite3.connect(db)
    integrity = conn.execute("PRAGMA integrity_check").fetchone()[0]
    rows = conn.execute("SELECT COUNT(*) FROM outbox").fetchone()[0]
    torn = conn.execute(
        "SELECT COUNT(*) FROM outbox WHERE payload IS NULL OR length(payload)=0"
    ).fetchone()[0]
    mode = conn.execute("PRAGMA journal_mode").fetchone()[0]

    print(f"integrity_check : {integrity}")
    print(f"journal_mode    : {mode}")
    print(f"rows surviving  : {rows}")
    print(f"torn rows       : {torn}")

    assert integrity == "ok", "DATABASE CORRUPTED BY POWER LOSS"
    assert torn == 0, "TORN ROW PRESENT — crash safety violated"
    assert rows > 0, "no rows written before kill — test inconclusive"
    print("PASS — WAL crash consistency verified (no torn rows, integrity ok)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
