#!/usr/bin/env python3
from pydantic import BaseModel
from typing import Literal

class TelemetryIn(BaseModel):
    pipe_id: str
    pressure_bar: float
    temperature_c: float
    vibration_mm_s: float
    validator_status: Literal["PASS", "FAIL"]

class TwinOut(BaseModel):
    pipe_id: str
    pressure_bar: float
    state: Literal["PASS", "SUSPECT", "FAIL"]
    vae_flag: Literal["NORMAL", "SUSPECT"]
    reconstruction_error: float
