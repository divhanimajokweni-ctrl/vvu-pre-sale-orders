#!/usr/bin/env python3
"""Evidence tests — held-out, severity sweep, determinism."""

import pandas as pd
import numpy as np
from mlops.serve_vae import score

def test_heldout_false_alarm_rate():
    df = pd.read_csv("data/clean/heldout_normal.csv")
    out = score(df)
    flags = [o["flag"] for o in out]
    false_alarms = flags.count("SUSPECT")
    rate = false_alarms / len(df)
    samples_per_day = 1440  # 1/min, change to your real cadence
    fapd = rate * samples_per_day
    print(f"\nHeld-out: {len(df)} rows, False alarms: {false_alarms} ({rate:.1%})")
    print(f"False alarms per day (1/min): {fapd:.2f}")
    print(f"Threshold used: {out[0]['threshold']:.4f}")
    assert rate < 0.05, f"Too many false alarms on held-out: {rate:.1%}"

def test_severity_sweep():
    # FIX: vibration 1.2 matches SIM, not 0.1
    base = {"pressure": 4.2, "temperature": 68.0, "vibration": 1.2}
    severities = [
        ("normal", 4.2),
        ("tiny -10%", 3.8),
        ("small -20%", 3.4),
        ("moderate -35%", 2.7),
        ("large -50%", 2.1),
        ("leak -88%", 0.5),
    ]
    print("\n--- Severity Sweep ---")
    for name, p in severities:
        df = pd.DataFrame([{**base, "pressure": p}])
        out = score(df)[0]
        print(f"{name:15} pressure={p:.1f} err={out['error']:.2f} flag={out['flag']} thresh={out['threshold']:.2f}")
    normal_result = score(pd.DataFrame([{**base, "pressure": 4.2}]))[0]
    leak_result = score(pd.DataFrame([{**base, "pressure": 0.5}]))[0]
    assert normal_result["flag"] == "NORMAL", f"Normal flagged SUSPECT: err={normal_result['error']}"
    assert leak_result["flag"] == "SUSPECT", f"Leak flagged NORMAL: err={leak_result['error']}"

def test_deterministic():
    df = pd.DataFrame([{"pressure": 4.2, "temperature": 68.0, "vibration": 1.2}])
    e1 = score(df)[0]["error"]
    e2 = score(df)[0]["error"]
    assert e1 == e2, f"Not deterministic: {e1} vs {e2}"

def test_validator_still_blocks():
    from validate.validator import validate
    assert validate("FAIL", "NORMAL")["state"] == "FAIL"
    assert validate("FAIL", "SUSPECT")["state"] == "FAIL"
    assert validate("PASS", "NORMAL")["state"] == "PASS"
    assert validate("PASS", "SUSPECT")["state"] == "SUSPECT"
