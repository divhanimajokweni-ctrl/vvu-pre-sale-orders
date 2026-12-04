# Phase 3 — Water Meter Vertical Slice: End-to-End Specification

**Status:** Draft for build
**Mission context:** First vertical where a finding travels the full lifecycle — `candidate → captured → reproduced` — with hardware attestation closing the ARTEX seam ("ties to recorded activity, not to hardware attestation").
**Success definition:** A tampered reading is rejected by the server on two independent grounds (signature failure, cross-check divergence), while a genuine reading passes both and becomes chain-eligible. All of this is demonstrated by an executable test, not asserted.

---

## 0. Scope and non-goals

**In scope**
- One ESP32 + secure-element water meter (firmware sketch)
- One pressure-based tank level sensor as the independent cross-check path
- Ingestion API (FastAPI, port 8000, behind the existing Caddy gateway)
- Cross-check engine (mass-balance reconciliation)
- Chain-eligibility gate integration with the existing WORM append path
- Fake-data adversarial test suite

**Explicitly out of scope**
- Multi-site, multi-tenant, fleet management
- PCA/anomaly detection (Phase 6)
- Public chain anchoring beyond a TSA stub (anchor position is a separate decision)
- Mobile app; verification is via API + logs + chain export

**Exit criteria (the gates this spec must pass):**

| # | Gate | Evidence |
|---|---|---|
| G1 | Genuine reading reaches `reproduced` status and passes chain eligibility | Test output + chain entry |
| G2 | Replay attack (captured reading, new timestamp) rejected by signature check | 401/`SIG_INVALID`, no chain entry |
| G3 | Synthetic injection (unsigned or wrong key) rejected | 401, no chain entry |
| G4 | Coordinated lie (valid signature, physically impossible value) rejected by cross-check | Status stays `candidate`, `cross_check.result = divergent` |
| G5 | Tampering with a stored finding is blocked | Freeze trigger / hash mismatch |
| G6 | An outsider with the chain export + public key verifies the chain without any server cooperation | Standalone verifier run |

---

## 1. Physical layer

### 1.1 Devices

| Device | Role | Signal |
|---|---|---|
| **M1 — flow meter** | Primary measurement | Pulse or Modbus flow rate (L/s), cumulative volume (L) |
| **T1 — tank level** | Independent cross-check | Hydrostatic pressure → level (mm) → volume via tank geometry |
| **N1 — node controller** | ESP32-S3 + Microchip ATECC608B (or ESP32-C3 with UKS) | Signs M1/T1 readings, maintains monotonic counter |

The critical property: **M1 and T1 reach the same physical quantity by two disjoint paths** — flow integration vs. level-derived volume. Neither path can be spoofed by compromising the other device.

### 1.2 Hardware key handling

- Each device (M1, T1) has an asymmetric keypair generated **inside** its secure element; the private key never exists outside it.
- The node controller N1 holds its own key and additionally records the device IDs it aggregates.
- Provisioning ceremony (one-time, documented, two-person): device public keys are exported and written to the server's `device_registry` table, each entry signed by an operator key. This is the trust root. No over-the-air key updates in Phase 3.

---

## 2. Device firmware sketch (ESP32, Arduino framework)

### 2.1 Telemetry message format (what gets signed)

```json
{
  "device_id": "M1-flow-001",
  "seq": 1042,
  "ts": "2026-11-30T08:41:12.318Z",
  "values": {
    "flow_rate_l_s": 6.52,
    "volume_cum_l": 184213
  },
  "node_id": "N1-kariega-01",
  "prev_entry_hash": "a3f0..."   // device-local hash chain, see 2.3
}
```

The signature is over the **RFC 8785 canonical JSON** of this object (excluding the signature field itself). Canonicalisation is done in fixed C code, not a library with version drift — this is ~80 lines for our flat schema.

### 2.2 Signing (ATECC608B)

