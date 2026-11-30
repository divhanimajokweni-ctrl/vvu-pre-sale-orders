---
name: searm-popia-gxp
description: Enforces the SEARM POPIA (Protection of Personal Information Act, South Africa), consent, and GxP (Good Practice, FDA/EMA regulated environments) boundary compliance discipline. The ledger holds salted hashes only — never raw PHI (Personal Health Information) or names. Consent receipts are explicitly recorded. For regulated environments (Aspen, Fresenius), SEARM produces an independent evidence copy that sits entirely outside the GxP boundary, never replacing validated systems. Use this skill whenever the agent is implementing a chain entry that may contain personal data, designing a consent flow, integrating with a regulated environment, or reviewing what data may appear in the chain. Also trigger when the user mentions "POPIA", "GDPR", "HIPAA", "GxP", "GMP", "FDA", "EMA", "regulated environment", "Aspen", "Fresenius", "PHI", "PII", "consent", "salted hash", "data diode", "evidence copy", or any compliance-related term. This skill rejects any chain entry that stores raw PHI, any audit log without consent receipts, and any SEARM deployment that attempts to replace a validated GxP system.
---

# SEARM Skill 11 · POPIA, Consent, and GxP Boundary Compliance

## The Three Constraints

SEARM operates across regulated environments — healthcare (POPIA, HIPAA), pharma manufacturing (GxP), finance (FICA, KYC), government (municipal data protection). Each environment has its own compliance regime, but three constraints are universal across all of them:

1. **The ledger holds salted hashes, never raw personal data.** A chain entry can prove that a heart rate of 72 BPM was measured from "this device at this time" without storing whose heart rate it was. The patient's identity lives in a separate consent registry (also hashed, also consented) that maps to the chain entry by reference, not by name.

2. **Consent is recorded as a receipt.** Every data collection — every wearable paired, every BLE scan, every TrueDepth face scan, every transaction sequence observed — has a corresponding consent receipt in the chain. No consent receipt, no data collection. Consent can be withdrawn, and withdrawal produces a new receipt that revokes the prior consent.

3. **In regulated environments, SEARM produces an independent evidence copy outside the GxP boundary.** SEARM does not replace the validated system. SEARM does not feed data back into the validated system. SEARM reads (passively, per Skill 9) and produces its own evidence — which an auditor can compare against the validated system's records, but which does not modify or interlock with the validated system.

## Why This Exists

Personal data — health vitals, transaction histories, biometric identifiers — is the most regulated category of data SEARM touches. POPIA (South Africa), GDPR (EU), HIPAA (US health), LGPD (Brazil) — all converge on the same principles:

