#!/usr/bin/env python3
"""Runner owns this. Cleans, never mutates truth."""

import pandas as pd
from pathlib import Path

RAW = Path("data/raw/telemetry_raw.csv")
CLEAN = Path("data/clean/factory_pipe_normal.csv")
CLEAN.parent.mkdir(parents=True, exist_ok=True)

def clean():
    df = pd.read_csv(RAW)
    df = df[["timestamp", "pipe_id", "pressure_bar", "temperature_c", "vibration_mm_s", "validator_status"]]
    df = df[(df["pressure_bar"] > 0) & (df["pressure_bar"] < 10)]
    df = df[(df["temperature_c"] > 0) & (df["temperature_c"] < 150)]
    df = df.dropna()
    normal = df[df["validator_status"] == "PASS"].copy()
    normal.to_csv(CLEAN, index=False)
    print(f"Raw: {len(df)} Clean Normal: {len(normal)} -> {CLEAN}")
    return normal

if __name__ == "__main__":
    clean()
