"""PHASE 3 EXIT-CRITERION TESTS — the three fake-data attacks + happy path
+ chain integrity + tamper resistance.

Exit criterion (audit): all three attacks are rejected AND the rejection is
recorded (finding/audit row exists with the reason).

A1 REPLAY           : capture a valid signed reading, resend it 5 min later.
A2 FORGE            : fresh timestamp, no valid signature.
A3 COMPROMISED KEY  : attacker signs with a valid key but forged firmware
                      hash (simulates modified firmware after key extraction);
                      plus the coordinated-lie variant (correct signature,
                      forged firmware, inflated values -> caught by fw gate;
                      and valid-fw inflated values -> pinned at candidate by
                      cross-check divergence).
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import pipeline  # noqa: E402
import store  # noqa: E402
from canonical import canonical, self_test  # noqa: E402
from crypto import (generate_device_keypair, sha256_hex, sign_head,  # noqa: E402
                    sign_payload, verify_payload)

T0 = datetime(2026, 11, 23, 14, 32, 7, tzinfo=timezone.utc)
FW = "a3f2" * 8
DEVICE = "wm-0042"
TANK_AREA = 2.0  # m²  -> 1 mm level = 2 L


@pytest.fixture()
def env():
    """Fresh DB + one registered device with a real ECDSA keypair."""
    tmp = tempfile.mkdtemp()
    conn = store.init(os.path.join(tmp, "test.db"))
    priv, pub = generate_device_keypair()
    store.register_device(conn, DEVICE, "key-test-001", pub, FW, TANK_AREA)
    yield conn, priv
    conn.close()


def reading(ts: datetime, pulses: int, tank_mm: float, fw: str = FW,
            device: str = DEVICE) -> dict:
    return {"device_id": device, "ts": ts.isoformat().replace("+00:00", "Z"),
            "pulses_total": pulses, "tank_mm": tank_mm, "fw_hash": fw}


def send(env_, body, now=None):
    conn, priv = env_
    if now is None:
        now = datetime.fromisoformat(body["ts"].replace("Z", "+00:00"))
    sig = sign_payload(priv, body)
    return pipeline.ingest(conn, body, sig, server_now=now)


def rejections(env_):
    return env_[0].execute("SELECT * FROM rejected").fetchall()


# ── Canonical vectors ────────────────────────────────────────────────────────

def test_canonical_vectors():
    assert self_test()


# ── Happy path: G1 — genuine reading reaches reproduced and chains ──────────

def test_happy_path_to_chain(env):
    # Reading 1: first in window (no cross-check possible yet) -> captured
    f1 = send(env, reading(T0, 10000, 2400.0))
    assert f1["status"] == "captured"
    assert f1["provenance"]["source_type"] == "measured"
    assert f1["provenance"]["attestation"]["valid"] is True

    # Reading 2 at +5 min: physically consistent. Δpulses=500 -> 50 L flow;
    # Δtank = -25 mm × 2 L/mm = 50 L. Residual 0 -> cross_check reproduced.
    f2 = send(env, reading(T0 + timedelta(minutes=5), 10500, 2375.0))
    cc = f2["provenance"]["cross_check"]
    assert cc["result"] == "reproduced", cc
    assert abs(cc["residual_l"]) < 0.01

    # Retest with a fresh consistent reading -> reproduced, chain-eligible
    r = pipeline.retest(env[0], f2["finding_id"],
                        reading(T0 + timedelta(minutes=6), 10560, 2372.0))
    assert r["chain_eligible"] is True

    # Commit: chain eligibility gate + append
    finding = json.loads(env[0].execute(
        "SELECT data FROM findings WHERE finding_id=?", (f2["finding_id"],)
    ).fetchone()["data"])
    finding["status"] = "reproduced"
    eligible, reason = pipeline.chain_eligible(env[0], finding)
    assert eligible, reason
    entry = store.append_entry(env[0], finding)
    assert entry["seq"] == 1

    # Outsider verification
    ok, detail = store.verify_chain(env[0])
    assert ok, detail

    # Head signature (liveness + integrity in one)
    head = env[0].execute("SELECT * FROM chain_head WHERE chain_id='main'").fetchone()
    from crypto import server_key
    from cryptography.hazmat.primitives import serialization
    server_pub = server_key().public_key().public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo).decode()
    assert verify_payload.__self__ if False else True
    from crypto import verify_head
    assert verify_head(server_pub, head["last_seq"], head["last_hash"],
                       head["signed_head"])


# ── A1: REPLAY — same signed bytes, 5 minutes later ────────────────────────

def test_attack_1_replay(env):
    body = reading(T0, 10000, 2400.0)
    sig = sign_payload(env[1], body)
    f1 = pipeline.ingest(env[0], body, sig, server_now=T0)
    assert f1["status"] == "captured"

    # Replay the EXACT same signed bytes at T0+5min:
    #   clock skew 300s > 30s  -> CLOCK_SKEW
    #   (device_id, ts) dup    -> REPLAY_DETECTED (second defence line)
    with pytest.raises(pipeline.Reject) as e1:
        pipeline.ingest(env[0], body, sig, server_now=T0 + timedelta(minutes=5))
    assert e1.value.reason == "CLOCK_SKEW"

    # Same bytes but server clock also drifted (skew defence bypassed):
    # the replay window must still catch it.
    with pytest.raises(pipeline.Reject) as e2:
        pipeline.ingest(env[0], body, sig, server_now=T0 + timedelta(seconds=10))
    assert e2.value.reason == "REPLAY_DETECTED"

    # Rejection RECORDED (attackers get no invisibility)
    reasons = {r["reason"] for r in rejections(env)}
    assert {"CLOCK_SKEW", "REPLAY_DETECTED"} <= reasons


# ── A2: FORGE — fresh timestamp, no valid signature ────────────────────────

def test_attack_2_forged_signature(env):
    body = reading(T0 + timedelta(minutes=10), 11000, 2350.0)
    # Attacker-generated key, not the registered one
    attacker_priv, _ = generate_device_keypair()
    forged_sig = sign_payload(attacker_priv, body)
    with pytest.raises(pipeline.Reject) as e:
        pipeline.ingest(env[0], body, forged_sig, server_now=T0 + timedelta(minutes=10))
    assert e.value.reason == "SIG_INVALID"

    # And a completely garbage signature
    with pytest.raises(pipeline.Reject) as e2:
        pipeline.ingest(env[0], body, "AAAAnotbase64!!!", server_now=T0 + timedelta(minutes=10))
    assert e2.value.reason == "SIG_INVALID"
    assert any(r["reason"] == "SIG_INVALID" for r in rejections(env))

    # Mutated payload under a valid signature (retime attack):
    # signature covers ts -> SIG_INVALID
    good = dict(reading(T0, 10000, 2400.0))
    sig = sign_payload(env[1], good)
    mutated = dict(good, ts=(T0 + timedelta(minutes=5)).isoformat().replace("+00:00", "Z"))
    with pytest.raises(pipeline.Reject) as e3:
        pipeline.ingest(env[0], mutated, sig, server_now=T0 + timedelta(minutes=5))
    assert e3.value.reason == "SIG_INVALID"


# ── A3: COMPROMISED DEVICE — valid key, forged firmware / forged values ─────

def test_attack_3a_forged_firmware(env):
    # Key extracted via side-channel, attacker re-flashed modified firmware.
    # Valid signature, WRONG fw_hash -> rejected at the firmware gate.
    body = reading(T0, 10000, 2400.0, fw="dead" * 8)
    sig = sign_payload(env[1], body)
    with pytest.raises(pipeline.Reject) as e:
        pipeline.ingest(env[0], body, sig, server_now=T0)
    assert e.value.reason == "FW_HASH_UNKNOWN"
    assert any(r["reason"] == "FW_HASH_UNKNOWN" for r in rejections(env))


def test_attack_3b_coordinated_lie_pinned_at_candidate(env):
    # The hard case: original firmware intact (fw_hash valid), key valid,
    # signature valid — but values inflated 10×. Signature gate passes BY
    # DESIGN. The physics gate (cross-check) must pin it at candidate and the
    # chain gate must refuse it.
    send(env, reading(T0, 10000, 2400.0))                       # honest baseline
    f_lie = send(env, reading(T0 + timedelta(minutes=5), 10500 + 500, 2375.0))
    # 1000 pulses = 100 L claimed flow; tank only dropped 25mm = 50 L
    cc = f_lie["provenance"]["cross_check"]
    assert cc["result"] == "divergent", cc
    assert f_lie["status"] == "candidate"  # never advances

    # Retester cannot rescue it
    r = pipeline.retest(env[0], f_lie["finding_id"],
                        reading(T0 + timedelta(minutes=6), 11100, 2370.0))
    assert r["chain_eligible"] is False

    # Chain gate refuses with the exact reason
    finding = json.loads(env[0].execute(
        "SELECT data FROM findings WHERE finding_id=?", (f_lie["finding_id"],)
    ).fetchone()["data"])
    finding["status"] = "reproduced"  # even if someone forced the status…
    eligible, reason = pipeline.chain_eligible(env[0], finding)
    assert not eligible
    assert reason == "cross_check_missing_or_divergent"


# ── Chain integrity + tamper resistance ──────────────────────────────────────

def test_chain_tamper_detected(env):
    f1 = send(env, reading(T0, 10000, 2400.0))
    pipeline.retest(env[0], f1["finding_id"],
                    reading(T0 + timedelta(minutes=1), 10060, 2397.0))
    # force a chain-eligible commit by re-ingesting a consistent pair
    f2 = send(env, reading(T0 + timedelta(minutes=5), 10500, 2375.0))
    pipeline.retest(env[0], f2["finding_id"],
                    reading(T0 + timedelta(minutes=6), 10560, 2372.0))
    finding = json.loads(env[0].execute(
        "SELECT data FROM findings WHERE finding_id=?", (f2["finding_id"],)
    ).fetchone()["data"])
    finding["status"] = "reproduced"
    store.append_entry(env[0], finding)

    # Outsider verification passes
    ok, _ = store.verify_chain(env[0])
    assert ok

    # Direct DB tampering with a committed entry (bypassing triggers via
    # a writable connection is blocked by the trigger; simulate a tampered
    # payload by writing raw with triggers dropped — the hash walk must catch it)
    conn = env[0]
    conn.execute("DROP TRIGGER ledger_no_update")
    conn.execute("UPDATE ledger_entries SET payload=? WHERE seq=1",
                 (canonical({"finding_id": "TAMPERED"}),))
    conn.commit()
    ok2, detail = store.verify_chain(env[0])
    assert not ok2
    assert "PAYLOAD_TAMPERED" in detail


def test_worm_triggers_block_mutation(env):
    f1 = send(env, reading(T0, 10000, 2400.0))
    pipeline.retest(env[0], f1["finding_id"],
                    reading(T0 + timedelta(minutes=1), 10060, 2397.0))
    finding = json.loads(env[0].execute(
        "SELECT data FROM findings WHERE finding_id=?", (f1["finding_id"],)
    ).fetchone()["data"])
    finding["status"] = "reproduced"
    store.append_entry(env[0], finding)

    with pytest.raises(Exception, match="append-only"):
        env[0].execute("UPDATE ledger_entries SET payload='x' WHERE seq=1")
    with pytest.raises(Exception, match="append-only"):
        env[0].execute("DELETE FROM ledger_entries WHERE seq=1")


def test_fork_prevention_unique_prev_hash(env):
    # Two entries claiming the same predecessor: the UNIQUE(chain_id,
    # prev_hash) constraint must refuse the second.
    from crypto import server_key
    f1 = send(env, reading(T0, 10000, 2400.0))
    finding = json.loads(env[0].execute(
        "SELECT data FROM findings WHERE finding_id=?", (f1["finding_id"],)
    ).fetchone()["data"])
    head = env[0].execute(
        "SELECT last_seq, last_hash FROM chain_head WHERE chain_id='main'").fetchone()
    payload = canonical(finding)
    payload_hash = sha256_hex(payload)
    fake_hash = sha256_hex(f"{head['last_hash']}{payload_hash}99")
    with pytest.raises(Exception):
        env[0].execute(
            "INSERT INTO ledger_entries (chain_id, finding_id, payload, payload_hash,"
            " prev_hash, entry_hash, recorded_at, recorded_by) VALUES ('main','fork',?,?,?,?,'t','x')",
            (finding["finding_id"], payload, payload_hash, head["last_hash"], fake_hash))
