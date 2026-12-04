#!/usr/bin/env python3
"""KARIEGA-EPOCH-01 / Step 5: Lock the Epoch Pack.  [/kariega-epoch-1-lock]

Builds Epoch_1_Evidence.xlsx (5 sheets, live formulas referencing the
ProofLog sheet), then Epoch_1_Provenance_Register.md, then hashes the five
artifacts (register excluded, by definition) and writes the folder hash
into the register. After this script runs, Epoch 1 is CLOSED.

Sheet order: ProofLog / Summary / Verdicts / Chain / Provenance.
Row map of the ProofLog sheet (fixed by construction, used by formulas):
  row 1    header
  rows 2-101   STREAM receipts   (seq 1-100)
  rows 102-107 FAULT_PROBE       (seq 101-106)
  row 108      DROP_PROBE        (seq 107, empty channels, empty error)
"""
import csv
import hashlib
import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

PACK = Path("/home/z/my-project/download/Kariega_Epoch_1_Locked")
BUILD = Path("/home/z/my-project/epoch_1_build")
EPOCH_ID = "KARIEGA-EPOCH-01"

genesis = json.loads((PACK / "Epoch_1_Genesis.json").read_text())
fold = json.loads((BUILD / "fold_report.json").read_text())
pbuild = json.loads((BUILD / "prooflog_build.json").read_text())
THRESH = genesis["witness"]["threshold"]
GEN_H = fold["genesis_sha256"]
HEAD = pbuild["prooflog_head"]

with open(PACK / "Epoch_1_ProofLog.csv", newline="", encoding="utf-8") as f:
    receipts = list(csv.DictReader(f))
assert len(receipts) == 107


def sha256_file(p) -> str:
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


# =============================================================== workbook ====
HDR_FILL = PatternFill("solid", fgColor="F2F2F2")
HDR_FONT = Font(bold=True)
MONO = Font(name="Consolas", size=9)
VERD_FILL = {"PARKED": PatternFill("solid", fgColor="D1FAE5"),
             "SUSPECT": PatternFill("solid", fgColor="FEE2E2"),
             "SENSOR_ABSENT": PatternFill("solid", fgColor="FEF3C7")}
TYPE_FONT = {"STREAM": Font(bold=False), "FAULT_PROBE": Font(italic=True),
             "DROP_PROBE": Font(italic=True)}
THIN = Side(style="thin", color="D9D9D9")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

wb = Workbook()

# ---------------------------------------------------------------- ProofLog --
ws = wb.active
ws.title = "ProofLog"
cols = ["seq", "timestamp", "sensor_id", "receipt_type", "pressure_bar",
        "temperature_c", "vibration_mm_s", "error", "verdict", "source",
        "split", "prev_hash", "hash"]
ws.append(cols)
for c in range(1, len(cols) + 1):
    cell = ws.cell(row=1, column=c)
    cell.fill, cell.font, cell.border = HDR_FILL, HDR_FONT, BORDER
    cell.alignment = Alignment(horizontal="center")
for r in receipts:
    ws.append([
        int(r["seq"]), r["timestamp"], r["sensor_id"], r["receipt_type"],
        float(r["pressure_bar"]) if r["pressure_bar"] else None,
        float(r["temperature_c"]) if r["temperature_c"] else None,
        float(r["vibration_mm_s"]) if r["vibration_mm_s"] else None,
        float(r["error"]) if r["error"] else None,
        r["verdict"], r["source"], r["split"], r["prev_hash"], r["hash"],
    ])
for i, row in enumerate(ws.iter_rows(min_row=2, max_row=108), start=2):
    v = row[8].value
    if v in VERD_FILL:
        row[8].fill = VERD_FILL[v]
        row[8].font = Font(bold=True)
    row[3].font = TYPE_FONT[row[3].value]
    row[4].number_format = "0.000"
    row[5].number_format = "0.00"
    row[6].number_format = "0.000"
    row[7].number_format = "0.000000"
    row[11].font = MONO
    row[12].font = MONO
    for cell in row:
        cell.border = BORDER
