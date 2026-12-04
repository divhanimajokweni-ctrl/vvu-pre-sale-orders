# RUN ORDER - COPY PASTE
# GATE 0 - Sensors - Phase 1 DONE = A1-A5 only
# See Gate 0 Acceptance Checklist link for A1-A5 commands
# A1: mosquitto_sub watch 5min -> a1_node01_5min.log
# A2: unplug 5x pressure + 5x flow -> a2_unplug_runs.csv
# A3: both nodes 10min -> a3_both_10min.log, zero MISMATCH
# A4: score >0.62 alert PENDING_MANUAL + controls nominal + 0.62 = NO alert
# A5: curl photo upload -> MANUAL_PHONE_PHOTO + controls rejected
# Extra: pull power node-01 -> broker OFFLINE on node-01/status

# NARRATIVE PART B - does NOT block Phase 1 DONE
cd narrative
python3 gen_dataset.py
python3 validate_narrative.py dataset.jsonl
python3 train_narrative.py
python3 infer_narrative.py '{"node":"node-01","pressure_kpa":330,"flow_lpm":48,"score":0.69,"state":"LEAK","photo":"PENDING_MANUAL"}'

# GATE 1 - can run in parallel on Colab
cd ../gate1
python3 gate1_run.py vet --lang af --by 'Name, 2026-11-26'
python3 gate1_run.py vet --lang xh --by 'Name, 2026-11-26'
# st: decide Sesotho vs Sepedi first, rewrite if needed, then vet
python3 gate1_run.py run --dry-run --allow-unvetted --langs en
python3 gate1_run.py run --langs en af xh
# Send ONLY gate1_review_*.md + gate1_scores_*.csv to reviewers
python3 gate1_run.py score

## TOOLS
# On test machine: mosquitto-clients (mosquitto_sub), jq, mpremote, curl
# On Colab: pip install transformers peft datasets accelerate torch
# Gemma-2 needs free HF login + license acceptance

## RULES
# No evidence file = not done.
# No vetting = no language. vet stores hash, editing prompts voids vetting.
# No validation = no story, show plain_report fallback.
# Never send gate1_key.json to reviewers.
# "Asiqambi ufundo" NOT approved.
# No living author names in prompts/datasets.
# Story output stays internal, labelled DRAFT - AI-GENERATED - NOT REVIEWED.

## SIGN-OFF
# Runner: ____________ Date: ________ Evidence folder: ____________
# CEO evidence review: ____________ Phase 1 DONE (A1-A5 all ticked): YES / NO
# One missing file or one failed control = NO. Rerun from scratch.