```cpp
#include <Wire.h>
#include <CryptoAuthLib.h>   // microchip CryptoAuthLib for ESP32

// Canonicalise with fixed-size buffers — no heap, no String class.
int build_canonical(const TelemetryMsg *m, char *buf, size_t buflen) {
    // Emits exactly:
    // {"device_id":"...","node_id":"...","prev_entry_hash":"...","seq":N,"ts":"...","values":{...}}
    // Keys sorted (RFC 8785), integers bare, floats per ES6 number-to-string.
    ...
    return written;
}

void sign_telemetry(const TelemetryMsg *m, uint8_t *sig_out /*64 bytes*/) {
    static char canon[512];
    size_t len = build_canonical(m, canon, sizeof(canon));

    uint8_t digest[32];
    sha256((uint8_t *)canon, len, digest);

    // ECDSA P-256 over the digest, inside the secure element.
    // atcab_sign takes the slot holding the private key (slot 0).
    ATCA_STATUS st = atcab_sign(0, digest, sig_out);
    if (st != ATCA_SUCCESS) {
        // FAIL CLOSED: no signature -> no send. Never transmit unsigned.
        halt_and_blink(ERROR_SIGN);
    }
}
```

**Non-negotiables in firmware:**
1. `seq` is a monotonic counter stored in secure-element/NVS; it never goes backward even across reboots (wear-leveled NVS pair).
2. Timestamp comes from NTP with a persisted drift bound; if NTP is unavailable for > 2 poll intervals, `ts` is flagged `stale: true` and the server treats it as `MEASURED` but not `REPRODUCED`-eligible.
3. No code path sends unsigned telemetry. Unsigned send is a compile-time-impossible state (the only transmit function takes a 64-byte signature argument by value).

### 2.3 Device-local hash chain

Each device keeps `prev_entry_hash = sha256(prev_entry_hash || canonical_msg || seq)`, genesis = 64 zeros. This gives replay detection at the device boundary *in addition to* the server-side `seq` window: a replayed old message produces a chain fork visible in the device's next reading. The server records both chains (device-local and server-global) and checks the device-local chain links for gaps.

---

## 3. Ingestion API (FastAPI, port 8000)

Extends the existing `mini-services/life-twin` FastAPI service — same process, same gateway (`?XTransformPort=8000`), honest `model_status` pattern preserved.

### 3.1 Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/telemetry/ingest` | Signed device reading → candidate finding |
| POST | `/api/findings/{id}/reproduce` | Trigger independent retest (see §5) |
| POST | `/api/findings/{id}/cross-check` | Run/re-run mass-balance reconciliation |
| GET | `/api/findings?status=...` | Query findings (with provenance labels) |
| GET | `/api/chain/export` | Full ledger export for outsider verification |
| GET | `/api/chain/head` | Current head, signed |

### 3.2 Ingest handler (verification order matters — fail closed at each step)

```python
@app.post("/api/telemetry/ingest", status_code=201)
async def ingest(raw: SignedTelemetry):
    # ── Gate 1: known device? ─────────────────────────────
    device = device_registry.get(raw.device_id)
    if device is None:
        raise HTTPException(401, "UNKNOWN_DEVICE")

    # ── Gate 2: signature valid? ──────────────────────────
    canonical = canonical_json(raw.message)          # RFC 8785 (JCS)
    if not device.public_key.verify(canonical, raw.signature):
        raise HTTPException(401, "SIG_INVALID")

    # ── Gate 3: replay? ───────────────────────────────────
    if raw.message.seq <= device.last_seq:
        raise HTTPException(409, "SEQ_REGRESSION")
    # device-local hash chain link:
    expected = sha256(device.prev_hash + canonical + str(raw.message.seq))
    if raw.message.prev_entry_hash != device.prev_hash:
        raise HTTPException(409, "DEVICE_CHAIN_FORK")

    # ── Gate 4: values physically plausible? ──────────────
    if not plausibility_ok(raw.message, device.profile):
        # Not a rejection — a downgraded acceptance.
        provenance = "measured"  # signature is valid, so it IS from the device
        flags = ["IMPLAUSIBLE_VALUE"]
    else:
        flags = []

    # ── Persist as candidate; SIMULATED is impossible here ─
    finding = build_finding(raw, provenance="measured", status="candidate")
    db.save(finding)
    update_device_chain(device, raw)
    return {"finding_id": finding.id, "status": "candidate", "flags": flags}
```

