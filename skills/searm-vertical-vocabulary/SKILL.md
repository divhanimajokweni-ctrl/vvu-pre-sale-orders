---
name: searm-vertical-vocabulary
description: Enforces the SEARM vertical skinning discipline and exact string vocabulary. One engine powers multiple verticals (Health, Finance, Industrial, Infrastructure, Community/Gov); each skin changes only the narrative, never the physical estate. Use this skill whenever the agent is rendering a vertical-specific UI, naming a component, emitting a receipt type, or choosing a string for a chain entry. Also trigger when the user mentions "vertical", "skin", "ENGINE", "DRIVETRAIN", "LIVE", "SIM", "DEMO", "FRAUD_PATTERN_DETECTED", "LEAK_ACTIVE", "BREAKER_TRIPPED", "WATER_LOSS_RECEIPT", "NODE_UNREACHABLE", "SENSOR_ABSENT", or any vertical-specific component name. This skill rejects any invented component ID, any string not in the canonical vocabulary, and any skin that modifies the underlying estate.
---

# SEARM Skill 8 · Vertical Skinning & Exact Vocabulary

## The One Engine, Many Skins

SEARM is one engine. The cryptographic substrate — Claim → Proof Obligation → Evidence → Verification → Decision → Receipt — is identical across every vertical. What changes between verticals is the **skin**: the UI, the data source, the labels, the receipts, the asset names. The skin is the narrative; the engine is the estate.

The discipline is: a skin changes only the narrative. It never modifies the engine, the chain format, the signature scheme, the failure modes, or the receipt types. A hospital skin, a bank skin, a water-utility skin, a mine skin — all run the same `verify-chain.js`, all produce chains that interleave cleanly, all interoperate at the engine level.

This is what makes SEARM scalable. Adding a new vertical is a skinning exercise, not an engineering exercise.

## Why This Exists

If every vertical had its own engine, SEARM would have N codebases to maintain, N verifier implementations to keep in sync, N chain formats that don't interoperate. The cryptographic substance would drift, and a receipt from the health vertical would not be verifiable by the same auditor who verifies a receipt from the finance vertical.

By keeping one engine and many skins, SEARM ensures that:

1. An auditor learns one verifier, not N.
2. A new vertical is weeks of skinning work, not months of engine work.
3. Cross-vertical evidence (a health claim that depends on a financial transaction; an industrial claim that depends on an infrastructure uptime) is naturally expressible in the same chain.
4. The cryptographic substance stays constant — there is no "health Ed25519" vs "finance Ed25519" divergence.

## When To Apply

Apply this skill whenever you are:

- Rendering a vertical-specific UI (a hospital view, a bank statement, a factory floor, a ward map)
- Naming a component (an asset ID, a sensor ID, a metric name)
- Emitting a receipt type (which string? `LEAK_ACTIVE` vs `BREAKER_TRIPPED` vs `FRAUD_PATTERN_DETECTED`)
- Choosing a label for a chain entry's `type` field
- Adding a new vertical (the skinning exercise)
- Reviewing whether a skin is "narrative-only" or accidentally modifying the engine

## The Vertical Table

Each vertical has a defined skin, estate, and fail-closed trigger:

| Vertical | Skin (UI / data source) | Estate (what is being proven) | Fail-Closed Trigger |
|---|---|---|---|
| **Health / Wearables** | Universal Avatar (Biometrics + Health Apps) | Human Vitals (HR, SpO2, HRV) | Sensor removed → `SENSOR_ABSENT` (0 BPM rejected) |
| **Finance / Fraud** | Payment Gateways & Core Banking | Transaction Sequences (Beneficiary creation, balance checks) | Unusual sequence anomaly → `FRAUD_PATTERN_DETECTED` |
| **Industrial / IoT** | Digital Twins (Heavy Machinery, Factories) | Plant telemetry (Water flow, breaker state, temperature) | Pipe leak or overcurrent → `LEAK_ACTIVE` / `BREAKER_TRIPPED` |
| **Infrastructure** | Uptime Dashboards (Hosting, DNS, Edge Nodes) | Server health, routing stability, network uptime | Node offline / DDoS → `NODE_UNREACHABLE` |
| **Community / Gov** | Smart City Dashboards (Water, Power, Roads) | Bulk utilities in vs. billed out, physical asset state | 8.0 L/s missing → `WATER_LOSS_RECEIPT` |

## The Exact Vocabulary

These strings are canonical. The agent must use them exactly — not paraphrased, not translated, not "improved". The verifier and the chain expect these strings.

### Receipt Types (chain entry `type` field)

