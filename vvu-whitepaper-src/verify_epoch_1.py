#!/usr/bin/env python3
"""KARIEGA-EPOCH-01 - independent verifier.

Re-derives everything from the closed pack plus the hash-verified witness:
  1. Genesis file hash vs the chain anchor (receipt 1 prev_hash)
  2. Full hash chain, link by link, from the anchor
  3. ProofLog.hash file vs recomputed head and count
  4. Every scoreable receipt re-scored; errors matched digit for digit
  5. Scoring run twice (determinism)
  6. Verdict legality (PARKED / SUSPECT / SENSOR_ABSENT; FAIL forbidden)
  7. Drop-probe emptiness (no interpolated zeros)
  8. Projection and Evidence hashes vs the register
  9. Folder hash (5 artifacts, register excluded) vs the register
  10. Provenance labels present on every receipt

Exit code 0 = the pack verifies. Anything else = it does not.
Usage: python3 verify_epoch_1.py [pack_dir]
"""
import csv
import hashlib
import json
import os
import re
import sys
from pathlib import Path

KARIEGA = Path("/home/z/my-project/Kariega")
PACK = Path(sys.argv[1] if len(sys.argv) > 1 else
            "/home/z/my-project/download/Kariega_Epoch_1_Locked")
EPOCH_ID = "KARIEGA-EPOCH-01"

os.chdir(KARIEGA)
sys.path.insert(0, str(KARIEGA))


def sha256_file(p) -> str:
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}" + (f" - {detail}" if detail else ""))


print(f"=== VERIFY {EPOCH_ID} @ {PACK} ===")

# ------------------------------------------------------------------ files ---
five = ["Epoch_1_Genesis.json", "Epoch_1_ProofLog.csv", "Epoch_1_ProofLog.hash",
        "Epoch_1_Projection.pdf", "Epoch_1_Evidence.xlsx",
        "Epoch_1_Provenance_Register.md"]
check("all six pack artifacts present",
      all((PACK / f).exists() for f in five),
      ", ".join(f for f in five if not (PACK / f).exists()) or "6 of 6")

genesis = json.loads((PACK / "Epoch_1_Genesis.json").read_text())
GEN_H = sha256_file(PACK / "Epoch_1_Genesis.json")
w = genesis["witness"]

# ------------------------------------------------- witness vs Genesis hashes --
model_ok = (
    sha256_file(KARIEGA / "mlops/vae_factory.pt") == w["weights_sha256"]
    and sha256_file(KARIEGA / "mlops/normalizer.pt") == w["normalizer_sha256"]
    and sha256_file(KARIEGA / "mlops/threshold.txt") == w["threshold_file_sha256"]
    and sha256_file(KARIEGA / "mlops/scalers.json") == w["scalers_sha256"]
    and float((KARIEGA / "mlops/threshold.txt").read_text().strip()) == w["threshold"]
)
check("witness model + threshold verify against Genesis hashes", model_ok)

# ---------------------------------------------------------------- receipts --
with open(PACK / "Epoch_1_ProofLog.csv", newline="", encoding="utf-8") as f:
    receipts = list(csv.DictReader(f))
FIELDS = ["seq", "timestamp", "sensor_id", "receipt_type", "pressure_bar",
          "temperature_c", "vibration_mm_s", "error", "verdict", "source",
          "split", "prev_hash"]

# 1. anchor
check("Genesis hash == chain anchor (receipt 1 prev_hash)",
      receipts[0]["prev_hash"] == GEN_H, GEN_H[:16] + "...")

# 2. chain
prev, breaks = GEN_H, 0
for r in receipts:
    expect = hashlib.sha256(
        ("|".join([EPOCH_ID] + [r[k] for k in FIELDS])).encode("utf-8")
    ).hexdigest()
    if r["prev_hash"] != prev or r["hash"] != expect:
        breaks += 1
    prev = r["hash"]
check(f"hash chain verifies ({len(receipts)} receipts)", breaks == 0,
      f"{breaks} breaks")