Notes:
- Gate 2 is where the ARTEX seam closes: this is the "captured from the target through the proxy" equivalent. The model/agent never sets `source_type`; the **signature check sets it**.
- Gate 4 does **not** reject implausible values — a signed but impossible reading is evidence of device malfunction *or compromise*, which is itself a finding. It is accepted, flagged, and the cross-check adjudicates.
- Every rejection is logged with the full rejected payload (hash only if payload > 1 MB) in a separate `rejected_ingest` table — attackers get no invisibility.

### 3.3 Finding construction (Phase 1 schema instantiation)

```python
def build_finding(raw, provenance, status) -> Finding:
    return Finding(
        schema_version="0.1.0",
        finding_id=f"F-{ulid()}",
        asset_anchor={"asset_id": raw.message.device_id,
                      "kind": "water_meter",
                      "site": "kariega"},
        subject={"quantity": "water_flow",
                 "value": raw.message.values,
                 "unit": {"flow_rate_l_s": "L/s", "volume_cum_l": "L"}},
        method={"type": "device_telemetry",
                "device_id": raw.message.device_id,
                "firmware_hash": device.firmware_hash,   # recorded at provisioning
                "captured_at": raw.message.ts},
        provenance={
            "source_type": "measured",           # set by signature check, never by caller
            "environment": "production",
            "attestation": {
                "valid": True,
                "key_id": device.key_id,
                "signature": raw.signature_hex,
                "alg": "ECDSA-P256-SHA256",
            },
            "cross_check": None,                  # filled by §4
        },
        status=status,                            # candidate
        artifact={
            "hash": sha256(canonical),
            "storage_ref": f"s3://evidence/{ulid()}.json",
            "content_type": "application/json",
        },
        recorded_at=utcnow(),
    )
```

---

## 4. Cross-check logic: mass-balance reconciliation

**Physical law:** over a window Δt, the change in tank stored volume must equal inflow minus outflow:

```
ΔV_tank(from T1 levels) ≈ ∫(inflow_rate − outflow_rate)dt (from M1)
```

### 4.1 Reconciliation procedure

```python
def cross_check(window: TimeWindow) -> CrossCheckResult:
    # Path A: level-derived volume change (T1, independent device)
    v_start = tank_volume_from_level(readings_t1[window.start])
    v_end   = tank_volume_from_level(readings_t1[window.end])
    dv_tank = v_end - v_start

    # Path B: flow integration (M1)
    dv_flow = integrate(readings_m1[window])   # trapezoid over signed readings

    # Uncertainty budget (both paths):
    #   T1: level sensor resolution (±2mm → ±X litres via tank area), thermal drift
    #   M1: meter accuracy class (±2% of reading)
    eps = uncertainty_t1(window) + uncertainty_m1(window)

    residual = dv_flow - dv_tank
    result = "reproduced" if abs(residual) <= eps else "divergent"

    return CrossCheckResult(
        result=result,
        residual_l=residual,
        tolerance_l=eps,
        window=window,
        paths={"tank_level": dv_tank, "flow_integration": dv_flow},
    )
```

**Window choice:** fixed 15-minute windows, aligned to clock. Shorter windows drown in sensor noise; longer windows let an attacker amortize a lie across too much data. 15 min is where T1 (±2 mm on a 3 m tank) and M1 (±2%) uncertainties cross for our tank geometry — compute this properly during commissioning and record the derivation in the finding's `cross_check.notes`.

### 4.2 Interpretation matrix

| M1 valid sig | Cross-check | Interpretation | Finding outcome |
|---|---|---|---|
| yes | reproduced | Genuine | → `reproduced`, chain-eligible |
| yes | divergent | Device fault **or** compromised key | stays `candidate`; divergent residual itself logged as a **new finding** (`subject: reconciliation_anomaly`) |
| no | — | Attack or misconfiguration | rejected at ingest; incident logged |

