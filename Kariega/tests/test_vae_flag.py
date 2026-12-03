#!/usr/bin/env python3
"""Basic VAE flag tests — deterministic."""

import pandas as pd
from mlops.serve_vae import score

def test_normal_is_normal():
    df = pd.DataFrame([{"pressure": 4.2, "temperature": 68.0, "vibration": 1.2}])
    r = score(df)[0]
    assert r["flag"] == "NORMAL", f"Normal flagged as {r['flag']}, err={r['error']}"

def test_leak_is_suspect():
    df = pd.DataFrame([{"pressure": 2.0, "temperature": 85.0, "vibration": 5.0}])
    r = score(df)[0]
    assert r["flag"] == "SUSPECT", f"Leak flagged as {r['flag']}, err={r['error']}"

def test_deterministic():
    df = pd.DataFrame([{"pressure": 4.2, "temperature": 68.0, "vibration": 1.2}])
    e1 = score(df)[0]["error"]
    e2 = score(df)[0]["error"]
    assert e1 == e2, f"Not deterministic: {e1} vs {e2}"
