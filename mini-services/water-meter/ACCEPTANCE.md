# PHASE 3 WATER METER SLICE — Software Acceptance Report

**Service:** `mini-services/water-meter` — FastAPI on :8010 (gateway: `?XTransformPort=8010`)
**Date:** 2026-11-30 (SAST)
**Scope:** The complete software half of the vertical. Hardware (ESP32-S3, ATECC608A, YF-G1, HC-SR04, Pi gateway) remains field commissioning; every interface the firmware will touch is built, tested, and live.

## What was built

| Component | File | Role |
|---|---|---|
| Canonical JSON | `src/canonical.py` | RFC 8785 (flat payload), shared test vectors for firmware-side jansson parity |
| Crypto | `src/crypto.py` | ECDSA-P256 device signatures (matches `esp_ds` / ATECC608A), Ed25519 server head signing, key registry pattern |
| Store | `src/store.py` | SQLite WAL; `chain_head` / `ledger_entries` / `findings` / `devices` / `rejected` / `anchors`; WORM triggers; `UNIQUE(chain_id, prev_hash)` fork net; outsider `verify_chain()`; Merkle root |
| Pipeline | `src/pipeline.py` | The 9 gates (auth → signature → firmware → clock → replay → schema → cross-check → store → chain), mass-balance cross-check, independent retester, chain-eligibility rule |
| Service | `src/main.py` | `/ingest/reading`, `/findings`, `/findings/{id}/retest`, `/findings/{id}/commit`, `/chain/head`, `/chain/export`, `/chain/verify`, `/health`, `/admin/device` |
| Attack tests | `tests/test_attacks.py` | 9 tests: happy path to chain + the three attacks + tamper + WORM triggers + fork prevention |
| Crash test | `tests/_crash_test.py` | SIGKILL-mid-commit WAL power-loss simulation (run 4×) |

## Exit-criterion results — the three fake-data attacks

### A1 — Replay (valid signed bytes, resent later)
| Defence layer | Result |
|---|---|
| Clock skew (> 30 s) | **REJECT `CLOCK_SKEW`** — verified |
| Replay window `(device_id, ts)` | **REJECT `REPLAY_DETECTED`** — verified (also catches the skew-bypassed variant) |
| Rejection recorded | **YES** — `rejected` table rows with full payload + reason |

### A2 — Forge (fresh timestamp, no valid signature)
| Signature gate | **REJECT `SIG_INVALID`** — verified for: attacker keypair, garbage signature, and the *retime attack* (valid signature over mutated `ts` — the signature covers the timestamp) |
| Rejection recorded | **YES** |

### A3 — Compromised device
| Firmware hash gate (modified firmware after key extraction) | **REJECT `FW_HASH_UNKNOWN`** — verified |
| Coordinated lie (intact firmware, valid key, values inflated 10×) | Accepted at ingest **by design** (signature valid ⇒ `source_type: measured`), then **pinned at `candidate`** by cross-check divergence (claimed 100 L flow vs 50 L tank drop ⇒ residual 50 L > 15% tolerance). Retester cannot rescue it. Chain gate refuses with `cross_check_missing_or_divergent` **even if the status is forced to `reproduced`**. |
| Rejection/divergence recorded | **YES** |

### Supporting gates (all verified)
- **Happy path G1:** genuine reading → `captured` → cross-check `reproduced` (residual 0.0 L) → retest `still_reproducible` → `reproduced` → chain append seq 1 → signed head (`{seq}:{hash}` Ed25519) → outsider verification passes.
- **Chain tamper (G5):** payload mutation (with triggers dropped to simulate DB-level compromise) detected as `PAYLOAD_TAMPERED` by the hash walk.
- **WORM triggers:** `UPDATE`/`DELETE` on `ledger_entries` abort with `append-only` exception.
- **Fork prevention:** second entry claiming the same `prev_hash` refused by `UNIQUE(chain_id, prev_hash)`.
- **Crash consistency:** SIGKILL mid-commit, 4/4 runs — `integrity_check: ok`, zero torn rows (652 rows surviving in final run).

## Test results

```
tests/test_attacks.py — 9 passed in 0.22s
  test_canonical_vectors                        PASSED
  test_happy_path_to_chain                      PASSED
  test_attack_1_replay                          PASSED
  test_attack_2_forged_signature                PASSED
  test_attack_3a_forged_firmware                PASSED
  test_attack_3b_coordinated_lie_pinned_at_candidate PASSED
  test_chain_tamper_detected                    PASSED
  test_worm_triggers_block_mutation             PASSED
  test_fork_prevention_unique_prev_hash         PASSED
tests/_crash_test.py — PASS ×4 (WAL crash consistency)
```

## Live HTTP verification (through Caddy gateway, `?XTransformPort=8010`)

```
register → 200
ingest1 (first reading)            → 200 captured, cross_check: null (first in window)
ingest2 (consistent: 50L flow vs 50L tank) → 200 captured, cross_check reproduced, residual 0.0
replay ingest1                     → 409 REPLAY_DETECTED
forged signature                   → 401 SIG_INVALID
retest with fresh consistent read  → 200 still_reproducible, reproduced, chain_eligible
commit                             → 200 seq 1, entry_hash f37969be…
chain/head                         → signed head, signer server-ed25519
chain/verify                       → ok: "chain verified: 1 entries"
health                             → ok, honest chain state
```

## Bugs found and fixed during the build (recorded, per Rule 15)

1. **Replay gate basis error (first implementation):** dedup compared server wall-clock `created_at` against the injected test clock — false `REPLAY_DETECTED` on every second reading. Fixed: dedup on the device-claimed timestamp stored in a queryable `device_ts` column. This is also the *correct* semantic: device-side retry-after-lost-ACK is idempotent on `(device_id, ts)`.
2. **Cross-check unit error (first implementation):** tank volume computed as `area × Δmm / 1000` — off by 1000×. 1 mm over 1 m² is exactly 1 L. Caught immediately by the happy-path test (residual 49.95 L on a physically consistent pair). This is precisely why the happy-path test exists: a cross-check with wrong units would *reject all honest readings* while potentially accepting coordinated lies that happen to fit the wrong scale.

## Honest limits

- The ECDSA keys here are software test-harness keys (`TEST-*` namespace discipline applies). Real devices generate in the secure element; provisioning ceremony is two-person, documented.
- Canonicalisation parity with firmware jansson (`%.17g` float format) is asserted only for the flat payload's single-decimal floats. Payload growth requires a shared JCS implementation on both sides; drift fails CLOSED (`SIG_INVALID`), never open.
- The retester is a separate write-path with no finding-mutation rights, but it runs in the same process in this slice. M2 hardening moves it to its own service account.
- Multi-device coordinated compromise (M1 tank sensor + flow meter both lying consistently) is **not** caught by this slice — Phase 6 (PCA on residuals) is the designed answer. Not claimed here.
- Anchors table is a stub (no Arbitrum/TSA publication yet) — anchor position remains the locked open decision.
