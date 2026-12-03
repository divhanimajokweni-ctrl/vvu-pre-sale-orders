#!/usr/bin/env python3
"""
LIFE TWIN - Ingest stage.

Reads (a) repo files for context, (b) org data CSVs dropped into data/raw/,
and (c) live sensor placeholders (ESP32 / iTALK-200) into one normalised
artifact at data/processed/latest.json that the train + infer stages consume.

This is the FIRST step of the MLOps loop:
    ingest.py -> train.py (PyTorch) -> infer.py (FastAPI) -> 3D Twin

Usage:
    python3 src/ingest.py --source github --source org_data --source sensors
"""

from __future__ import annotations

import argparse
import glob
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # mini-services/life-twin/
RAW_DIR = ROOT / "data" / "raw"
PROC_DIR = ROOT / "data" / "processed"


def ingest_github_repos() -> list[str]:
    """Scan the repo for .py/.md/.csv/.json files (context for the runner)."""
    files: list[str] = []
    for ext in ("*.py", "*.md", "*.csv", "*.json"):
        files.extend(glob.glob(f"**/{ext}", recursive=True))
    print(f"[INGEST] Found {len(files)} repo files")
    return files


def ingest_org_data() -> list[str]:
    """Read org CSVs from data/raw/ (ESP32 / iTALK-200 exports)."""
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    data: list[str] = [str(f) for f in RAW_DIR.glob("*.csv")]
    for f in data:
        print(f"[INGEST] Reading org data: {f}")
    if not data:
        print("[INGEST] No org CSV found in data/raw/, using synthetic 5-node baseline")
    return data


def ingest_sensors() -> dict:
    """
    Placeholder for live ESP32 / iTALK-200 MQTT / Serial feeds.
    Replace with paho-mqtt subscribe or a serial reader in production.

    Returns the 5-node Gqeberha->Struandale baseline so the loop runs end-to-end
    before real sensors are connected. Tagged SIM until real hardware lands.
    """
    return {
        "N1": {"p": 5.85, "f": 142.4, "name": "Central Bird St / Donkin"},
        "N2": {"p": 5.52, "f": 138.9, "name": "North End PRV Station"},
        "N3": {"p": 5.18, "f": 135.2, "name": "Neave / Korsten Hub"},
        "N4": {"p": 4.74, "f": 112.6, "name": "Algoa Park Bulk Junction"},
        "N5": {"p": 4.36, "f": 81.4, "name": "Struandale Industrial Center"},
        "_source": "SIM_BASELINE",
    }


def main() -> int:
    p = argparse.ArgumentParser(description="LIFE TWIN ingest stage")
    p.add_argument("--source", action="append", default=[],
                   choices=["github", "org_data", "sensors"],
                   help="Which sources to ingest (repeatable).")
    args = p.parse_args()
    sources = args.source or ["github", "org_data", "sensors"]
    print(f"[INGEST] Sources: {sources}")

    out: dict = {"sources": sources}
    if "github" in sources:
        out["repo_files"] = len(ingest_github_repos())
    if "org_data" in sources:
        out["org_files"] = ingest_org_data()
    if "sensors" in sources:
        out["sensors"] = ingest_sensors()

    PROC_DIR.mkdir(parents=True, exist_ok=True)
    (PROC_DIR / "latest.json").write_text(json.dumps(out, indent=2))
    print(f"[INGEST] Done -> {PROC_DIR / 'latest.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
