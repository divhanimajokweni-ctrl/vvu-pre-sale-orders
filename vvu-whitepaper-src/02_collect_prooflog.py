#!/usr/bin/env python3
"""KARIEGA-EPOCH-01 / Steps 2+3: Collect ProofLog, run the Witness.

[/kariega-epoch-1-prooflog]

Reads ONLY:
  - Epoch_1_Genesis.json (frozen) - and verifies every model file hash
    against it before a single receipt is scored
  - the Sprint 1 SIM stream (Kariega/data/raw/telemetry_raw.csv)
  - the held-out manifest (Kariega/data/clean/heldout_normal.csv)
  - the severity-probe definitions declared in Genesis

Writes (into the pack):
  - Epoch_1_ProofLog.csv   append-only, hash-chained, anchored to Genesis
  - Epoch_1_ProofLog.hash  head hash + receipt count

Receipt schema (canonical, hash-relevant order):
  seq, timestamp, sensor_id, receipt_type, pressure_bar, temperature_c,
  vibration_mm_s, error, verdict, source, split, prev_hash, hash

Verdicts: PARKED | SUSPECT | SENSOR_ABSENT only. The VAE never outputs FAIL.
The drop-probe receipt carries EMPTY channels and EMPTY error - never zero.
"""
import csv
import hashlib
import json
import os
import sys
from pathlib import Path

import pandas as pd

KARIEGA = Path("/home/z/my-project/Kariega")
PACK = Path("/home/z/my-project/download/Kariega_Epoch_1_Locked")
BUILD = Path("/home/z/my-project/epoch_1_build")
BUILD.mkdir(exist_ok=True)
EPOCH_ID = "KARIEGA-EPOCH-01"

os.chdir(KARIEGA)
sys.path.insert(0, str(KARIEGA))
from mlops.serve_vae import score  # noqa: E402


def sha256_file(p) -> str:
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def receipt_hash(fields: list) -> str:
    return hashlib.sha256("|".join(fields).encode("utf-8")).hexdigest()


# ---------------------------------------------------------------- load Genesis
genesis = json.loads((PACK / "Epoch_1_Genesis.json").read_text())
genesis_h = sha256_file(PACK / "Epoch_1_Genesis.json")
w = genesis["witness"]

# ------------------------------------------------ verify every declared hash ---
checks = [
    (KARIEGA / "mlops/vae_factory.pt", w["weights_sha256"], "weights"),
    (KARIEGA / "mlops/normalizer.pt", w["normalizer_sha256"], "normalizer"),
    (KARIEGA / "mlops/threshold.txt", w["threshold_file_sha256"], "threshold file"),
    (KARIEGA / "mlops/scalers.json", w["scalers_sha256"], "scalers"),
]
for path, declared, name in checks:
    actual = sha256_file(path)
    assert actual == declared, f"HASH MISMATCH on {name}: {actual} != {declared}"
threshold = w["threshold"]
assert threshold == 6.281781435012817, f"threshold value drift: {threshold}"

# ---------------------------------------------------------------- the stream --
raw = pd.read_csv(KARIEGA / "data/raw/telemetry_raw.csv")
raw = raw.sort_values("timestamp").reset_index(drop=True)
assert len(raw) == 100 and raw["pipe_id"].nunique() == 1
assert set(raw["validator_status"]) == {"PASS"}

held = pd.read_csv(KARIEGA / "data/clean/heldout_normal.csv")
held_ts = set(held["timestamp"])
assert len(held_ts) == 30

# witness scores the stream TWICE - determinism is asserted, not assumed
cols = ["pressure_bar", "temperature_c", "vibration_mm_s"]
res_a = score(raw[cols])
res_b = score(raw[cols])
assert res_a == res_b, "NON-DETERMINISTIC SCORING - refusing to build ProofLog"

# held-out cross-check: same rows, scored as the held-out manifest
held_res = score(held[["pressure", "temperature", "vibration"]])
held_err_by_ts = {ts: f'{r["error"]:.6f}' for ts, r in zip(held["timestamp"], held_res)}

# ---------------------------------------------------------------- probes ------
PROBES = [
    ("normal", 4.2), ("tiny -10%", 3.8), ("small -20%", 3.4),
    ("moderate -35%", 2.7), ("large -50%", 2.1), ("leak -88%", 0.5),
]
probe_df = pd.DataFrame(
    [{"pressure": p, "temperature": 68.0, "vibration": 1.2} for _, p in PROBES]
)
probe_res = score(probe_df)

# ---------------------------------------------------------------- build rows --
CSV_COLS = ["seq", "timestamp", "sensor_id", "receipt_type", "pressure_bar",
            "temperature_c", "vibration_mm_s", "error", "verdict", "source",
            "split", "prev_hash", "hash"]

rows = []
prev = genesis_h  # the chain is anchored to the frozen Genesis