- **Purpose limitation** — data collected for one purpose may not be used for another without fresh consent
- **Data minimisation** — collect only what is needed; do not store identifiers when a hash will do
- **Consent** — collection requires explicit, informed, withdrawable consent
- **Right to access** — the data subject may request all data held about them
- **Right to erasure** — the data subject may request deletion (complicated for an append-only chain; SEARM's answer is "cryptographic erasure" — see below)

GxP environments (pharma manufacturing, regulated medical devices) add a further constraint: the validated system — the SCADA, the MES, the electronic batch record — has been formally validated under GMP / FDA 21 CFR Part 11. Any software that touches the validated system, or that is used to make GxP decisions, must itself be validated. SEARM does not seek GxP validation; instead, SEARM produces an *independent evidence copy* that sits outside the GxP boundary. The auditor compares SEARM's evidence against the validated system's records; SEARM does not become part of the validated system.

## When To Apply

Apply this skill whenever you are:

- Implementing a chain entry that may contain personal data (vitals, transaction IDs, names, faces, biometric identifiers)
- Designing a consent flow (onboarding a wearable, a BLE device, a TrueDepth scan)
- Implementing a "right to access" or "right to erasure" response
- Integrating with a regulated environment (Aspen pharma, Fresenius medical, any FDA-regulated facility)
- Reviewing what data may appear in the chain
- Reviewing what data may appear in agent memory (per Skill 6)
- Reviewing what data may appear in the public repo (per Skill 5)

## How To Apply

### The Salted Hash Rule

Every chain entry that touches personal data stores salted hashes, not raw values. The salt is per-subject, generated at consent time, stored in the consent registry (which is itself encrypted at rest and access-controlled).

**Example — Vitals entry:**

```json
{
  "type": "VITALS",
  "metrics": { "heart_rate": 72 },
  "source": "wearable_device",
  "subject_hash": "sha256(salt_subject_001 || subject_id)",
  "device_hash": "sha256(salt_subject_001 || device_id)",
  "timestamp": "2026-11-05T14:32:03Z",
  "consent_receipt_seq": 4210,
  "meta": { "signature": "...", "mode": "LIVE" }
}
```

The `subject_hash` is `SHA256(salt || subject_id)` where `salt` is the per-subject salt generated at consent time. The verifier can confirm that the entry is consistent (same subject_hash across entries from the same subject) without learning who the subject is.

The raw `subject_id` (patient name, customer ID, employee number) is stored in the consent registry — a separate, access-controlled, encrypted database — never in the chain.

**The heart_rate value itself (72) is stored raw** — it is a measurement, not an identifier. POPIA does not consider "heart rate = 72" to be personal data unless it is paired with an identifier. The salted `subject_hash` breaks the pairing.

### What May Not Appear In The Chain

The chain (which is publicly verifiable, append-only, and exportable) must never contain:

- Names (patient names, customer names, employee names)
- Government IDs (ID numbers, passport numbers, tax numbers)
- Contact details (email, phone, address)
- Account numbers (bank account, medical aid number, policy number)
- Biometric identifiers (raw face data, raw fingerprint, raw voiceprint)
- Raw transaction identifiers (full card numbers, full IBANs, full account references)
- Geolocation precise enough to identify an individual (< 100m for a residence)

What may appear in the chain:

- Measured values (heart rate, flow rate, voltage, transaction amount — though amount may be bucketed for very-high-value transactions)
- Salted hashes of identifiers
- Device identifiers (BLE MAC addresses may be hashed if the device is uniquely tied to an individual; may be raw if the device is a shared asset like a PLC)
- Timestamps
- Source labels (which sensor, which integration)
- Consent receipt sequence numbers (linking to the consent registry)

### The Consent Receipt

Every data collection has a corresponding consent receipt in the chain. The consent receipt records:

```json
{
  "type": "CONSENT_RECEIPT",
  "subject_hash": "sha256(salt_subject_001 || subject_id)",
  "scope": "vitals_collection",
  "purpose": "operational_monitoring",
  "duration_days": 365,
  "withdrawable": true,
  "consent_method": "explicit_tap",
  "consented_at": "2026-11-05T14:31:00Z",
  "expires_at": "2027-11-05T14:31:00Z",
  "meta": { "signature": "...", "mode": "LIVE" }
}
```

A data collection without a corresponding consent receipt is forbidden. The verifier can be extended to check that every `VITALS` entry has a corresponding `CONSENT_RECEIPT` for the same `subject_hash` that is valid at the entry's timestamp.

### Consent Withdrawal

Consent can be withdrawn. Withdrawal produces a new receipt:

```json
{
  "type": "CONSENT_WITHDRAWAL",
  "subject_hash": "sha256(salt_subject_001 || subject_id)",
  "withdraws_seq": 4210,
  "withdrawn_at": "2026-11-06T10:00:00Z",
  "reason": "user_request",
  "meta": { "signature": "...", "mode": "LIVE" }
}
```

After withdrawal, no new `VITALS` entries for that `subject_hash` may be appended. Existing entries remain in the chain (the chain is append-only — see Skill 3) but are flagged as `consent_withdrawn` in any UI rendering.

### Cryptographic Erasure

The "right to erasure" is complicated for an append-only chain. SEARM cannot delete a chain entry without breaking the chain (which would fail verification). SEARM's answer is **cryptographic erasure**:

1. The subject requests erasure
2. SEARM records a `CRYPTOGRAPHIC_ERASURE` receipt in the chain, naming the `subject_hash` and the entries affected
3. SEARM destroys the salt for that subject (stored in the consent registry)
4. The chain entries remain, but their `subject_hash` values are now unlinkable — without the salt, no one can map `sha256(salt || subject_id)` back to the subject

The chain still verifies cryptographically (the entries are unchanged). The auditor can confirm that the system has the data it claims to have. But the link between the entries and the subject is broken — the data has been effectively erased at the semantic level.

This is a recognised pattern in privacy-preserving audit logs (see "Crypto-erasable audit logs" in the privacy engineering literature).

### The GxP Boundary

For regulated environments (Aspen, Fresenius, any GMP-validated facility), SEARM operates as an *independent evidence copy*:

1. **SEARM does not connect to the validated system.** SEARM reads via passive taps (per Skill 9). The validated SCADA / MES / EBR does not know SEARM exists.
2. **SEARM's evidence is not used for GxP decisions.** GxP decisions are made by the validated system. SEARM's evidence is for *audit* — comparing against the validated system's records, surfacing discrepancies, proving that what the validated system reported is consistent with what was actually measured.
3. **SEARM does not feed data back into the validated system.** No data diode from SEARM back to the GxP system. SEARM's output goes to the auditor, the regulator, the customer's compliance team — not back into the validated loop.
4. **SEARM's evidence sits outside the GxP validation boundary.** The customer's GxP validation does not cover SEARM. SEARM is not part of the GxP system; SEARM is a separate audit tool.

The pilot agreement for a GxP-regulated client must explicitly state:

- SEARM is read-only (per Skill 9)
- SEARM is not part of the validated system
- SEARM's evidence is for audit, not for GxP decisions
- SEARM does not feed data back into the validated system

### The PHI / PII Audit

Periodically (e.g., before each release, before each audit), scan every chain entry in the test fixtures, demo data, and production samples:

- [ ] No raw names appear
- [ ] No raw government IDs appear
- [ ] No raw contact details appear
- [ ] No raw account numbers appear
- [ ] No raw biometric identifiers appear (no raw face data, no raw fingerprint)
- [ ] Every chain entry that touches personal data has a corresponding `CONSENT_RECEIPT`
- [ ] Every `CONSENT_RECEIPT` has an `expires_at` and a `withdrawable: true` field
- [ ] Consent withdrawals are reflected in subsequent entries (no new entries for withdrawn subjects)

A pre-commit hook (`scripts/phi-scan.sh`) runs these checks on test fixtures and refuses the commit if any violation is found.

## Worked Examples

### Example 1 — Storing a heart rate

**Bad (raw subject identifier):**
```json
{
  "type": "VITALS",
  "patient_name": "John Doe",
  "patient_id": "NMB-001-2026",
  "metrics": { "heart_rate": 72 },
  "timestamp": "2026-11-05T14:32:03Z"
}
```

**Why bad:** `patient_name` and `patient_id` are PHI. They cannot appear in the chain.

**Good (salted hash):**
```json
{
  "type": "VITALS",
  "subject_hash": "sha256(a3f8c21e9b7d4e6f... || John Doe)",
  "metrics": { "heart_rate": 72 },
  "source": "wearable_device",
  "consent_receipt_seq": 4210,
  "timestamp": "2026-11-05T14:32:03Z",
  "meta": { "signature": "...", "mode": "LIVE" }
}
```

### Example 2 — Consent flow

```js
// 1. User pairs a wearable; explicit consent is requested
const consent = await requestConsent({
  subjectId: user.id,
  scope: 'vitals_collection',
  purpose: 'operational_monitoring',
  durationDays: 365,
  method: 'explicit_tap',
});

if (!consent.granted) {
  return; // No data collection
}

// 2. Generate per-subject salt and store in consent registry (encrypted)
const salt = generateSalt(32);
await consentRegistry.store({
  subjectId: user.id,
  salt,
  scope: consent.scope,
  expiresAt: consent.expiresAt,
});

// 3. Emit consent receipt to chain
const subjectHash = sha256(salt + user.id);
await chain.append({
  type: 'CONSENT_RECEIPT',
  subject_hash: subjectHash,
  scope: consent.scope,
  purpose: consent.purpose,
  duration_days: consent.durationDays,
  withdrawable: true,
  consent_method: 'explicit_tap',
  consented_at: new Date().toISOString(),
  expires_at: consent.expiresAt,
});

// 4. Now data collection may proceed
// Every VITALS entry references the subject_hash and the consent_receipt_seq
```

### Example 3 — Right to erasure

```js
// 1. Subject requests erasure
const subject = await identifySubject(request);
const consentRecords = await consentRegistry.findBySubject(subject.id);

// 2. Emit cryptographic erasure receipt
await chain.append({
  type: 'CRYPTOGRAPHIC_ERASURE',
  subject_hash: consentRecords[0].subjectHash,
  affected_entries: 'all_with_subject_hash',
  erased_at: new Date().toISOString(),
  reason: 'user_request',
});

// 3. Destroy the salt in the consent registry
await consentRegistry.destroySalt(subject.id);

// 4. The chain entries remain, but the subject_hash is now unlinkable
// Without the salt, no one can map sha256(salt || subject_id) back to the subject
```

### Example 4 — Aspen / Fresenius GxP deployment

**Pilot agreement clause:**
```md
## SEARM at [Regulated Facility]

SEARM is deployed as an independent evidence copy:

1. SEARM reads telemetry via passive taps (read-only — see Skill 9).
2. SEARM is not part of the validated GxP system.
3. SEARM's evidence is for audit purposes only — comparing against the validated system's records.
4. SEARM does not feed data back into the validated system.
5. GxP decisions continue to be made by the validated system, unchanged by SEARM's presence.

The customer's GxP validation does not cover SEARM. SEARM is a separate audit tool.
```

## Test Checklist

- [ ] No raw PHI / PII appears in any chain entry, test fixture, or demo data
- [ ] Every chain entry that touches personal data has a corresponding consent receipt
- [ ] Consent receipts include `expires_at` and `withdrawable: true`
- [ ] Consent withdrawal is reflected in subsequent entries (no new entries for withdrawn subjects)
- [ ] Cryptographic erasure works — destroying the salt breaks the link between `subject_hash` and the subject
- [ ] GxP-regulated deployments have the explicit "independent evidence copy" clause in the pilot agreement
- [ ] SEARM does not feed data back into validated GxP systems
- [ ] The PHI/PII audit script runs in CI and refuses commits that violate the rules

## Related Skills

- **Skill 1 (No-Primitives Law)** — the salted-hash discipline is part of not fabricating values.
- **Skill 3 (WORM Chain)** — defines the chain entry types (`CONSENT_RECEIPT`, `CONSENT_WITHDRAWAL`, `CRYPTOGRAPHIC_ERASURE`).
- **Skill 5 (Dual-Licensing)** — the public repo does not contain customer-specific PHI configurations.
- **Skill 6 (Agent Memory)** — agent memory files do not store raw PHI; only salted hashes and references to the chain.
- **Skill 9 (Read-Only Edge)** — the GxP boundary is enforced by read-only discipline at the edge.

## The One-Liner

> *The ledger proves what was measured, never who was measured. Consent is a receipt. In regulated environments, SEARM sits beside the validated system, never inside it.*
