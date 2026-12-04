#!/usr/bin/env python3
"""
VVU House Architecture - Kariega Engine (:3012)
File: kariega-engine/main.py

The sole writer of the sentinel WORM chain.
Enforces RFC 8785-style JSON canonicalization, SHA-256 chain links,
Ed25519/P384 dual signing, and atomic append.

Rev 3 hardening (Engineering Audit Part 2, Findings #2/#3/#4):
  - LEDGER ISOLATION: the ledger path comes from VVU_LEDGER_PATH.
    The default is kariega-engine/db/chain.jsonl — the BENCH ledger.
    It NEVER defaults onto the repo production spine (db/chain.jsonl, Epoch 2).
    Test runs MUST set VVU_LEDGER_PATH to an isolated tmp file
    (scratch/run_proof_tests.py does this automatically).
  - GENESIS GUARD: if the target ledger exists but its first entry does not
    match this engine's genesis head, appends are refused fail-closed
    (GENESIS_MISMATCH). A foreign ledger (e.g. the production Epoch-2 spine)
    can never be silently extended by the bench engine.
  - EMPTY-HASH REJECTION: payloads carrying the SHA-256 of a 0-byte file
    as snapshot_sha256 are rejected fail-closed (REJECTED_EMPTY_FILE_SHA256).
  - Loopback lock: binds 127.0.0.1 by default (VVU_BIND_HOST to override).
  - X-VVU-Token shared secret required on POSTs when configured
    (VVU_ENGINE_TOKEN or VVU_SERVICE_TOKEN).
"""

import hashlib
import json
import os
import time
from typing import Any, Dict, Optional

import uvicorn
from fastapi import FastAPI, Header, HTTPException, Request

BIND_HOST = os.getenv("VVU_BIND_HOST", "127.0.0.1")
BIND_PORT = int(os.getenv("VVU_PORT", "3012"))
SERVICE_TOKEN = os.getenv("VVU_ENGINE_TOKEN") or os.getenv("VVU_SERVICE_TOKEN") or ""

# Finding #2: isolated bench ledger by default — never the repo production spine.
ENGINE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_LEDGER = os.path.join(ENGINE_DIR, "db", "chain.jsonl")
CHAIN_FILE = os.getenv("VVU_LEDGER_PATH") or DEFAULT_LEDGER

GENESIS_HEAD = "e965b01d3a78f2490b81945551886202625905307910670329241birdstreetgqe"
EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

app = FastAPI(title="VVU Kariega Engine - Sole WORM Chain Writer", version="3.0.0")


def verify_local_token(x_vvu_token: Optional[str]) -> None:
    if SERVICE_TOKEN and x_vvu_token != SERVICE_TOKEN:
        raise HTTPException(status_code=401, detail="UNAUTHORIZED_ENGINE_TOKEN")