- `VITALS` — a biometric reading (HR, SpO2, HRV, BP, hydration, temp, ECG)
- `TELEMETRY` — a generic telemetry reading (flow, pressure, temperature, voltage, current)
- `TRANSACTION` — a financial transaction observation
- `UPTIME` — an infrastructure uptime observation
- `ABSENCE_RECEIPT` — a sensor-absence receipt (issued when a sensor goes silent)
- `HEARTBEAT` — an engine liveness receipt (issued every 60s)
- `LEAK_RECEIPT` — an industrial leak detection receipt
- `BREAKER_RECEIPT` — an industrial breaker trip receipt
- `FRAUD_RECEIPT` — a finance fraud pattern receipt
- `WATER_LOSS_RECEIPT` — a community/gov water loss receipt
- `NODE_UNREACHABLE_RECEIPT` — an infrastructure node unreachable receipt
- `TSA_ANCHOR` — a TSA timestamp anchor entry

### Receipt Reasons (`reason` field)

- `SENSOR_ABSENT` — sensor returned no data
- `LEAK_ACTIVE` — leak detected and ongoing
- `BREAKER_TRIPPED` — breaker state changed to TRIPPED
- `FRAUD_PATTERN_DETECTED` — fraud pattern observed
- `WATER_LOSS` — water loss exceeding threshold
- `NODE_UNREACHABLE` — node ping failed
- `NO_DATA_60S` — no data for 60s (heartbeat reason)
- `LIVENESS` — engine alive (heartbeat reason)
- `EVIDENCE_LOST` — evidence count went to 0
- `VERIFICATION_FAILED` — claim state in denial set
- `SAFETY_VIOLATION` — safety-critical claim without override
- `STALE_EVIDENCE` — evidence aged past freshness bound
- `INTEGRITY_BREACH` — N_ind below threshold

### Vertical-Specific Component Names

| Vertical | Component vocabulary |
|---|---|
| Industrial / IoT | `ENGINE`, `DRIVETRAIN`, `CABIN`, `CHASSIS`, `TORQUE`, `PUMP_STATION`, `PIPE`, `BREAKER`, `VLT_DRIVE` |
| Health / Wearables | `WEARABLE`, `AVATAR`, `PATIENT`, `HOSPITAL`, `CLINIC` |
| Finance | `BENEFICIARY`, `TRANSACTION`, `PAYMENT_GATEWAY`, `CORE_BANKING` |
| Infrastructure | `EDGE_NODE`, `DNS_SERVER`, `HOSTING_NODE` |
| Community / Gov | `WARD`, `BULK_METER`, `BILLED_METER`, `ROAD_SEGMENT`, `SCHOOL`, `EMERGENCY_UNIT` |

### Mode Tags

Every value in the chain carries a mode tag:

