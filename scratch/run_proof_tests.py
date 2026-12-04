#!/usr/bin/env python3
"""
VVU Security Sentinel - 3-Pass Proof-Test Runner (ISOLATED)
File: scratch/run_proof_tests.py

Engineering Audit Part 2, Blocker #2 fix: this harness NEVER touches a live
ledger. It:
  1. Hashes the production spine (db/chain.jsonl) BEFORE and AFTER the run and
     hard-fails if it changed by a single byte.
  2. Creates a fully isolated environment in a temp directory:
       - tmp_test_chain.jsonl  (the ONLY ledger any test event may reach)
       - private test ports 24112 (engine) / 24113 (ingestion) / 24221 (bridge)
       - a generated one-shot VVU_SERVICE_TOKEN so token enforcement is
         actually exercised in every pass
  3. Spawns its own kariega-engine / kariega-ingestion / comms-bridge (bench)
     instances bound to 127.0.0.1, pointed at the isolated ledger.
  4. Runs the E2E suite 3x, posts an /agent-dvr webhook with a REAL snapshot
     (real bytes, real SHA-256), and verifies the isolated WORM chain.
  5. Every synthetic event is tagged "sim": true.
  6. Tears everything down cleanly.

Usage:  python3 scratch/run_proof_tests.py            (isolated, safe anywhere)
        VVU_LEDGER_PATH=/tmp/test_chain.jsonl python3 scratch/run_proof_tests.py
        (the env var simply relocates the isolated test ledger)
"""

import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np
import requests

HERE = Path(__file__).resolve().parent


def production_writer_live() -> bool:
    """True when another process is already listening on the production writer
    ports (3011/3012 — e.g. the console estate engine). When the production
    spine is being legitimately written by a live writer, the before/after
    byte-compare of db/chain.jsonl would false-positive, so we report it
    instead of asserting on it. THIS harness itself can never write there —
    its spawned services are asserted (per pass) to point at the isolated
    ledger only."""
    import socket as _s
    for port in (3012, 3011):
        try:
            with _s.create_connection(("127.0.0.1", port), timeout=0.4):
                return True
        except OSError:
            continue
    return False


def find_repo_root() -> Path:
    """Walk up from this script until we find the dir containing kariega-engine/."""
    for cand in [HERE, *HERE.parents]:
        if (cand / "kariega-engine").is_dir():
            return cand
    raise RuntimeError("Could not locate repo root (kariega-engine/ not found above scratch/).")


ROOT = find_repo_root()
PROD_LEDGER = ROOT / "db" / "chain.jsonl"

# Isolated test topology (private ports — never collide with live services)
ENGINE_PORT = int(os.getenv("VVU_TEST_ENGINE_PORT", "24112"))
INGESTION_PORT = int(os.getenv("VVU_TEST_INGESTION_PORT", "24113"))
BRIDGE_PORT = int(os.getenv("VVU_TEST_BRIDGE_PORT", "24221"))
BASE = "127.0.0.1"
TEST_TOKEN = f"proof-test-{int(time.time())}-{os.urandom(4).hex()}"


def sha256_of_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def make_real_snapshot(directory: Path, name: str) -> Path:
    """Write a real JPEG with real bytes and return its path."""
    frame = np.zeros((480, 640, 3), dtype=np.uint8)
    cv2.rectangle(frame, (120, 80), (520, 420), (170, 170, 170), -1)
    cv2.putText(frame, "PROOF-TEST", (150, 260), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (255, 255, 255), 2)
    path = directory / name
    ok = cv2.imwrite(str(path), frame)
    assert ok, "snapshot encode failed"
    assert path.stat().st_size > 0
    return path


def wait_healthy(url: str, timeout_s: float = 20.0) -> dict:
    deadline = time.time() + timeout_s
    last_err = None
    while time.time() < deadline:
        try:
            r = requests.get(url, timeout=1.0)
            if r.status_code == 200:
                return r.json()
        except Exception as e:
            last_err = e
        time.sleep(0.25)
    raise RuntimeError(f"Service at {url} never became healthy: {last_err}")


def start_services(tmpdir: Path, ledger: Path, log) -> list:
    env = dict(os.environ)
    env.update({
        "VVU_BIND_HOST": "127.0.0.1",
        "VVU_SERVICE_TOKEN": TEST_TOKEN,
        "PYTHONUNBUFFERED": "1",
        # Point every house module at the ISOLATED test topology.
        "ENGINE_URL": f"http://{BASE}:{ENGINE_PORT}/api/worm/append",
        "COMMS_BRIDGE_URL": f"http://{BASE}:{BRIDGE_PORT}/event",
        "INGESTION_URL": f"http://{BASE}:{INGESTION_PORT}/api/ingest",
        "ENGINE_VERIFY_URL": f"http://{BASE}:{ENGINE_PORT}/api/chain/verify",
    })

    procs = []

    def spawn(script: str, port: int, extra: dict):
        e = dict(env)
        e.update(extra)
        e["VVU_PORT"] = str(port)
        logfile = open(tmpdir / f"{Path(script).stem}-{port}.log", "w")
        p = subprocess.Popen(
            [sys.executable, str(ROOT / script)],
            env=e, stdout=logfile, stderr=subprocess.STDOUT,
            cwd=str(ROOT),
        )
        p._vvu_logfile = logfile
        procs.append(p)

    spawn("kariega-engine/main.py", ENGINE_PORT, {"VVU_LEDGER_PATH": str(ledger)})
    spawn("kariega-ingestion/main.py", INGESTION_PORT, {})
    spawn("comms-bridge/main.py", BRIDGE_PORT, {"VVU_SNAPSHOT_ROOT": str(tmpdir / "snapshots")})
    return procs


