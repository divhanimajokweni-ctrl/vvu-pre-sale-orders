#!/usr/bin/env python3
from fastapi.testclient import TestClient
from api.main import app
import pytest

@pytest.fixture
def client():
    return TestClient(app)

@pytest.fixture(autouse=True)
def _ensure_model():
    import os
    if not os.path.exists("mlops/vae_factory.pt"):
        pytest.skip("Model not trained. Run python mlops/train_vae.py first")

def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True

def test_twin_normal(client):
    r = client.post("/twin/pipe-01", json={
        "pipe_id": "pipe-01",
        "pressure_bar": 4.2,
        "temperature_c": 68.0,
        "vibration_mm_s": 1.2,
        "validator_status": "PASS"
    })
    assert r.status_code == 200
    data = r.json()
    assert data["state"] in ["PASS", "SUSPECT"]
    assert data["vae_flag"] in ["NORMAL", "SUSPECT"]
    assert data["pipe_id"] == "pipe-01"

def test_twin_fail_never_flipped(client):
    r = client.post("/twin/pipe-01", json={
        "pipe_id": "pipe-01",
        "pressure_bar": 4.2,
        "temperature_c": 68.0,
        "vibration_mm_s": 1.2,
        "validator_status": "FAIL"
    })
    assert r.status_code == 200
    data = r.json()
    assert data["state"] == "FAIL", f"FAIL was flipped to {data['state']}"