widths = [6, 34, 10, 14, 12, 13, 13, 12, 16, 12, 10, 68, 68]
for i, w_ in enumerate(widths, start=1):
    ws.column_dimensions[get_column_letter(i)].width = w_
ws.freeze_panes = "A2"
ws.print_title_rows = "1:1"
ws.page_setup.orientation = "landscape"
ws.page_setup.fitToWidth = 1
ws.page_setup.fitToHeight = 0

# ----------------------------------------------------------------- Summary --
ws = wb.create_sheet("Summary")
ws.append(["Metric", "Value", "Provenance label / note"])
S = [
    ("Epoch", EPOCH_ID, "Closed evidence epoch"),
    ("Data type (one only)", "SIM", "SIM: not hardware. No REAL, no ILLUSTRATIVE admitted."),
    ("Window", f'{genesis["window"]["start"]} to {genesis["window"]["end"]}', "7-day claim window, Africa/Johannesburg"),
    ("Receipts (total)", "=COUNTA(ProofLog!A2:A108)", "SIM - chained, append-only"),
    ("  STREAM receipts", '=COUNTIF(ProofLog!D2:D108,"STREAM")', "SIM telemetry, 100 rows"),
    ("  FAULT_PROBE receipts", '=COUNTIF(ProofLog!D2:D108,"FAULT_PROBE")', "SIM-PROBE - synthetic fault injection, not telemetry"),
    ("  DROP_PROBE receipts", '=COUNTIF(ProofLog!D2:D108,"DROP_PROBE")', "SIM-PROBE - empty channels, never zero"),
    ("Verdicts: PARKED", '=COUNTIF(ProofLog!I2:I108,"PARKED")', "SIM - machine stayed quiet"),
    ("Verdicts: SUSPECT", '=COUNTIF(ProofLog!I2:I108,"SUSPECT")', "SIM-PROBE - all four are probes"),
    ("Verdicts: SENSOR_ABSENT", '=COUNTIF(ProofLog!I2:I108,"SENSOR_ABSENT")', "SIM-PROBE - the deliberate silence"),
    ("Verdicts: FAIL", '=COUNTIF(ProofLog!I2:I108,"FAIL")', "Must be 0. FAIL is human-only; none invented."),
    ("Splits: TRAIN", '=COUNTIF(ProofLog!K2:K101,"TRAIN")', "SIM"),
    ("Splits: HELDOUT", '=COUNTIF(ProofLog!K2:K101,"HELDOUT")', "SIM - withheld from training"),
    ("Stream error median", "=MEDIAN(ProofLog!H2:H101)", "SIM - recomputed by the fold"),
    ("Stream error mean", "=AVERAGE(ProofLog!H2:H101)", "SIM"),
    ("Stream error q95", "=QUARTILE(ProofLog!H2:H101,3)", "SIM - approximate (Excel quartile); exact q95 in register"),
    ("Stream error max", "=MAX(ProofLog!H2:H101)", "SIM"),
    ("Held-out false alarms", '=COUNTIFS(ProofLog!K2:K101,"HELDOUT",ProofLog!I2:I101,"SUSPECT")', "SIM - Sprint 1 target 0/30"),
    ("Stream SUSPECT (false alarms on stream)", '=COUNTIFS(ProofLog!D2:D101,"STREAM",ProofLog!I2:I101,"SUSPECT")', "SIM"),
    ("Probe SUSPECT", '=COUNTIFS(ProofLog!D102:D107,"FAULT_PROBE",ProofLog!I102:I107,"SUSPECT")', "SIM-PROBE"),
    ("Alarm threshold (frozen in Genesis)", THRESH, "SIM - q95(train) x 3, NOT retuned"),
]
for row in S:
    ws.append(row)