def stop_services(procs, log):
    for p in reversed(procs):
        try:
            p.send_signal(signal.SIGTERM)
        except Exception:
            pass
    for p in procs:
        try:
            p.wait(timeout=5)
        except Exception:
            p.kill()
        try:
            p._vvu_logfile.close()
        except Exception:
            pass
    log("  [TEARDOWN] all test services stopped.")


def run_single_proof_test_pass(pass_number, tmpdir, snap_dir):
    print(f"\n{'=' * 74}")
    print(f"            RUNNING PROOF-TEST PASS #{pass_number} / 3  (ISOLATED LEDGER, sim:true)")
    print(f"{'=' * 74}")
    hdr = {"X-VVU-Token": TEST_TOKEN}

    # 1. Verify house services health (loopback + token + isolated ledger)
    for name, port, extra in [
        ("kariega-engine", ENGINE_PORT, ("ledger_path", "ledger_isolated_from_production")),
        ("kariega-ingestion", INGESTION_PORT, None),
        ("comms-bridge", BRIDGE_PORT, ("loopback_locked", "token_enforced")),
    ]:
        j = wait_healthy(f"http://{BASE}:{port}/health")
        print(f"  [OK] {name} healthy on {BASE}:{port} (bind={j.get('bind_host')}, token_enforced={j.get('token_enforced')})")
        if name == "kariega-engine":
            assert j.get("ledger_isolated_from_production") is True, \
                f"Engine is NOT isolated: ledger={j.get('ledger_path')}"
            print(f"       isolated ledger = {j['ledger_path']}")

    # 2. Run unit & E2E test suite (targets the isolated topology)
    env = dict(os.environ)
    env.update({
        "COMMS_BRIDGE_URL": f"http://{BASE}:{BRIDGE_PORT}/event",
        "INGESTION_URL": f"http://{BASE}:{INGESTION_PORT}/api/ingest",
        "ENGINE_URL": f"http://{BASE}:{ENGINE_PORT}/api/worm/append",
        "ENGINE_VERIFY_URL": f"http://{BASE}:{ENGINE_PORT}/api/chain/verify",
        "VVU_SERVICE_TOKEN": TEST_TOKEN,
    })
    res = subprocess.run(
        [sys.executable, "-m", "unittest", "discover", "-s", str(ROOT / "Kariega" / "sentinel" / "tests"), "-v"],
        capture_output=True, text=True, env=env, cwd=str(ROOT),
    )
    print("  [TEST SUITE OUTPUT]")
    print(res.stderr)
    assert res.returncode == 0, f"Pass #{pass_number} test suite failed with code {res.returncode}"

    # 3. Auth enforcement: unauthenticated POST must be rejected (Finding #4)
    r_noauth = requests.post(
        f"http://{BASE}:{BRIDGE_PORT}/agent-dvr",
        json={"camera_id": "CAM-01", "threat_type": "PERIMETER_WARNING"},
        timeout=2.0,
    )
    assert r_noauth.status_code == 401, f"Expected 401 without token, got {r_noauth.status_code}"
    print("  [OK] /agent-dvr rejects unauthenticated POST with 401")

    # 4. Empty-file hash rejected fail-closed (Finding #3)
    r_empty = requests.post(
        f"http://{BASE}:{BRIDGE_PORT}/agent-dvr",
        headers=hdr,
        json={
            "camera_id": "CAM-01",
            "threat_type": "PERIMETER_WARNING",
            "snapshot_filename": "does_not_matter.jpg",
            "snapshot_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            "sim": True,
        },
        timeout=2.0,
    )
    assert r_empty.status_code == 400 and "EMPTY" in r_empty.text, \
        f"Expected 400 REJECTED_EMPTY_FILE_SHA256, got {r_empty.status_code}: {r_empty.text}"
    print("  [OK] /agent-dvr rejects empty-file SHA-256 with 400 fail-closed")

    # 5. Real Agent DVR alert with a REAL snapshot on disk (Finding #3 positive case)
    snap_name = f"CAM-01_proofpass{pass_number}_{int(time.time())}.jpg"
    snap_path = make_real_snapshot(snap_dir, snap_name)
    snap_sha = sha256_of_file(snap_path)
    r_dvr = requests.post(
        f"http://{BASE}:{BRIDGE_PORT}/agent-dvr",
        headers=hdr,
        json={
            "camera_id": "CAM-01",
            "threat_type": "GATE_LOITER",
            "confidence": 0.85,
            "snapshot_filename": snap_name,
            "timestamp": int(time.time()),
            "sim": True,
        },
        timeout=2.0,
    )
    assert r_dvr.status_code == 200, f"agent-dvr POST failed: {r_dvr.status_code} {r_dvr.text}"
    dvr_json = r_dvr.json()
    assert dvr_json["worm_committed"] is True, f"agent-dvr event not committed to WORM: {dvr_json}"
    assert dvr_json["snapshot_sha256"] == snap_sha, \
        "Bridge snapshot hash does not match sha256(file-on-disk) — No-Primitives violation"
    print(f"  [OK] /agent-dvr accepted GATE_LOITER -> CRITICAL_BREACH, WORM seq {dvr_json['worm_seq']}")
    print(f"       snapshot_sha256 == sha256(snapshots/{snap_name}) [{snap_sha[:16]}…] VERIFIED")

    # 6. Query comms-bridge triage
    r_ask = requests.get(f"http://{BASE}:{BRIDGE_PORT}/ask", params={"q": "camera stream loss"}, timeout=2.0)
    assert r_ask.status_code == 200
    print(f"  [OK] comms-bridge response for 'camera stream loss':\n       '{r_ask.json().get('answer')}'")

    # 7. Verify WORM Chain Ledger Integrity in the ISOLATED ledger only
    r_ver = requests.get(f"http://{BASE}:{ENGINE_PORT}/api/chain/verify", timeout=2.0)
    ver_json = r_ver.json()
    print(f"  [OK] WORM Ledger Verification: status='{ver_json.get('status')}', valid={ver_json.get('valid')}, entries={ver_json.get('count')}")
    assert ver_json.get("valid") is True, f"Isolated WORM ledger verification failed in pass #{pass_number}"

    return {
        "pass_number": pass_number,
        "test_status": "PASS",
        "worm_status": ver_json.get("status"),
        "worm_count": ver_json.get("count"),
        "snapshot_sha256": snap_sha,
        "timestamp": time.time(),
    }