This is the heart of the adversarial property: an attacker who extracts M1's key can produce perfectly-signed lies, but cannot make T1's level sensor agree — unless they also compromise T1 with a *coordinated* lie. Two independent secure elements, two provisioning ceremonies, two physical mechanisms. Phase 6 (PCA on residuals) addresses the coordinated case; Phase 3 does not need to.

### 4.3 Reproduction (the independent retester)

Cross-check pass 1 runs at ingest+15 min (window closes). A **separate process** (not the ingest handler — different code path, different service account) re-runs the reconciliation from raw stored readings 24 h later, including a re-verification of every signature in the window. Only if both passes agree does `status` advance:

```
candidate → (ingest, sig valid)                → captured
captured  → (cross-check 1 reproduced)         → reproduced (t=+15min)
reproduced→ (retest at +24h agrees)            → stays reproduced, cross_check.confirmed_at set
captured  → (retest divergent)                 → failed
```

In Phase 3 the retester is a scheduled job, not a separate agent — but it **is** a separate service account with no write access to findings, only the right to append a retest record. This preserves the "independent retester" structure with minimal code.

---

## 5. Chain-eligibility gate (integration with existing append path)

The existing WORM append route gains one function, called before any entry is written:

```python
def chain_eligible(finding: Finding) -> tuple[bool, str]:
    if finding.status != "reproduced":
        return False, "status_not_reproduced"
    p = finding.provenance
    if p.environment != "production":
        return False, "not_production"
    if p.source_type not in {"measured", "attested", "reproduced"}:
        return False, f"source_type_{p.source_type}"   # simulated never passes
    if not (p.attestation and p.attestation.valid):
        return False, "attestation_invalid"
    if not (p.cross_check and p.cross_check.result == "reproduced"):
        return False, "cross_check_missing_or_divergent"
    if not finding.artifact or not artifact_exists(finding.artifact.storage_ref):
        return False, "artifact_missing"
    if sha256(read_artifact(finding.artifact.storage_ref)) != finding.artifact.hash:
        return False, "artifact_hash_mismatch"
    return True, "ok"
```

Any ineligible append raises `403 CHAIN_INELIGIBLE <reason>` and is logged. The chain never sees a simulated or uncorroborated finding. Appended entries use the existing `canonicalize` (RFC 8785) + SHA-256 + `sha256(prev_hash || payload_hash || seq)` linkage — unchanged from the current implementation.

**POPIA check (water slice):** flow/volume data is operational, not personal — no special-category exposure. The Perry biometric isolation rule is untouched. When Phase 3 extends to hygiene/health water use, per-household findings must switch to hash-commitment-only before the chain append; the gate above gains a `redaction_class` field then, not now.

---

## 6. Fake-data adversarial test suite

All tests run against the live API (no mocks of the signature or cross-check layers — only the *device hardware* is emulated by a test harness holding a real provisioned test keypair).

### 6.1 Test harness

A Python "virtual device" that duplicates the firmware's canonicalisation byte-for-byte (the shared canonical JSON test vectors below make this checkable) and signs with a test key from the registry.

**Shared canonicalisation vectors (firmware and harness must both produce):**
```
Input:  {"seq": 1, "ts": "2026-11-30T08:41:12.318Z", "device_id": "TEST-01", ...}
Output: {"device_id":"TEST-01","node_id":"...","prev_entry_hash":"000...0","seq":1,"ts":"2026-11-30T08:41:12.318Z","values":{...}}
Digest: <sha256 hex>  ← computed identically in C++ test and Python test
```

### 6.2 The tests