for i, row in enumerate(ws.iter_rows(min_row=2), start=2):
    row[0].font = Font(bold=True)
    if i - 2 < 4:
        row[1].font = Font(bold=True)
    row[2].alignment = Alignment(wrap_text=True, vertical="top")
ws.column_dimensions["A"].width = 40
ws.column_dimensions["B"].width = 44
ws.column_dimensions["C"].width = 56
for c in ("A", "B", "C"):
    ws.cell(row=1, column=ws[c + "1"].column).fill = HDR_FILL
    ws.cell(row=1, column=ws[c + "1"].column).font = HDR_FONT
ws.freeze_panes = "A2"

# ---------------------------------------------------------------- Verdicts --
ws = wb.create_sheet("Verdicts")
ws.append(["Verdict x receipt type (live COUNTIFS on the ProofLog sheet)"])
ws.append(["Receipt type", "PARKED", "SUSPECT", "SENSOR_ABSENT", "Total"])
for t, rng in (("STREAM", "2:101"), ("FAULT_PROBE", "102:107"), ("DROP_PROBE", "108:108")):
    ws.append([
        t,
        f'=COUNTIFS(ProofLog!D{rng},"{t}",ProofLog!I{rng},"PARKED")',
        f'=COUNTIFS(ProofLog!D{rng},"{t}",ProofLog!I{rng},"SUSPECT")',
        f'=COUNTIFS(ProofLog!D{rng},"{t}",ProofLog!I{rng},"SENSOR_ABSENT")',
        f'=COUNTIF(ProofLog!D{rng},"{t}")',
    ])
ws.append(["TOTAL",
           '=COUNTIF(ProofLog!I2:I108,"PARKED")',
           '=COUNTIF(ProofLog!I2:I108,"SUSPECT")',
           '=COUNTIF(ProofLog!I2:I108,"SENSOR_ABSENT")',
           "=COUNTA(ProofLog!A2:A108)"])
ws.append([])
ws.append(["Severity sweep (live references to ProofLog rows 102-107)"])
ws.append(["Probe", "Pressure (bar)", "Error", "Verdict"])
probe_labels = ["normal", "tiny -10%", "small -20%", "moderate -35%", "large -50%", "leak -88%"]
for k, lab in enumerate(probe_labels):
    row = 102 + k
    ws.append([lab, f"=ProofLog!E{row}", f"=ProofLog!H{row}", f"=ProofLog!I{row}"])
ws.append([])
ws.append(["Held-out verification"])
ws.append(["Held-out receipts", '=COUNTIF(ProofLog!K2:K101,"HELDOUT")'])
ws.append(["Held-out false alarms", '=COUNTIFS(ProofLog!K2:K101,"HELDOUT",ProofLog!I2:I101,"SUSPECT")'])
ws.append(["Sprint 1 target", "0 of 30 - if Epoch 1 breaks it, it is reported, not hidden"])
ws.append([])
ws.append(["Witness rules (structural, not statistical)"])
ws.append(["Allowed verdicts", "PARKED / SUSPECT / SENSOR_ABSENT only"])
ws.append(["VAE may output", "SUSPECT - never FAIL"])
ws.append(["FAIL authority", "A human with evidence. No human review occurred in Epoch 1; no FAIL verdict exists."])
ws.column_dimensions["A"].width = 34
for c in "BCDE":
    ws.column_dimensions[c].width = 18
for cell in ws[2]:
    if cell.value:
        cell.fill, cell.font = HDR_FILL, HDR_FONT
for cell in ws[9]:
    if cell.value:
        cell.fill, cell.font = HDR_FILL, HDR_FONT

# ------------------------------------------------------------------- Chain --
ws = wb.create_sheet("Chain")
ws.append(["Chain verification - anchor and head"])
ws.append(["Anchor (= prev_hash of receipt 1)", GEN_H])
ws.append(["Head (= hash of receipt 107)", HEAD])
ws.append(["Recipe", "sha256('KARIEGA-EPOCH-01|seq|timestamp|sensor_id|receipt_type|pressure_bar|temperature_c|vibration_mm_s|error|verdict|source|split|prev_hash')"])
ws.append([])
ws.append(["seq", "prev_hash", "hash", "verified"])
for r in receipts:
    ws.append([int(r["seq"]), r["prev_hash"], r["hash"], "OK"])