- `LIVE` — measured from a real sensor in production
- `SIM` — produced by a deterministic simulation (tagged in the chain entry's `meta.sim`)
- `DEMO` — produced for demo purposes (tagged in the chain entry's `meta.demo`)

A chain may contain entries of all three modes. The verifier does not distinguish between them at the cryptographic level — a `LIVE` entry and a `DEMO` entry are both valid chain entries — but the UI must visually distinguish them, and the receipts produced for downstream consumers must carry the mode tag.

## The Anti-Invention Rule

The agent must never invent a component ID for a model that does not have one. If the user says "render the Isuzu D-Max engine", the agent uses `ENGINE` (which is in the vocabulary) and the asset's actual ID (`Chassis #VW-8821`, `Engine #ISUZU-554` — these are real asset IDs from the asset ledger). The agent does not invent `ENGINE_001` or `motor_v2` or `powertrain_a`.

This rule applies to:

- Asset IDs (chassis numbers, engine numbers, parts lot numbers)
- Sensor IDs (PLC tap names, BLE device names, HealthKit source names)
- Metric names (heart_rate, flow_in, flow_out — not HR, FIN, FOUT)
- Receipt types (the canonical strings above, not invented variants)

If the user asks for a component that does not exist in the vocabulary, the agent asks the user to define it (and add it to the vocabulary file) before rendering. The agent does not silently invent a string.

## The Skinning Discipline

When rendering a skin, the agent changes:

- The UI layout (a hospital view looks different from a bank statement)
- The data source (HealthKit vs a PLC tap vs a payment gateway)
- The labels (the word "Vital" vs "Transaction" vs "Telemetry")
- The asset names (the patient's name vs the chassis number vs the transaction ID — though all of these are salted-hashed in the chain per Skill 11)
- The receipt types emitted (a hospital emits `VITALS` + `SENSOR_ABSENT`; a bank emits `TRANSACTION` + `FRAUD_PATTERN_DETECTED`)

The agent does **not** change:

- The chain format (every skin uses the same `chain.json` schema)
- The hash functions (every skin uses SHA-256 + Ed25519)
- The canonicalisation (every skin uses RFC 8785 JCS via `canonicalize`)
- The verifier (every skin is verified by the same `verify-chain.js`)
- The failure modes (every skin produces the same five failure modes when tampered)
- The mode tags (`LIVE` / `SIM` / `DEMO` are universal)

## Worked Examples

### Example 1 — Adding a new vertical

**Question:** "Add a SEARM vertical for solar farm monitoring."

**Skinning steps:**

1. **Define the skin** — the UI is a solar farm digital twin (panels, inverters, meters); the data source is the inverter's Modbus TCP interface; the labels are `SOLAR_PANEL`, `INVERTER`, `METER`, `IRRADIANCE`, `DC_VOLTAGE`, `AC_POWER`.
2. **Define the estate** — what is being proven: the plant's actual power output vs the metered output, the inverter efficiency, the panel-level performance.
3. **Define the fail-closed trigger** — `INVERTER_OFFLINE` (inverter reports no AC power for >15s) or `PANEL_STRING_DOWN` (a string of panels reports zero DC voltage).
4. **Define the receipt type** — `INVERTER_OFFLINE_RECEIPT`, `PANEL_STRING_RECEIPT`. **These new strings must be added to the vocabulary file before use.**
5. **Reuse the engine** — same `chain.append()`, same `verify-chain.js`, same Ed25519 signatures, same TSA anchoring. No engine modifications.
6. **Tag the mode** — every value is `LIVE` (from the real inverter) or `SIM`/`DEMO` (if simulating).

### Example 2 — Naming a sensor

**Bad (invented):**
```js
await chain.append({
  type: 'TELEMETRY',
  source: 'sensor_42',          // invented
  metrics: { fin: 41.3, fout: 33.3 },  // abbreviated, non-canonical
});
```

**Good (canonical):**
```js
await chain.append({
  type: 'TELEMETRY',
  source: 'plc_tap_N02',       // real PLC tap identifier
  metrics: { flow_in: 41.3, flow_out: 33.3 },  // canonical metric names
});
```

### Example 3 — Emitting a fraud receipt

**Bad:**
```js
await chain.append({
  type: 'ALERT',                // not in vocabulary
  source: 'banking_app',
  reason: 'suspicious_activity',  // paraphrased
});
```

**Good:**
```js
await chain.append({
  type: 'FRAUD_RECEIPT',
  source: 'stitch_payment_gateway',
  reason: 'FRAUD_PATTERN_DETECTED',
  pattern: 'beneficiary_created_then_high_value_transfer',
  beneficiary_hash: saltHash(beneficiaryId),  // POPIA — see Skill 11
  transaction_hash: saltHash(transactionId),
  amount: 45000,
  timestamp: new Date().toISOString(),
});
```

### Example 4 — Rendering a hospital skin

The skin changes the narrative (the UI shows a patient, vitals, an avatar) but not the estate (the chain entry is still a `VITALS` entry with `source: "healthkit"` or `source: "truedepth_face_scan"`).

```jsx
function HospitalSkin({ patient, vitals, chainEntry }) {
  return (
    <div className="hospital-skin">
      <PatientAvatar patientHash={patient.hash} />
      <VitalsChart vitals={vitals} />
      <ChainEntryBadge entry={chainEntry} />  {/* shows type=VITALS, source=healthkit */}
      <ModeBadge mode={chainEntry.meta.demo ? 'DEMO' : 'LIVE'} />
    </div>
  );
}
```

The skin reads the chain entry but does not modify it. The verifier sees the same chain entry regardless of which skin rendered it.

## Test Checklist

- [ ] Every receipt type is one of the canonical strings (no invented `ALERT`, `WARNING`, `EVENT`)
- [ ] Every component name is one of the canonical vocabulary items (no invented `ENGINE_001`)
- [ ] Every chain entry carries a mode tag (`LIVE`, `SIM`, or `DEMO`) in `meta`
- [ ] Adding a new vertical does not modify `verify-chain.js`, the chain format, or the signature scheme
- [ ] The same `verify-chain.js` verifies chains from every vertical
- [ ] Cross-vertical chains (entries from multiple verticals in one chain) interleave cleanly

## Related Skills

- **Skill 1 (No-Primitives Law)** — the vocabulary is part of the discipline of not inventing values.
- **Skill 3 (WORM Chain)** — defines the entry types and structure.
- **Skill 7 (Fail-Closed Monitoring)** — defines when each receipt type is emitted.
- **Skill 10 (Claim Classification)** — the mode tags (`LIVE`, `SIM`, `DEMO`) are part of the vocabulary.

## The One-Liner

> *One engine, many skins. The skin changes the narrative; the estate — the chain, the verifier, the math — stays constant.*
