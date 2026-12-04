# Kariega Engine — Bench WORM Ledger (`kariega-engine/db/`)

This is the BENCH ledger directory for the sentinel pipeline deployment.

- `chain.jsonl`  — ships EMPTY (Epoch 1 Genesis, seq 0, zero synthetic entries).
  The first live event appends seq 1, anchored at the bench genesis head
  (see `identity.json` / `epoch.json`).
- `identity.json` / `epoch.json` — bench Epoch 1 identity (NOT the repo
  production Epoch 2 identity in `db/` at the repository root).

## Isolation rules (Engineering Audit Part 2, Blocker #2)

- The engine's default ledger is `kariega-engine/db/chain.jsonl` — NEVER the
  repository production spine (`db/chain.jsonl`).
- Any test / bench run MUST point `VVU_LEDGER_PATH` at an isolated file
  (e.g. `/tmp/tmp_test_chain.jsonl`). `scratch/run_proof_tests.py` does this
  automatically and hash-verifies the production spine is untouched.
- A genesis guard refuses appends to any ledger that does not start at the
  bench genesis head (GENESIS_MISMATCH, HTTP 409) — the production Epoch 2
  spine can never be silently extended by this engine.