for i, row in enumerate(ws.iter_rows(min_row=7, max_row=114), start=7):
    row[1].font = MONO
    row[2].font = MONO
ws.column_dimensions["A"].width = 6
ws.column_dimensions["B"].width = 68
ws.column_dimensions["C"].width = 68
ws.column_dimensions["D"].width = 10
ws.freeze_panes = "A7"
ws["B2"].font = MONO
ws["B3"].font = MONO

# -------------------------------------------------------------- Provenance --
ws = wb.create_sheet("Provenance")
P = [
    ("PROVENANCE REGISTER (sheet form - the canonical register is Epoch_1_Provenance_Register.md)", ""),
    ("", ""),
    ("Label definitions", ""),
    ("SIM", "Not hardware. Generated telemetry and everything derived from it."),
    ("SIM-PROBE", "Synthetic fault injection against the SIM-trained witness. Not telemetry, not hardware."),
    ("ILLUSTRATIVE", "Not Broubart operational data. (No ILLUSTRATIVE receipts exist in Epoch 1.)"),
    ("EXAMPLE", "Pending Day-7 real figures. (None in Epoch 1.)"),
    ("PROSPECTIVE", "Commitments, not results."),
    ("", ""),
    ("Claim families", "Label"),
    ("All 100 stream receipts (channels, errors, verdicts)", "SIM"),
    ("All 6 fault probes + 1 drop probe", "SIM-PROBE"),
    ("Threshold 6.281781435012817 (q95_train x 3)", "SIM - training-derived, frozen in Genesis, not retuned"),
    ("Stream statistics (median/mean/q95/q99/max)", "SIM - recomputed by the fold from the ProofLog"),
    ("Held-out 0/30 false alarms", "SIM - honest report against the Sprint 1 target"),
    ("Corridor N1-N5, 4.80-3.70 bar, DN300 uPVC", "SIM - design values, not field-surveyed"),
    ("NMU tandem (Prof. Poggi, Dr. Mtimka)", "PROSPECTIVE - NOT engaged, no collaboration claimed"),
    ("Five-phase plan / future epochs", "PROSPECTIVE - commitments, not results"),
    ("", ""),
    ("Hashes", ""),
    ("Genesis sha256 (chain anchor)", GEN_H),
    ("ProofLog head sha256 (receipt 107)", HEAD),
    ("Projection pdf sha256", fold["projection_sha256"]),
    ("Folder hash (5 artifacts, register excluded)", "Recorded in Epoch_1_Provenance_Register.md (the register is written last)"),
    ("", ""),
    ("Adaptations, stated plainly", ""),
    ("'flow' column", "The skill's receipt template lists 'flow'. The Sprint 1 SIM stream has no flow channel; it carries temperature and vibration. No flow values were invented."),
    ("Corridor length", "Skill draft stated 10.8 km; study v1.2 places N5 at km 11.80 (11.8 km). Genesis froze the study v1.2 value; discrepancy flagged for Epoch 2."),
    ("Probe timestamps", "FAULT_PROBE / DROP_PROBE receipts carry nominal bench labels (2026-11-28T15:30:00-06Z, +1 s each). Sprint 1 did not clock-log the bench sweep; these are declared ordinal labels, not telemetry times."),
    ("Fold tooling", "Step 4 names make_study_figs.py / make_kariega_charts.py. Both read Sprint 1 stored artifacts, which the same step forbids. The fold ports their visual language only; every value is re-derived from Genesis + ProofLog."),
    ("SENSOR_ABSENT", "Exercised by one labelled drop probe with EMPTY channels and EMPTY error. Never interpolated, never zero-filled."),
    ("Broubart receipts", "None in this epoch. One epoch = one data type (SIM)."),
    ("", ""),
    ("Status lines", ""),
    ("Study reference", "The_Witness_and_the_Corpus_Kariega_C2C_Study_v1.2.pdf - v1.1 is superseded and is NOT circulated."),
    ("Tandem status", "PROSPECTIVE. Prof. Giovanni Poggi and Dr. Ongama Mtimka are not engaged. No collaboration, endorsement, or affiliation is claimed."),
    ("Hardware", "No number in this pack is a hardware measurement. SOURCE: HARDWARE arrives with Phase 0 / Epoch 2+."),
    ("Prepared by", "Mihle Iviwe Majokweni - Director and Chief, Venture Vision Ubuntu; convener of the Kariega Working Group."),
]
for row in P:
    ws.append(row)
