#!/usr/bin/env python3
"""Runner owns this. Reads hardware, writes RAW only. SIM for Sprint 1."""

import csv
import time
import random
from datetime import datetime, timezone
from pathlib import Path

OUT = Path("data/raw/telemetry_raw.csv")
OUT.parent.mkdir(parents=True, exist_ok=True)

def read_sensor():
    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "pipe_id": "pipe-01",
        "pressure_bar": round(random.gauss(4.2, 0.15), 3),
        "temperature_c": round(random.gauss(68, 2), 2),
        "vibration_mm_s": round(random.gauss(1.2, 0.3), 3),
        "valve_state": "OPEN",
        "validator_status": "PASS",
    }

if __name__ == "__main__":
    fieldnames = ["timestamp", "pipe_id", "pressure_bar", "temperature_c", "vibration_mm_s", "valve_state", "validator_status"]
    write_header = not OUT.exists()
    with open(OUT, "a", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        if write_header: w.writeheader()
        for _ in range(100):
            w.writerow(read_sensor())
            time.sleep(0.01)
    print(f"Wrote 100 rows -> {OUT}")
