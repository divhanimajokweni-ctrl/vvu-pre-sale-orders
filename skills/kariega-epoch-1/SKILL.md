# Kariega Epoch 1 - Closed Evidence Epoch

## Overview
Build one closed, verifiable epoch for Kariega pipe-01.
One Genesis. One ProofLog. One Projection. Once closed, never edited.

Formula: Projection = fold(Genesis, ProofLog, Epoch)

If one receipt changes, the Projection must change. If it doesn't, the epoch failed.

## When To Use
- Starting a new 7-day epoch for Kariega pipe-01
- Turning Sprint 1 SIM work into a locked evidence pack
- Handing a verifiable pack to Gio, Ongama, or NMU
- Building Epoch 2, 3, 4 after Epoch 1 is locked

## When NOT To Use
- Do NOT use for one-off charts or quick experiments. Use a prompt for that.
- Do NOT use to edit a closed epoch. Closed = closed. Make a new epoch.
- Do NOT use to claim a human is engaged when they are not. Status is always stated plainly.
- Do NOT use to mix SIM and REAL data in one epoch. One epoch = one data type.

## Why This Skill Exists
Academia is weary. Municipal governance needs proof, not promises.
An epoch proves the pipeline works end to end, and that nobody rewrote history after.

A builder sends 39 pages and says "thank you sir."
A G sends 39 pages + a closed epoch with a hash and says "verify it yourself."

## Steps

### 1. Freeze Genesis
Create `Epoch_1_Genesis.json`
Include:
- epoch_id: KARIEGA-EPOCH-01
- start_time, end_time, 7-day window
- twin chainage: N1-N5, Bird St to Neave to Struandale to Kariega, 10.8 km, 4.80 to 3.70 bar
- VAE model hash, threshold 6.2818, training config from Sprint 1
- data_type: SIM or REAL or ILLUSTRATIVE. Pick one. Never mix.

Rule: Once written, never edit Genesis. If you need a change, start Epoch 2.

### 2. Collect ProofLog
Create `Epoch_1_ProofLog.csv`
Each row is one receipt:
- timestamp, sensor_id, pressure, flow, error, prev_hash, hash

Rules:
- Append-only. No deletes. No edits.
- If sensor drops: log SENSOR_ABSENT. Never interpolate zero.
- If Broubart receipt: mark ILLUSTRATIVE.
- Hash chain: hash(row) includes prev_hash.

Output also: `Epoch_1_ProofLog.hash`

### 3. Run The Witness
Run trained VAE on ProofLog. Same config as Sprint 1.

Rules:
- VAE can only output SUSPECT, never FAIL.
- Only a human + evidence can output FAIL.
- Allowed verdicts: PARKED, SUSPECT, SENSOR_ABSENT
- Target to report honestly: Sprint 1 held-out 0/30 false alarms. If Epoch 1 breaks it, report it. Do not retune threshold to hide it.

### 4. Fold The Projection
Run: Projection = fold(Genesis, ProofLog, Epoch)
Regenerate twin state from Genesis + ProofLog. Do NOT read stored state. State is never stored.

Use: make_study_figs.py, make_kariega_charts.py
Output: Epoch_1_Projection.pdf - 12 plates, regenerated from Epoch 1 only.

If Projection does not match ProofLog, epoch FAILS.

### 5. Lock The Epoch Pack
Create folder `Kariega_Epoch_1_Locked/` with:
- Epoch_1_Genesis.json
- Epoch_1_ProofLog.csv
- Epoch_1_ProofLog.hash
- Epoch_1_Projection.pdf
- Epoch_1_Evidence.xlsx
- Epoch_1_Provenance_Register.md

Hash the whole folder. Write hash in register. Stop. Epoch 1 is closed.

## Provenance Labels - Use Every Time
- SIM: Not hardware
- ILLUSTRATIVE: Not Broubart operational data
- EXAMPLE: Pending Day-7 real figures
- PROSPECTIVE: Commitments, not results

Every number in every artifact must have one label. No unlabeled numbers.

## Red Flags
- Someone wants to edit a closed epoch. Stop. Make a new epoch.
- Someone wants to claim Gio / Ongama are engaged. Stop. Status is PROSPECTIVE only.
- Threshold changed to make false alarms disappear. Stop. Report the failure.
- SIM and REAL mixed in one ProofLog. Stop. Split them.
- Missing hash chain. Stop. No hash = no witness.
- VAE outputs FAIL. Stop. VAE cannot FAIL. Human must review.

## Verification - How You Know It Worked
- [ ] Genesis hash matches Genesis file
- [ ] ProofLog hash chain verifies, 0 breaks
- [ ] Projection regenerates from Genesis + ProofLog, no stored state used
- [ ] All numbers have provenance label
- [ ] Epoch folder hash written in register
- [ ] v1.2 study is referenced, v1.1 is NOT circulated
- [ ] No claim of engagement. Only PROSPECTIVE tandem stated.

If any box fails, epoch is not locked.

## Commands
- /kariega-epoch-1-genesis - Freeze Genesis
- /kariega-epoch-1-prooflog - Collect ProofLog
- /kariega-epoch-1-fold - Fold Projection
- /kariega-epoch-1-lock - Lock Epoch Pack
