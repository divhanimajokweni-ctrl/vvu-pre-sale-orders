# KARIEGA-EPOCH-01 - Provenance Register and Lock Record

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
| Genesis file (chain anchor; = prev_hash of receipt 1) | `ae7670deecb9b790ddd6bd1eda9234d3b031ac7bf57b6bba4e39edb2583abadf` |
| ProofLog chain head (receipt 107 of 107) | `55e249c30f30a4d2c0cb9802bc883c55355613526af3df4adbd78980d25a88b2` |
| Epoch_1_Projection.pdf | `afcf5c0ad1935c06de2e54d870563a3b99d3b814732119b83e8e1a7e16ba45f3` |
| Epoch_1_Evidence.xlsx | `1e136e5b0467eab6e614a7276c56f003d1324c70a4f463cd6b78c6ee16739e17` |
| **Folder hash (5 artifacts, byte-concatenated in pack-list order, register excluded)** | **`c4f9c22ce329584c53fc2fe81991180ef3b6eac8b6a851dcbb44183ef406cca5`** |

Folder-hash recipe (reproduce exactly):
`cat Epoch_1_Genesis.json Epoch_1_ProofLog.csv Epoch_1_ProofLog.hash Epoch_1_Projection.pdf Epoch_1_Evidence.xlsx | sha256sum`

Receipt-hash recipe: `sha256("KARIEGA-EPOCH-01|seq|timestamp|sensor_id|receipt_type|pressure_bar|temperature_c|vibration_mm_s|error|verdict|source|split|prev_hash")`, UTF-8, fields joined by `|`; empty fields stay empty - never zero-filled.

## 3. What the epoch contains

107 receipts, one data type (SIM), one sensor (pipe-01):

- **100 STREAM receipts** - the Sprint 1 SIM stream, ingested timestamp order (2026-11-28T15:29:34.40Z onward). 70 TRAIN, 30 HELDOUT (matched by timestamp to the held-out manifest; cross-checked digit for digit).
- **6 FAULT_PROBE receipts** - the Sprint 1 severity sweep (4.2 / 3.8 / 3.4 / 2.7 / 2.1 / 0.5 bar at 68.0 C, 1.2 mm/s).
- **1 DROP_PROBE receipt** - the deliberate silence: empty channels, empty error, verdict SENSOR_ABSENT. Never interpolated, never zero.

## 4. The witness report (honest, threshold untouched)

- Verdicts: **102 PARKED / 4 SUSPECT / 1 SENSOR_ABSENT**. No FAIL - FAIL belongs to a human with evidence, and no human review occurred in this epoch. None is invented.
- Held-out false alarms: **0 of 30**. The Sprint 1 target was 0/30. Epoch 1 reports 0/30, honestly. The threshold was NOT retuned to make anything disappear.
- Stream false alarms: 0 of 100. All four SUSPECT verdicts are severity probes, not telemetry.
- Stream statistics (recomputed by the fold, not copied): median 0.5235 / mean 0.8438 / q95 2.2923 / q99 3.1164 / max 4.4216.
- Threshold: 6.281781435012817 (q95 of the 70-row train split x 3.0), frozen in Genesis before a single receipt was scored.

## 5. Fold verification results

| Check | Result |
|---|---|
| Genesis file hash matches anchor used by the chain | PASS |
| Hash chain re-verified from anchor, breaks | 0 (PASS) |
| Receipts re-scored; mismatches vs ProofLog | 0 of 106 scoreable (PASS) |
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
- Threshold changed to hide false alarms? No - 6.281781435012817, not retuned; 0/30 reported as measured.
- SIM and REAL mixed? No - SIM only, by Genesis construction.
- Missing hash chain? No - 107/107 links verified from the Genesis anchor.
- VAE outputs FAIL? No - structurally impossible; verdict set is PARKED / SUSPECT / SENSOR_ABSENT.

## 9. Verification checklist

- [x] Genesis hash matches Genesis file - anchor ae7670deecb9b790... recomputed at fold and at independent verification
- [x] ProofLog hash chain verifies, 0 breaks - 107/107 links
- [x] Projection regenerates from Genesis + ProofLog, no stored state used - 12 plates, all values re-derived
- [x] All numbers have provenance labels - Section 6
- [x] Epoch folder hash written in register - c4f9c22ce329584c53fc2fe81991180ef3b6eac8b6a851dcbb44183ef406cca5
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
