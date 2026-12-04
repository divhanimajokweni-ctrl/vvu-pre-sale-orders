#!/usr/bin/env python3
"""Kariega Twin API — ATLAS owns API. Sensor is truth."""

from fastapi import FastAPI
from api.schemas import TelemetryIn, TwinOut
from mlops.serve_vae import score
from validate.validator import validate

app = FastAPI(title="Kariega Twin")

@app.get("/health")
def health():
    return {"ok": True}

@app.post("/twin/pipe-01", response_model=TwinOut)
def twin(body: TelemetryIn):
    v = score(body.pressure_bar, body.temperature_c, body.vibration_mm_s)
    result = validate(body.validator_status, v["flag"])
    return TwinOut(
        pipe_id=body.pipe_id,
        pressure_bar=body.pressure_bar,
        state=result["state"],
        vae_flag=v["flag"],
        reconstruction_error=v["reconstruction_error"],
    )