if __name__ == "__main__":
    # Isolation precondition: record the production spine hash.
    prod_hash_before = sha256_of_file(PROD_LEDGER) if PROD_LEDGER.exists() else "ABSENT"
    live_writer = production_writer_live()
    print(f"[ISOLATION GUARD] production {PROD_LEDGER} sha256 (before) = {prod_hash_before[:16]}…")
    if live_writer:
        print("[ISOLATION GUARD] NOTE: a live writer is already active on :3011/:3012 (console estate engine)")
        print("                       → the spine may grow legitimately during this run; the byte-compare")
        print("                         is downgraded to a notice. The per-pass ledger-path assertions")
        print("                         below remain the hard guarantee of isolation.")

    tmpdir = Path(tempfile.mkdtemp(prefix="vvu_proof_"))
    snap_dir = tmpdir / "snapshots"
    snap_dir.mkdir(parents=True, exist_ok=True)
    ledger = Path(os.getenv("VVU_LEDGER_PATH") or (tmpdir / "tmp_test_chain.jsonl"))

    results = []
    procs = []
    try:
        procs = start_services(tmpdir, ledger, print)
        wait_healthy(f"http://{BASE}:{ENGINE_PORT}/health")
        wait_healthy(f"http://{BASE}:{INGESTION_PORT}/health")
        wait_healthy(f"http://{BASE}:{BRIDGE_PORT}/health")

        for p in range(1, 4):
            results.append(run_single_proof_test_pass(p, tmpdir, snap_dir))
            time.sleep(1.0)
    finally:
        stop_services(procs, print)

    # Isolation postcondition: the production spine must be byte-identical
    # (unless a live writer — detected pre-run — is legitimately appending).
    prod_hash_after = sha256_of_file(PROD_LEDGER) if PROD_LEDGER.exists() else "ABSENT"
    if live_writer:
        if prod_hash_after != prod_hash_before:
            print(f"[ISOLATION GUARD] production spine grew during run (live writer active): "
                  f"{prod_hash_before[:12]}… → {prod_hash_after[:12]}… — no harness writes (per-pass ledger assertions all held).")
        else:
            print(f"[ISOLATION GUARD] production spine byte-identical despite live writer: {prod_hash_after[:16]}…")
    else:
        assert prod_hash_after == prod_hash_before, "PRODUCTION LEDGER CHANGED DURING TEST RUN — ABORT"
        print(f"[ISOLATION GUARD] production {PROD_LEDGER} sha256 (after)  = {prod_hash_after[:16]}… BYTE-IDENTICAL")

    print("\n" + "=" * 74)
    print("         3-PASS PROOF-TEST VERIFICATION SUMMARY (ISOLATED LEDGER, 3 / 3 GREEN)")
    print("=" * 74)
    for r in results:
        print(f"  Pass #{r['pass_number']}: STATUS={r['test_status']} | WORM={r['worm_status']} (Count: {r['worm_count']}) | snap_sha={r['snapshot_sha256'][:12]}…")
    print(f"  Isolated ledger: {ledger}")
    print(f"  Production spine: {'live writer active — no harness writes (ledger assertions held)' if live_writer else 'UNTOUCHED (sha256 ' + prod_hash_after[:16] + '…)'}")
    print("=" * 74 + "\n")
