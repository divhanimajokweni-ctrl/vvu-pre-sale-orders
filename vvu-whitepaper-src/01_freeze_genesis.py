#!/usr/bin/env python3
"""KARIEGA-EPOCH-01 / Step 1: Freeze Genesis.  [/kariega-epoch-1-genesis]

Writes Epoch_1_Genesis.json into the pack folder and prints its sha256.
Once written, this script is never run again against this pack.
Any correction requires a new epoch (KARIEGA-EPOCH-02).

Corridor note: the skill draft states 10.8 km; study v1.2 places N5 at
km 11.80 (11.8 km total). Genesis freezes the study v1.2 value and records
the discrepancy. No field-surveyed values exist yet (Phase 1 will replace
them with measured ones).
"""
import hashlib
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

KARIEGA = Path("/home/z/my-project/Kariega")
PACK = Path("/home/z/my-project/download/Kariega_Epoch_1_Locked")
PACK.mkdir(parents=True, exist_ok=True)
SAST = timezone(timedelta(hours=2))


def sha256_file(p: Path) -> str:
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


# --- Sprint 1 artifacts, hashed exactly as they stand -------------------
weights_h = sha256_file(KARIEGA / "mlops/vae_factory.pt")
normalizer_h = sha256_file(KARIEGA / "mlops/normalizer.pt")
threshold_h = sha256_file(KARIEGA / "mlops/threshold.txt")
scalers_h = sha256_file(KARIEGA / "mlops/scalers.json")
threshold = float((KARIEGA / "mlops/threshold.txt").read_text().strip())
scalers = json.loads((KARIEGA / "mlops/scalers.json").read_text())

assert f"{threshold:.4f}" == "6.2818", f"THRESHOLD DRIFT: {threshold} - refusing to freeze"