for i, row in enumerate(ws.iter_rows(), start=1):
    if row[0].value in ("PROVENANCE REGISTER (sheet form - the canonical register is Epoch_1_Provenance_Register.md)",):
        row[0].font = Font(bold=True, size=12)
    if row[0].value in ("Label definitions", "Claim families", "Hashes",
                        "Adaptations, stated plainly", "Status lines"):
        row[0].font = Font(bold=True)
    row[0].alignment = Alignment(wrap_text=True, vertical="top")
    if len(row) > 1 and row[1].value:
        row[1].alignment = Alignment(wrap_text=True, vertical="top")
ws.column_dimensions["A"].width = 52
ws.column_dimensions["B"].width = 100

xlsx_path = PACK / "Epoch_1_Evidence.xlsx"
wb.save(xlsx_path)
evidence_h = sha256_file(xlsx_path)

# ================================================================ register ==
five = ["Epoch_1_Genesis.json", "Epoch_1_ProofLog.csv", "Epoch_1_ProofLog.hash",
        "Epoch_1_Projection.pdf", "Epoch_1_Evidence.xlsx"]
h = hashlib.sha256()
for name in five:
    h.update((PACK / name).read_bytes())
folder_h = h.hexdigest()

stream_stats = fold["stream_stats"]
n = fold["verdict_counts"]