# 3. head file
head_txt = (PACK / "Epoch_1_ProofLog.hash").read_text().strip().splitlines()
check("ProofLog.hash == recomputed head + count",
      head_txt[0] == receipts[-1]["hash"] and head_txt[1] == f"receipts={len(receipts)}",
      f"head {receipts[-1]['hash'][:16]}...")

# 4+5. re-score, twice
import pandas as pd  # noqa: E402
from mlops.serve_vae import score  # noqa: E402

df = pd.DataFrame(receipts)
sc = df[df["receipt_type"].isin(["STREAM", "FAULT_PROBE"])].copy()
sc["pressure"] = sc["pressure_bar"].astype(float)
sc["temperature"] = sc["temperature_c"].astype(float)
sc["vibration"] = sc["vibration_mm_s"].astype(float)
res_a = score(sc[["pressure", "temperature", "vibration"]])
res_b = score(sc[["pressure", "temperature", "vibration"]])
check("scoring is deterministic (two runs identical)", res_a == res_b)
mismatch = sum(1 for (_, row), out in zip(sc.iterrows(), res_a)
               if f'{out["error"]:.6f}' != row["error"])
check(f"re-scored errors match ProofLog ({len(sc)} scoreable)", mismatch == 0,
      f"{mismatch} mismatches")

# 6. verdict legality
legal = set(df["verdict"]) <= {"PARKED", "SUSPECT", "SENSOR_ABSENT"} and "FAIL" not in set(df["verdict"])
check("verdicts legal (PARKED/SUSPECT/SENSOR_ABSENT; FAIL forbidden)", legal,
      ", ".join(sorted(set(df["verdict"]))))

# 7. drop probe emptiness
drop = df[df["receipt_type"] == "DROP_PROBE"].iloc[0]
check("drop probe: empty channels, empty error, SENSOR_ABSENT",
      drop["pressure_bar"] == "" and drop["temperature_c"] == ""
      and drop["vibration_mm_s"] == "" and drop["error"] == ""
      and drop["verdict"] == "SENSOR_ABSENT")

# 10. labels
labels_ok = set(df["source"]) <= {"SIM", "SIM-PROBE"} and len(df) == 107
check("every receipt carries a provenance label (SIM / SIM-PROBE)", labels_ok,
      ", ".join(sorted(set(df["source"]))))

# ------------------------------------------- register hashes + folder hash --
reg = (PACK / "Epoch_1_Provenance_Register.md").read_text()


def reg_hash(pattern):
    m = re.search(pattern, reg)
    return m.group(1) if m else None


proj_h = sha256_file(PACK / "Epoch_1_Projection.pdf")
ev_h = sha256_file(PACK / "Epoch_1_Evidence.xlsx")
h = hashlib.sha256()
for name in five[:5]:
    h.update((PACK / name).read_bytes())
folder_h = h.hexdigest()

check("register records Projection sha256 correctly",
      reg_hash(r"Epoch_1_Projection\.pdf \| `([0-9a-f]{64})`") == proj_h)
check("register records Evidence sha256 correctly",
      reg_hash(r"Epoch_1_Evidence\.xlsx \| `([0-9a-f]{64})`") == ev_h)
check("register records folder hash correctly (5 artifacts, register excluded)",
      f"**`{folder_h}`**" in reg)

# held-out honesty
held = df[(df["split"] == "HELDOUT")]
held_false = int((held["verdict"] == "SUSPECT").sum())
check("held-out false alarms counted and reported",
      f"{held_false} of {len(held)}" in reg, f"{held_false} of {len(held)}")

# tandem status
check("tandem status PROSPECTIVE only (no engagement claimed)",
      "PROSPECTIVE" in reg and "not engaged" in reg.lower())
check("v1.2 study referenced; v1.1 declared not circulated",
      "Study_v1.2" in reg and "NOT circulated" in reg.replace("not circulated", "NOT circulated"))

n_pass = sum(1 for _, ok, _ in results if ok)
print(f"\n{'ALL CHECKS PASSED' if n_pass == len(results) else 'VERIFICATION FAILED'}: "
      f"{n_pass}/{len(results)}")
print(f"folder sha256 = {folder_h}")
sys.exit(0 if n_pass == len(results) else 1)