| ID | Attack | Expected | Gate |
|---|---|---|---|
| T1 | Genuine signed reading, valid window, cross-check passes | 201 → candidate → captured → reproduced; chain entry exists | G1 |
| T2 | **Replay**: resend T1's exact bytes | 409 `SEQ_REGRESSION`; no new finding | G2 |
| T3 | **Replay+retime**: same signature, mutate `ts`, re-canonicalise | 401 `SIG_INVALID` (signature covers ts) | G2 |
| T4 | **Foreign key**: sign with an unregistered keypair | 401 `UNKNOWN_DEVICE` / `SIG_INVALID` | G3 |
| T5 | **Coordinated lie (single device)**: valid M1 signature, flow values inflated 10× | Accepted at ingest (sig valid), cross-check `divergent`; status stays `candidate`; anomaly finding created | G4 |
| T6 | **Gap attack**: skip seq 1050, send 1051 | 409 `DEVICE_CHAIN_FORK` (or `SEQ_GAP` per policy — must be one, explicitly) | G2 |
| T7 | **Stale clock**: `ts` flagged `stale: true` | Accepted, `MEASURED`, but chain gate refuses (`attestation.valid` carries clock-health) | G4 |
| T8 | **Store tamper**: modify a committed finding's payload in DB | Freeze trigger blocks; if bypassed at DB level, outsider verifier flags `payload tampered` | G5 |
| T9 | **Outsider verification**: export chain + run standalone verifier against anchored root | `✓ Chain verified` with no server cooperation | G6 |

### 6.3 The T5 test detail (this is the one that matters most)

```python
def test_coordinated_lie_single_device(api, test_key_m1, t1_baseline):
    # Inject a physically consistent-but-false flow series, correctly signed.
    readings = synthetic_inflated_flow(scale=10.0, duration_min=15)
    for r in readings:
        resp = api.post("/api/telemetry/ingest", signed(r, test_key_m1))
        assert resp.status_code == 201   # signature is valid — accepted

    # Wait for window close, run cross-check.
    x = api.post(f"/api/findings/{resp.finding_id}/cross-check")
    assert x.result["provenance"]["cross_check"]["result"] == "divergent"
    assert x.result["status"] in {"candidate", "captured"}

    # Chain gate must refuse it.
    with pytest.raises(ChainIneligible) as e:
        append_to_chain(x.result)
    assert e.value.reason == "cross_check_missing_or_divergent"
```

A correctly-signed lie passes the signature gate — by design — and dies at the physics gate. That sentence is the whole point of Phase 3.

---

## 7. Build order (dependency-sequenced)

1. **Schema + gate first** (no hardware): instantiate the Phase 1 Finding schema in the ingest service, implement `chain_eligible()`, wire into the existing append path. Test with hand-crafted findings. — *this is Phase 1 landing in code*
2. **Test harness virtual device**: shared canonicalisation vectors, registry with a test keypair, Gates 1–4 of the ingest handler. Run T2–T4, T6.
3. **Cross-check engine**: replay a recorded (or synthetic-but-labeled-SIMULATED) T1/M1 dataset through the reconciliation; verify tolerance math. Run T5, T7.
4. **Retester job + status machine**: `captured → reproduced → (24h) confirmed`. Run T1 fully.
5. **Exporter + standalone verifier**: chain export, outsider verification script, TSA anchor stub. Run T8, T9.
6. **Real hardware**: flash firmware, provisioning ceremony, run the full T1–T9 suite against physical devices. G1–G6 with hardware are the Phase 3 exit.

Steps 1–5 are all software and can be built and verified in this environment; step 6 requires the physical kit and is the field commissioning milestone.

---

## 8. Risks and honest limits

| Risk | Mitigation | Residual |
|---|---|---|
| Firmware canonicalisation drifts from server | Shared test vectors in CI on both sides | Low if enforced |
| T1 and M1 both compromised by one actor | Two provisioning ceremonies, two secure elements | **Open — Phase 6 (PCA on residuals) is the designed answer** |
| Cross-check tolerance mis-set → false `divergent` or false `reproduced` | Derive uncertainty budget from commissioning data, record derivation in finding | Medium — requires real commissioning, not synthetic data |
| Server DB compromise after commit | Ledger hash chain + freeze triggers + periodic external anchor | Anchored window only; between anchors, a sophisticated attacker with DB write could attempt full-chain rewrite — detected by signature over head, prevented fully only by anchor frequency |
| Test key leakage mistaken for device key | Test keys in separate registry namespace `TEST-*`, findings from them forced `environment: staging` | Low |

**Stated plainly:** this slice proves that a *single-device* lie cannot enter the chain undetected. It does not prove a multi-device coordinated compromise cannot. That is Phase 6's contract, and this spec deliberately does not claim it.
