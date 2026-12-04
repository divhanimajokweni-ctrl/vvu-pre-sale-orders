# VVU × Isuzu Kariega Command Center — Development Programme Charter

**Source:** Kariega_Command_Center_Audit_2026-11-23 (governing blueprint, adopted)
**Status:** ADOPTED as the standing development instruction for all subsequent VVU work
**Related:** `docs/M0_BASELINE_REPORT.md` (M0 acceptance), `docs/PHASE3_WATER_METER_SPEC.md` (first vertical candidate, superseded in sequencing by the Hydro-Gateway vertical below — the water-meter spec remains the reference design for authenticated device telemetry and cross-check logic)

---

## Governing principle

> Every subsystem must work independently, communicate through defined contracts, and produce evidence that its contribution is functioning correctly.
>
> The interface must never be ahead of the infrastructure it represents.

## Target architecture (seven layers)

| Layer | System | Responsibility |
|---|---|---|
| L0 | Root Authority | Identity, authentication, permissions, governance |
| L1 | Trust Infrastructure | WORM, cryptographic identity, verification, evidence |
| L2 | Industrial Data Infrastructure | MQTT, ESP32, PLC gateways, sensors, ingestion |
| L3 | Intelligence Infrastructure | Bayesian inference, CV, ML, agents |
| L4 | Digital Twin Infrastructure | God's Eye, Planetary Twin, Life Twin, spatial telemetry |
| L5 | Operational Applications | Hydro, Estate, ESD, Perry, MLOps, industrial workflows |
| L6 | Command Center | Unified mobile + desktop operational interface |

**Architectural rule:** No application independently invents its own authentication, evidence format, device identity or verification mechanism. These belong to shared infrastructure (`packages/contracts`, `packages/identity`, `packages/authorization`, `packages/evidence`, `packages/cryptography`, `packages/telemetry` — target structure, migrated incrementally, never by rebuild).

## Non-negotiable rules (verbatim from the blueprint)

1. DO NOT rebuild the application from scratch.
2. DO NOT remove functioning features to simplify implementation.
3. Inspect the existing repository before modifying files.
4. Preserve existing architecture unless a documented technical defect requires a change.
5. All services must communicate through versioned contracts.
6. All sensitive operations require server-side authorization.
7. All evidence must preserve provenance.
8. SIM data must never be represented as LIVE.
9. Agents are untrusted producers, not verification authorities.
10. The Kariega Engine remains the authoritative writer of its operational WORM chain.
11. VVU Estate retains its independent evidence ledger until an explicit cross-ledger protocol is implemented.
12. All changes must support mobile and desktop operation.
13. No fake telemetry, fake verification, fabricated sensor states or misleading model-status indicators.
14. Never silently swallow integration failures.
15. Do not claim an implementation is complete without repeatable acceptance tests.

## Every development task carries six components

Objective · Existing baseline · Dependencies · Implementation · Acceptance criteria · Evidence.
Never mark an untested capability as VERIFIED.

## Milestones

| Milestone | Scope | Status |
|---|---|---|
| M0 | Repository stabilization (clean build, no ignored errors) | **DONE — see M0_BASELINE_REPORT.md** |
| M1 | Root Authority and RBAC (real RFC 6238 TOTP, server-enforced permissions, engine-endpoint auth) | NEXT |
| M2 | Cryptographic and ledger hardening (Ed25519 mandatory, single-writer, cross-ledger anchor service) | |
| M3 | Authenticated telemetry infrastructure (versioned `vvu.telemetry.v1` contract, MQTT ingestion) | IN PROGRESS — software half of the water-meter slice live (`mini-services/water-meter`, :8010, all exit-criteria tests pass; hardware pending) |
| M4 | Hydro-Gateway vertical integration (Struandale water intelligence, one physical ESP32-C3) | |
| M5 | Life Twin and God's Eye integration (BASELINE_NO_MODEL until real training; measured/predicted/simulated/missing visual distinction) | |
| M6 | Remaining agents and operational modules (agents as untrusted producers) | |
| M7 | Production testing and independent review (G0–G14 release gates, extending the existing Deployment Design G1–G18) | |

## Locked architectural decisions

1. **Canonical repository:** `Final Kariega.zip` is the preserved starting baseline; development proceeds on version-controlled integration branches from the M0 commit.
2. **First production vertical:** Struandale Industrial Water Intelligence, beginning with one authenticated physical sensor.
3. **Trust architecture:** Two independent ledgers (Kariega WORM = operational receipts; VVU Estate = ground-truth evidence) joined by a **cross-ledger anchor service** that records state acknowledgements without rewriting either chain. No premature merge.

## Governance principle (unchanged)

> Governance can decide what VVU should do; governance cannot decide that an invalid proof is valid.

**Chain eligibility (preserved from the Deployment Design):**

```
ELIGIBLE FOR CHAIN
    iff status == reproduced
    AND environment == production
    AND source_type ∈ { measured, attested, reproduced }
    AND attestation.verification_result == valid
    AND cross_check.result == reproduced
```

## Permission matrix (M1 enforcement target — server-side only)

| Capability | Founder | Trust | Operator |
|---|---|---|---|
| System configuration | Full | None | None |
| Financial records | Full | Read | None |
| ESD verification | Full | Authorized | Limited |
| Camera operations | Full | None | Authorized |
| Sensor management | Full | Read | Authorized |
| WORM verification | Full | Read | Read |
| LIVE/SIM switching | Full | None | None |
| Cryptographic key custody | Full | None | None |

Removing information from the DOM is useful, but it is not authorization.