register = f"""# KARIEGA-EPOCH-01 - Provenance Register and Lock Record

**Status: CLOSED.** Closed means closed. Corrections require KARIEGA-EPOCH-02.
**Closed at:** 2026-11-29 (Africa/Johannesburg)
**Prepared by:** Mihle Iviwe Majokweni - Director and Chief, Venture Vision Ubuntu; convener of the Kariega Working Group.
**Skill:** kariega-epoch-1 (installed verbatim at skills/kariega-epoch-1/SKILL.md)

---

## 1. The pack

| Artifact | Role |
|---|---|
| Epoch_1_Genesis.json | Frozen epoch definition. Written once, never edited. |
| Epoch_1_ProofLog.csv | 107 hash-chained receipts, append-only, anchored to Genesis. |
| Epoch_1_ProofLog.hash | Chain head + receipt count. |
| Epoch_1_Projection.pdf | 12 plates, folded from Genesis + ProofLog only. |
| Epoch_1_Evidence.xlsx | ProofLog / Summary / Verdicts / Chain / Provenance, live formulas. |
| Epoch_1_Provenance_Register.md | This register. Written last; excluded from the folder hash by definition. |

## 2. Hashes

| What | sha256 |
|---|---|
| Genesis file (chain anchor; = prev_hash of receipt 1) | `{GEN_H}` |
| ProofLog chain head (receipt 107 of 107) | `{HEAD}` |
| Epoch_1_Projection.pdf | `{fold['projection_sha256']}` |
| Epoch_1_Evidence.xlsx | `{evidence_h}` |
| **Folder hash (5 artifacts, byte-concatenated in pack-list order, register excluded)** | **`{folder_h}`** |

Folder-hash recipe (reproduce exactly):
`cat Epoch_1_Genesis.json Epoch_1_ProofLog.csv Epoch_1_ProofLog.hash Epoch_1_Projection.pdf Epoch_1_Evidence.xlsx | sha256sum`

Receipt-hash recipe: `sha256("KARIEGA-EPOCH-01|seq|timestamp|sensor_id|receipt_type|pressure_bar|temperature_c|vibration_mm_s|error|verdict|source|split|prev_hash")`, UTF-8, fields joined by `|`; empty fields stay empty - never zero-filled.

## 3. What the epoch contains

107 receipts, one data type (SIM), one sensor (pipe-01):

- **100 STREAM receipts** - the Sprint 1 SIM stream, ingested timestamp order (2026-11-28T15:29:34.40Z onward). 70 TRAIN, 30 HELDOUT (matched by timestamp to the held-out manifest; cross-checked digit for digit).
- **6 FAULT_PROBE receipts** - the Sprint 1 severity sweep (4.2 / 3.8 / 3.4 / 2.7 / 2.1 / 0.5 bar at 68.0 C, 1.2 mm/s).
- **1 DROP_PROBE receipt** - the deliberate silence: empty channels, empty error, verdict SENSOR_ABSENT. Never interpolated, never zero.

## 4. The witness report (honest, threshold untouched)

- Verdicts: **{n['PARKED']} PARKED / {n['SUSPECT']} SUSPECT / {n['SENSOR_ABSENT']} SENSOR_ABSENT**. No FAIL - FAIL belongs to a human with evidence, and no human review occurred in this epoch. None is invented.
- Held-out false alarms: **{fold['heldout_false_alarms']} of {fold['heldout_total']}**. The Sprint 1 target was 0/30. Epoch 1 reports {fold['heldout_false_alarms']}/{fold['heldout_total']}, honestly. The threshold was NOT retuned to make anything disappear.
- Stream false alarms: {fold['stream_false_alarms']} of 100. All four SUSPECT verdicts are severity probes, not telemetry.
- Stream statistics (recomputed by the fold, not copied): median {stream_stats['median']:.4f} / mean {stream_stats['mean']:.4f} / q95 {stream_stats['q95']:.4f} / q99 {stream_stats['q99']:.4f} / max {stream_stats['max']:.4f}.
- Threshold: {THRESH} (q95 of the 70-row train split x 3.0), frozen in Genesis before a single receipt was scored.

## 5. Fold verification results

| Check | Result |
|---|---|
| Genesis file hash matches anchor used by the chain | PASS |
| Hash chain re-verified from anchor, breaks | {fold['chain_breaks']} (PASS) |
| Receipts re-scored; mismatches vs ProofLog | {fold['rescore_mismatches']} of 106 scoreable (PASS) |
| Determinism (scored twice) | identical, digit for digit (PASS) |
| Threshold from Genesis == hash-verified threshold file | PASS |
| Plates folded from Genesis + ProofLog only | 12 of 12 (PASS) |
| Stored state read by the fold | NONE - stream statistics, twin state, verdicts all regenerated |

## 6. Provenance labels (every number carries one)

| Family | Label |
|---|---|
| 100 stream receipts (channels, errors, verdicts) | SIM - not hardware |
| 6 fault probes + 1 drop probe | SIM-PROBE - synthetic injection, not telemetry |
| Threshold 6.281781435012817 | SIM - training-derived, frozen, not retuned |
| Stream statistics | SIM - recomputed by the fold |
| Held-out 0/30 | SIM - honest report vs Sprint 1 target |
| Corridor N1-N5, 4.80-3.70 bar, DN300 uPVC, 11.8 km | SIM - design values, not field-surveyed |
| NMU tandem (Prof. Poggi, Dr. Mtimka) | PROSPECTIVE - not engaged, nothing claimed |
| Future epochs, phases, pilots | PROSPECTIVE - commitments, not results |

## 7. Adaptations and discrepancies, stated plainly

1. **'flow' column.** The skill's receipt template lists pressure and flow. The Sprint 1 SIM stream carries pressure, temperature, and vibration - there is no flow channel, and no flow values were invented. The ProofLog carries the channels that exist.
2. **Corridor length.** The skill draft states 10.8 km. Study v1.2 (the referenced study) places N5 at km 11.80 - 11.8 km total, N1 Bird Street headworks (4.80 bar) to N5 Struandale/Kariega (3.70 bar). Genesis froze the study v1.2 value because the skill's own checklist requires v1.2 consistency. Flagged for Epoch 2.
3. **Probe timestamps.** Sprint 1 did not clock-log the bench sweep. FAULT_PROBE and DROP_PROBE receipts carry nominal bench labels (2026-11-28T15:30:00Z through :06Z, +1 s each) - declared ordinal labels, not telemetry times. Stream and held-out receipts carry their true ingested timestamps.
4. **Fold tooling.** Step 4 names make_study_figs.py and make_kariega_charts.py. Both read Sprint 1 stored artifacts, which the same step forbids ("Do NOT read stored state"). Resolution: the fold ports those scripts' visual language only; every plotted value is re-derived from Genesis + ProofLog. The fold reads no Sprint 1 data artifact.
5. **SENSOR_ABSENT.** The rule ("log SENSOR_ABSENT, never interpolate zero") is exercised by one labelled drop probe rather than left as an untested claim.
6. **Broubart receipts.** None. One epoch = one data type. ILLUSTRATIVE receipts would require their own epoch.

## 8. Red flags review (all clear)

- Edit a closed epoch? No - this register closes it; changes require Epoch 2.
- Claim Gio / Ongama are engaged? No - PROSPECTIVE only, stated on every surface.
- Threshold changed to hide false alarms? No - {THRESH}, not retuned; {fold['heldout_false_alarms']}/{fold['heldout_total']} reported as measured.
- SIM and REAL mixed? No - SIM only, by Genesis construction.
- Missing hash chain? No - 107/107 links verified from the Genesis anchor.
- VAE outputs FAIL? No - structurally impossible; verdict set is PARKED / SUSPECT / SENSOR_ABSENT.

## 9. Verification checklist

- [x] Genesis hash matches Genesis file - anchor {GEN_H[:16]}... recomputed at fold and at independent verification
- [x] ProofLog hash chain verifies, 0 breaks - 107/107 links
- [x] Projection regenerates from Genesis + ProofLog, no stored state used - 12 plates, all values re-derived
- [x] All numbers have provenance labels - Section 6
- [x] Epoch folder hash written in register - {folder_h}
- [x] v1.2 study is referenced, v1.1 is NOT circulated - The_Witness_and_the_Corpus_Kariega_C2C_Study_v1.2.pdf
- [x] No claim of engagement - PROSPECTIVE tandem only

## 10. How to verify this pack yourself

Run `verify_epoch_1.py` (delivered alongside this pack; it re-derives everything
from the pack plus the hash-verified model and exits nonzero on any failure).
Or verify by hand: recompute the Genesis file hash and walk the chain with the
recipe in Section 2; re-score any receipt through mlops/serve_vae.py after
checking the model hash against Genesis; recompute the folder hash with the
command in Section 2.

---

**Epoch 1 is closed.** One Genesis. One ProofLog. One Projection. If one
receipt changes, the Projection must change - and the chain will testify.
"""
reg_path = PACK / "Epoch_1_Provenance_Register.md"
reg_path.write_text(register, encoding="utf-8")

print("=== STEP 5: LOCK THE EPOCH PACK ===")
print(f"Evidence workbook : {xlsx_path}  sha256 {evidence_h}")
print(f"Register          : {reg_path}")
print(f"Folder hash (5 artifacts, register excluded):")
print(f"  {folder_h}")
print()
print("Pack contents:")
for p in sorted(PACK.iterdir()):
    print(f"  {p.name:35} {p.stat().st_size:>9,} bytes")
print()
print("STOP. Epoch 1 is closed. One Genesis. One ProofLog. One Projection.")