def emit(timestamp, sensor_id, rtype, p, t, v, err, verdict, source, split):
    global prev
    seq = len(rows) + 1
    fields = [EPOCH_ID, str(seq), timestamp, sensor_id, rtype, p, t, v, err,
              verdict, source, split, prev]
    h = receipt_hash(fields)
    rows.append({"seq": seq, "timestamp": timestamp, "sensor_id": sensor_id,
                 "receipt_type": rtype, "pressure_bar": p, "temperature_c": t,
                 "vibration_mm_s": v, "error": err, "verdict": verdict,
                 "source": source, "split": split, "prev_hash": prev, "hash": h})
    prev = h


# 1) the SIM stream, in ingested timestamp order
for i, r in raw.iterrows():
    err = f'{res_a[i]["error"]:.6f}'
    flag = res_a[i]["flag"]
    assert flag in ("NORMAL", "SUSPECT")
    verdict = "SUSPECT" if flag == "SUSPECT" else "PARKED"
    ts = r["timestamp"]
    split = "HELDOUT" if ts in held_ts else "TRAIN"
    # held-out cross-check: the manifest must agree with the stream, digit for digit
    if split == "HELDOUT":
        assert held_err_by_ts[ts] == err, f"held-out mismatch at {ts}"
    emit(ts, r["pipe_id"], "STREAM", f'{r["pressure_bar"]:.3f}',
         f'{r["temperature_c"]:.2f}', f'{r["vibration_mm_s"]:.3f}', err,
         verdict, "SIM", split)

# 2) the six severity probes (SIM-PROBE; nominal bench timestamps, see register)
for k, ((name, p), pr) in enumerate(zip(PROBES, probe_res)):
    err = f'{pr["error"]:.6f}'
    verdict = "SUSPECT" if pr["flag"] == "SUSPECT" else "PARKED"
    emit(f"2026-11-28T15:30:0{k}+00:00", "pipe-01", "FAULT_PROBE", f"{p:.3f}",
         "68.00", "1.200", err, verdict, "SIM-PROBE", "BENCH")

# 3) one sensor-drop probe: EMPTY channels, EMPTY error, never zero
emit("2026-11-28T15:30:06+00:00", "pipe-01", "DROP_PROBE", "", "", "", "",
     "SENSOR_ABSENT", "SIM-PROBE", "BENCH")

assert len(rows) == 107
assert all("|" not in str(v) for row in rows for v in row.values())

# ---------------------------------------------------------------- write pack --
csv_path = PACK / "Epoch_1_ProofLog.csv"
with open(csv_path, "w", newline="\n", encoding="utf-8") as f:
    wtr = csv.DictWriter(f, fieldnames=CSV_COLS, lineterminator="\n")
    wtr.writeheader()
    wtr.writerows(rows)

head = rows[-1]["hash"]
hash_path = PACK / "Epoch_1_ProofLog.hash"
hash_path.write_text(f"{head}\nreceipts={len(rows)}\n", encoding="utf-8")

# ---------------------------------------------------------------- report ------
n_verdict = {v: sum(1 for r in rows if r["verdict"] == v)
             for v in ("PARKED", "SUSPECT", "SENSOR_ABSENT")}
n_split = {s: sum(1 for r in rows if r["split"] == s)
           for s in ("TRAIN", "HELDOUT", "BENCH")}
held_false = sum(1 for r in rows if r["split"] == "HELDOUT" and r["verdict"] == "SUSPECT")
stream_false = sum(1 for r in rows if r["receipt_type"] == "STREAM" and r["verdict"] == "SUSPECT")

report = {
    "genesis_sha256": genesis_h,
    "prooflog_head": head,
    "receipts": len(rows),
    "verdict_counts": n_verdict,
    "split_counts": n_split,
    "heldout_false_alarms": held_false,
    "stream_false_alarms": stream_false,
    "determinism": "score(stream) run twice - identical, digit for digit",
    "threshold_used": threshold,
    "threshold_retuned": False,
}
(BUILD / "prooflog_build.json").write_text(json.dumps(report, indent=2))

print("=== STEP 2+3: PROOFLOG COLLECTED, WITNESS RUN ===")
print(f"anchor (genesis sha256) : {genesis_h}")
print(f"receipts                : {len(rows)} (100 STREAM + 6 FAULT_PROBE + 1 DROP_PROBE)")
print(f"chain head              : {head}")
print(f"verdicts                : {n_verdict}")
print(f"splits                  : {n_split}")
print(f"held-out false alarms   : {held_false} of 30  (Sprint 1 target: 0 of 30)")
print(f"full-stream SUSPECT     : {stream_false} of 100")
print(f"threshold               : {threshold} - NOT retuned")
print("VAE outputs: PARKED / SUSPECT / SENSOR_ABSENT only. No FAIL. FAIL is human-only.")
