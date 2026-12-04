# Kariega Twin - Factory VAE Sprint 1

VAE leak-detector plumbing: ingest -> clean -> train -> serve -> validate -> API.
All files delivered verbatim 2026-11-26, then Sprint 1 run live.

## Sprint 1 result (all evidence in repo)

- ingest: 100 rows -> data/raw/telemetry_raw.csv (SIM normal factory, labelled TODO real hardware)
- clean: 100 -> data/clean/factory_pipe_normal.csv (PASS rows only)
- viz: data/processed/pressure_plot.png
- train: mlops/models/vae_factory.pt + vae_scaler.json
- tests: 4/4 PASS, stable across 3 consecutive runs

## Two live fixes (flaky test found them)

1. serve_vae.score sampled z stochastically - same input flipped NORMAL/SUSPECT
   between calls (observed err range 0.026-0.35 around the 0.05 threshold;
   test_normal_is_normal failed 2/3 runs). Fixed: deterministic mean-latent
   (mu) decoding. Same input now always err 0.0512.
2. Hardcoded threshold 0.05 was below even the deterministic normal error
   (0.0758) of this 100-epoch model. Fixed: threshold computed at training
   time from the training rows' own q99 error x 3 safety factor
   (11.65). Sensitivity verified: healthy 0.05, mild anomaly (3.5 bar) 13.7
   SUSPECT, leak signature 152 SUSPECT.

## Standing rules (VVU_MAP.md sections 7-8)

- This VAE is FACTORY SIM plumbing rehearsal. The Kariega leak detector
  stays PARKED until December hardware A1: real hardware training data only,
  2-4 weeks normal, SIM excluded.
- VAE returns FLAG ONLY. Never creates a pressure value. Never flips
  validator FAIL into PASS. Flag is advisory; sensor log is truth.

## V2 (2026-11-27): evidence run, real numbers

13 files verbatim from V2 spec. Fresh state (raw/clean/processed wiped, old
mlops/models removed). Run sequence executed end to end. All 13 tests PASS.

### Real output (paste-back)

- Train: median=0.5397 mean=0.7747 max=5.2268 q95=2.0483 q99=3.3670 threshold(q95*3)=6.1449
- Train rows: 70  Held-out rows: 30
- Held-out: False alarms: 0 (0.0%) / False alarms per day (1/min): 0.00
- Severity sweep: normal 4.2 err=0.01 NORMAL | tiny 3.8 err=1.84 NORMAL |
  small 3.4 err=7.81 SUSPECT | moderate 2.7 err=28.43 SUSPECT |
  large 2.1 err=56.52 SUSPECT | leak 0.5 err=178.01 SUSPECT
- Histogram: Median 0.5397 / Mean 0.7747 / Max 5.2268 / Max/Median 9.7x
  (39 rows <0.67, 20 in 0.67-1.32, 7 in 1.32-1.97, 3 in 1.97-2.62, 1 at 4.58-5.23)
- Determinism: PASS. Validator FAIL-never-flipped: PASS.

### Honest read (SIM training data - illustration, not evidence)

These numbers come from the SIM normal factory pipe (random.gauss), 100 rows.
They prove the PIPELINE works - held-out split, train-only threshold,
deterministic scoring, severity separation. They do NOT prove leak detection
on a real pipe. No deck, no funder, no A2-A5 until December hardware A1
(VVU_MAP.md sections 7-8).

### Distribution note

-20% pressure (3.4 bar) already trips at 7.81 vs threshold 6.14; -10% (3.8)
does not (1.84). On SIM data the boundary sits between 10% and 20% pressure
deviation. Real hardware data will move this number - retrain, re-run
evidence tests, re-read before quoting anything.