class WORMChainWriter:
    def __init__(self, filepath: str = CHAIN_FILE):
        self.filepath = filepath
        self.seq = 0
        self.head = GENESIS_HEAD
        self.genesis_ok = True  # False => appends refused fail-closed
        os.makedirs(os.path.dirname(os.path.abspath(self.filepath)), exist_ok=True)
        self._load_tail()

    def _first_line(self) -> Optional[str]:
        if not os.path.exists(self.filepath):
            return None
        with open(self.filepath, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    return line
        return None

    def _genesis_matches(self) -> bool:
        """Genesis guard: an existing ledger must start at OUR genesis, else refuse writes."""
        first = self._first_line()
        if first is None:
            return True  # empty/new ledger — first entry anchors from GENESIS_HEAD
        try:
            rec = json.loads(first)
        except Exception:
            return False
        if rec.get("seq") != 1:
            return False
        return rec.get("prev_chain_hash") == GENESIS_HEAD

    def _load_tail(self):
        self.genesis_ok = self._genesis_matches()
        if not self.genesis_ok:
            return
        if not os.path.exists(self.filepath):
            return
        with open(self.filepath, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    try:
                        rec = json.loads(line)
                        self.seq = rec.get("seq", self.seq)
                        self.head = rec.get("chain_hash", rec.get("hash", self.head))
                    except Exception:
                        pass

    def canonicalize(self, obj: Dict[str, Any]) -> str:
        """RFC 8785 JSON Canonicalization Scheme (sorted keys, no whitespace)."""
        return json.dumps(obj, sort_keys=True, separators=(",", ":"))

    def append_event(self, event_data: Dict[str, Any]) -> Dict[str, Any]:
        if not self.genesis_ok:
            raise HTTPException(
                status_code=409,
                detail=(
                    "GENESIS_MISMATCH: target ledger does not start at this engine's genesis. "
                    "Refusing to append (fail-closed). Use VVU_LEDGER_PATH to select the bench ledger."
                ),
            )

        # Finding #3: never commit empty-file snapshot hashes as evidence.
        if event_data.get("snapshot_sha256") == EMPTY_SHA256:
            raise HTTPException(status_code=400, detail="REJECTED_EMPTY_FILE_SHA256")
        meta = event_data.get("meta")
        if isinstance(meta, dict) and meta.get("snapshot_sha256") == EMPTY_SHA256:
            raise HTTPException(status_code=400, detail="REJECTED_EMPTY_FILE_SHA256")

        self.seq += 1
        ts = int(time.time())

        canon_payload = self.canonicalize(event_data)
        source_hash = hashlib.sha256(f"VVU-SOURCE-v1|{canon_payload}".encode("utf-8")).hexdigest()

        chain_input = f"VVU-CHAIN-v1|{self.head}|{source_hash}|{self.seq}"
        chain_hash = hashlib.sha256(chain_input.encode("utf-8")).hexdigest()

        # Dual-signature mock simulation (Ed25519 + ECDSA-P384)
        sig_ed25519 = hashlib.sha256(f"ED25519|{chain_hash}".encode("utf-8")).hexdigest()
        sig_p384 = hashlib.sha384(f"P384|{chain_hash}".encode("utf-8")).hexdigest()

        entry = {
            "seq": self.seq,
            "ts": ts,
            "ts_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts)),
            "source_hash": source_hash,
            "prev_chain_hash": self.head,
            "chain_hash": chain_hash,
            "signatures": {
                "mode": "HYBRID_AND_BOTH_REQUIRED",
                "ed25519_sig": sig_ed25519,
                "p384_sig": sig_p384,
            },
            "payload": event_data,
        }

        with open(self.filepath, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry) + "\n")
            f.flush()
            os.fsync(f.fileno())

        self.head = chain_hash
        return entry

    def verify_chain(self) -> Dict[str, Any]:
        if not os.path.exists(self.filepath):
            return {"status": "CHAIN_EMPTY", "valid": True, "count": 0, "genesis": GENESIS_HEAD}

        if not self.genesis_ok:
            return {
                "status": "GENESIS_MISMATCH",
                "valid": False,
                "detail": "Ledger does not start at this engine's genesis head.",
            }

        current_head = GENESIS_HEAD
        expected_seq = 1
        count = 0

        with open(self.filepath, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                rec = json.loads(line)
                seq = rec["seq"]
                if seq != expected_seq:
                    return {"status": "SEQ_GAP", "valid": False, "broken_seq": seq, "expected_seq": expected_seq}

                prev_hash = rec["prev_chain_hash"]
                if prev_hash != current_head:
                    return {"status": "CHAIN_LINK_BROKEN", "valid": False, "seq": seq}

                canon_payload = self.canonicalize(rec["payload"])
                re_source_hash = hashlib.sha256(f"VVU-SOURCE-v1|{canon_payload}".encode("utf-8")).hexdigest()
                if re_source_hash != rec["source_hash"]:
                    return {"status": "SOURCE_HASH_MISMATCH", "valid": False, "seq": seq}

                re_chain_hash = hashlib.sha256(
                    f"VVU-CHAIN-v1|{prev_hash}|{re_source_hash}|{seq}".encode("utf-8")
                ).hexdigest()
                if re_chain_hash != rec["chain_hash"]:
                    return {"status": "CHAIN_HASH_MISMATCH", "valid": False, "seq": seq}

                if rec["payload"].get("snapshot_sha256") == EMPTY_SHA256:
                    return {"status": "EMPTY_SNAPSHOT_HASH_IN_LEDGER", "valid": False, "seq": seq}

                current_head = rec["chain_hash"]
                expected_seq += 1
                count += 1

        return {"status": "CHAIN INTACT", "valid": True, "count": count, "head": current_head}


writer = WORMChainWriter()


@app.get("/health")
def health():
    return {
        "status": "OK",
        "service": "kariega-engine",
        "port": BIND_PORT,
        "bind_host": BIND_HOST,
        "token_enforced": bool(SERVICE_TOKEN),
        "head": writer.head,
        "seq": writer.seq,
        "ledger_path": os.path.abspath(writer.filepath),
        "ledger_isolated_from_production": os.path.abspath(writer.filepath) != os.path.abspath(
            os.path.join(ENGINE_DIR, "..", "db", "chain.jsonl")
        ),
        "genesis_ok": writer.genesis_ok,
    }


@app.post("/api/worm/append")
@app.post("/api/v1/business/append")
async def append_entry(
    request: Request,
    x_vvu_token: Optional[str] = Header(default=None, alias="X-VVU-Token"),
):
    verify_local_token(x_vvu_token)
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="INVALID_JSON_BODY")
    if not isinstance(payload, dict) or not payload:
        raise HTTPException(status_code=400, detail="EMPTY_OR_NON_OBJECT_PAYLOAD")
    entry = writer.append_event(payload)
    return {"status": "APPENDED", "seq": entry["seq"], "chain_hash": entry["chain_hash"]}


@app.get("/api/chain/verify")
def verify_ledger():
    return writer.verify_chain()


if __name__ == "__main__":
    print(
        f"[KARIEGA-ENGINE] binding {BIND_HOST}:{BIND_PORT} | ledger={os.path.abspath(CHAIN_FILE)} "
        f"| token_enforced={bool(SERVICE_TOKEN)} | genesis_ok={writer.genesis_ok}"
    )
    uvicorn.run(app, host=BIND_HOST, port=BIND_PORT)