genesis = {
    "epoch_id": "KARIEGA-EPOCH-01",
    "epoch_index": 1,
    "genesis_state": "FROZEN",
    "immutability_rule": "Once written, never edited. Any correction requires a new epoch (KARIEGA-EPOCH-02). Closed means closed.",
    "window": {
        "start": "2026-11-23T00:00:00+02:00",
        "end": "2026-11-29T23:59:59+02:00",
        "duration_days": 7,
        "timezone": "Africa/Johannesburg",
        "note": "The epoch claim window. Receipts carry their own true ingested timestamps (2026-11-28); the window is the boundary of what this epoch may contain."
    },
    "twin": {
        "pipe_id": "pipe-01",
        "corridor": "Bird Street headworks -> Richmond Hill -> Neave/Korsten -> Struandale South -> Struandale/Kariega",
        "nodes": [
            {"node": "N1", "name": "Bird Street headworks", "chainage_km": 0.00, "pressure_bar": 4.80},
            {"node": "N2", "name": "Richmond Hill", "chainage_km": 2.45, "pressure_bar": None},
            {"node": "N3", "name": "Neave/Korsten", "chainage_km": 6.10, "pressure_bar": 4.25},
            {"node": "N4", "name": "Struandale South", "chainage_km": 9.65, "pressure_bar": None},
            {"node": "N5", "name": "Struandale/Kariega", "chainage_km": 11.80, "pressure_bar": 3.70}
        ],
        "length_km": 11.8,
        "material": "DN300 uPVC",
        "provenance": "SIM / design values, not field-surveyed. Source: study v1.2 corridor specification. NOTE: skill draft stated 10.8 km; study v1.2 places N5 at km 11.80. Genesis freezes the study v1.2 value; discrepancy recorded in the Provenance Register."
    },
    "witness": {
        "model_type": "deterministic VAE (z = mu, no reparameterisation sampling)",
        "architecture": "encoder 3-16-8 (ReLU) -> latent mu 8-2, logvar 8-2 -> decoder 2-8-3 (ReLU); forward returns decoder(z = mu)",
        "weights_file": "Kariega/mlops/vae_factory.pt",
        "weights_sha256": weights_h,
        "normalizer_file": "Kariega/mlops/normalizer.pt",
        "normalizer_sha256": normalizer_h,
        "threshold_file": "Kariega/mlops/threshold.txt",
        "threshold_file_sha256": threshold_h,
        "threshold": threshold,
        "threshold_rule": "q95(train_errors) x 3.0, derived from the 70-row train split only",
        "scalers_file": "Kariega/mlops/scalers.json",
        "scalers_sha256": scalers_h,
        "scalers": scalers,
        "training_config": {
            "epochs": 100,
            "optimizer": "Adam",
            "learning_rate": 0.001,
            "loss": "mean reconstruction MSE + 0.1 x KL",
            "train_rows": 70,
            "heldout_rows": 30,
            "split_random_state": 42,
            "sprint1_train_statistics": {
                "median": 0.5044, "mean": 0.7899, "max": 4.4216,
                "q95": 2.0939, "q99": 3.1681, "threshold": 6.2818,
                "note": "As logged in the Sprint 1 run log (2026-11-28). The fold recomputes epoch statistics independently from the ProofLog."
            }
        },
        "verdict_rules": {
            "allowed_verdicts": ["PARKED", "SUSPECT", "SENSOR_ABSENT"],
            "vae_may_output": ["SUSPECT"],
            "vae_never_outputs": ["FAIL"],
            "fail_authority": "Only a human with evidence can output FAIL. No FAIL verdict exists in Epoch 1 because no human review occurred; none is invented."
        }
    },
    "data_type": "SIM",
    "data_type_rule": "One epoch = one data type. Epoch 1 is SIM only. No REAL and no ILLUSTRATIVE receipts are admitted.",
    "sprint1_provenance": {
        "run_date": "2026-11-28",
        "run_log": "Kariega_run_log_2026-11-28.txt",
        "stream_source": "Kariega/data/raw/telemetry_raw.csv - 100 rows, pipe-01, SIM (generated by src/ingest/fetch_telemetry.py)",
        "heldout_manifest": "Kariega/data/clean/heldout_normal.csv - 30 rows (train_test_split, random_state 42)",
        "severity_probes": "Sprint 1 bench sweep: 4.2 / 3.8 / 3.4 / 2.7 / 2.1 / 0.5 bar at 68.0 C, 1.2 mm/s",
        "labels": "SIM: not hardware. No number in this epoch is a hardware measurement."
    },
    "fold_rule": "Projection = fold(Genesis, ProofLog, Epoch). Twin state is never stored; every statistic and every plate is regenerated from Genesis + ProofLog alone. If the Projection does not match the ProofLog, the epoch FAILS and is not locked.",
    "hash_chain_rule": {
        "anchor": "sha256 of this Genesis file (Epoch_1_Genesis.json), computed over its exact bytes; equals prev_hash of receipt 1",
        "receipt_hash": "sha256 of the string 'KARIEGA-EPOCH-01|seq|timestamp|sensor_id|receipt_type|pressure_bar|temperature_c|vibration_mm_s|error|verdict|source|split|prev_hash' (fields joined by '|', UTF-8; empty fields stay empty - never zero-filled)",
        "head": "the hash of the last receipt; recorded in Epoch_1_ProofLog.hash together with the receipt count"
    },
    "study_reference": "The_Witness_and_the_Corpus_Kariega_C2C_Study_v1.2.pdf - the referenced study. v1.1 is superseded and is not circulated.",
    "tandem_status": "PROSPECTIVE. Prof. Giovanni Poggi and Dr. Ongama Mtimka are NOT engaged with this work. No collaboration, endorsement, supervision, or affiliation is claimed. Status stated plainly.",
    "prepared_by": "Mihle Iviwe Majokweni - Director and Chief, Venture Vision Ubuntu; sole author of the referenced study; convener of the Kariega Working Group.",
    "frozen_at": datetime.now(SAST).isoformat(timespec="seconds")
}

path = PACK / "Epoch_1_Genesis.json"
path.write_text(json.dumps(genesis, indent=2) + "\n", encoding="utf-8")

print("=== STEP 1: FREEZE GENESIS ===")
print(f"FROZEN  {path}")
print(f"genesis_sha256 = {sha256_file(path)}")
print(f"threshold frozen = {threshold} (rule: q95 x 3.0, train split only)")
print("data_type = SIM (one type only)")
print("Genesis is closed. Corrections require KARIEGA-EPOCH-02.")
