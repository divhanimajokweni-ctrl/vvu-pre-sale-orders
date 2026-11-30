---
name: searm-estate-drift-check
description: The final review gate for SEARM — every new feature, artifact, code change, or claim must pass the Estate/Narrative Drift Check before it ships. The check asks one question: "Does this change what is physically true, or only how it is shown?" If the answer is "it changes what is physically true", the change is forbidden. Use this skill whenever the agent is finalizing a feature, reviewing a PR, preparing a release, writing a commit message, or making any change that touches the boundary between physical reality and rendered narrative. Also trigger when the user mentions "drift check", "estate", "narrative", "review", "before merge", "before ship", "before release", "does this change the estate", "receipt and verifier", or any decision that requires the final go/no-go on a SEARM artifact. This skill is the master gate — it invokes the other 11 skills as needed and produces the final verdict.
---

# SEARM Skill 12 · Estate / Narrative Drift Check

## The Master Gate

This is the final skill. Every other SEARM skill feeds into it. Before any new feature, artifact, code change, documentation update, or claim ships — it passes through this gate.

The gate asks one question:

> *Does this change what is physically true, or only how what is physically true is shown?*

If the answer is "it changes what is physically true" — for example, by writing a flow value into a chain entry that did not come from a sensor, by interpolating a missing reading, by inventing a component ID, by adding a control write to a PLC, by storing raw PHI in the chain, by claiming "deployed for" without a signed agreement, by adding a phone-home call to the verifier, by silently falling back to a default value — the change is forbidden. Stop. Reconsider. The change is a drift away from the SEARM philosophy, and SEARM's value proposition collapses the moment the philosophy drifts.

If the answer is "it changes only how what is physically true is shown" — for example, by adding a new chart, by changing the UI theme, by adding a new vertical skin, by improving the verifier's error messages, by adding a new mode tag — the change is permitted. The narrative may shift freely; the estate may not.

## Why This Exists

Every drift starts small. A developer adds a "fallback value" so the dashboard doesn't show `null` while waiting for a sensor. A marketer writes "deployed at" instead of "pilot in discussion with" because it sounds better. An engineer adds a "write back to the PLC" feature because the client asked. A product manager asks for raw patient names in the chain "for debugging". Each drift is small; each is defensible in the moment; each erodes the SEARM philosophy by a fraction.

After a hundred drifts, SEARM is no longer SEARM. It is just another dashboard. It produces "evidence" that includes interpolations, "receipts" that include fabricated values, "deployments" that are actually just discussions, "audits" that include PHI, "read-only" integrations that write back. The receipts it produces are no longer receipt-grade. The auditor can no longer trust them.

The Estate/Narrative Drift Check is the gate that catches the drift before it ships. Every change passes through it. Every drift is rejected. The philosophy is preserved.

## When To Apply

Apply this skill:

- Before merging any PR
- Before releasing any version
- Before publishing any artifact (README, pitch deck, blog post, customer communication)
- Before shipping any demo, demo data, or test fixture
- Before any change that touches the chain, the verifier, the UI, the edge node, the agent memory, or the documentation
- When in doubt about whether a change is acceptable

## The Five-Question Drift Check

For any change, ask these five questions in order. A "no" to any question fails the check.

### Question 1: Does it change what is physically true?

The change must not modify the estate. Concretely:

- Does it write a value into the chain that did not come from a real sensor (or a tagged DEMO/SIM source)?
- Does it interpolate, extrapolate, or fabricate a value to "fill in" a gap?
- Does it cache a stale value and present it as current?
- Does it modify a chain entry after it has been signed?
- Does it invent a component ID, sensor ID, or asset name that does not exist in reality?

If any answer is yes, the change fails. See Skill 1 (No-Primitives Law).

### Question 2: Does it require a phone-home, an API key, or a login to verify?

The change must not compromise local-first verification. Concretely:

- Does it add a network call to the verifier?
- Does it require an API key to read or verify a chain?
- Does it require a login wall?
- Does it phone home on startup, on chain append, or on verifier run?
- Does it auto-update silently?

If any answer is yes, the change fails. See Skill 2 (Local-First Architecture).

### Question 3: Does it break the chain's cryptographic integrity?

The change must not weaken the chain. Concretely:

- Does it change the canonicalisation away from RFC 8785 JCS?
- Does it change the hash function away from SHA-256?
- Does it change the signature scheme away from Ed25519?
- Does it change the domain separation strings (`VVU-SOURCE-v1`, `VVU-CHAIN-v1`) without bumping the version?
- Does it break any of the five failure mode tests (tamper, delete, splice, spoof, wrong-chain)?
- Does it allow the verifier to "pass" a chain that should "fail"?

If any answer is yes, the change fails. See Skill 3 (WORM Chain).

### Question 4: Does it touch the client's operational technology, store raw personal data, or claim "deployed" without a signed agreement?

The change must not violate the OT/privacy/truth disciplines. Concretely:

- Does it add a write to a PLC, robot, BMS, or MES? (See Skill 9.)
- Does it store raw PHI / PII in the chain? (See Skill 11.)
- Does it claim "deployed for" or "in production at" without a signed pilot agreement? (See Skill 10.)
- Does it leak customer identifiers into the public repo? (See Skill 5.)
- Does it invent a receipt type, component name, or mode tag not in the canonical vocabulary? (See Skill 8.)

If any answer is yes, the change fails.

### Question 5: Does the change hand the user the receipt and the verifier?

The change must preserve SEARM's value proposition: the user does not need to trust SEARM. Concretely:

- After the change, can a user take the `chain.json` file, run `verify-chain.js`, and get `CHAIN INTACT: N entries verified`?
- After the change, can an auditor verify the chain without contacting SEARM, without an API key, without logging in?
- After the change, does the chain still produce the five failure mode errors when tampered?
- After the change, does the chain still emit `SENSOR_ABSENT` receipts for absent data?
- After the change, is the chain still backwards-compatible (chains verified by v1.0 still verify on the new version)?

If any answer is no, the change fails.

## The Decision Matrix

| All five questions answer "no" (or "yes, in the approved direction") | The change passes the drift check. Ship it. |
| Any question answers "yes" (in the forbidden direction) | The change fails the drift check. Do not ship. Fix the underlying issue, then re-run the check. |

A failed drift check is not a punishment. It is a signal that the change drifts from the SEARM philosophy, and the drift needs to be corrected before the change is acceptable. Often, the fix is small: remove the fallback value; remove the phone-home call; replace "deployed for" with "pilot in discussion with"; salt-hash the identifier; remove the write to the PLC.

## The Pre-Ship Ritual

Before any release, the agent (or the team) walks through every change since the last release and applies the drift check to each. The ritual:

1. List every commit since the last release
2. For each commit, run the five-question drift check
3. If any commit fails, hold the release; fix the commit (or revert it); re-run
4. If all commits pass, ship the release
5. Record the drift-check results in the release notes (e.g., "All N commits since v1.2 passed the Estate/Narrative Drift Check")

This ritual is the SEARM equivalent of a "code review" — but instead of reviewing for style, bugs, or performance, it reviews for philosophical drift. The drift check is what keeps SEARM honest over years and across many contributors.

## Worked Examples

### Example 1 — Adding a "smart default" feature

**Proposed change:**
```js
// If the sensor returns null, use the median of the last 10 readings
const value = reading ?? median(last10Readings);
```

**Drift check:**
- Q1: Does it change what is physically true? **Yes — it fabricates a value when the sensor is silent.**
- **Fails.** The change is forbidden. Use `SENSOR_ABSENT` instead (Skill 1, Skill 7).

### Example 2 — Adding a "verify with our cloud" button

**Proposed change:**
```js
// Add a button that posts the chain to api.searm.io for "cloud verification"
button('Verify with SEARM Cloud', () => fetch('https://api.searm.io/verify', { method: 'POST', body: chainFile }));
```

**Drift check:**
- Q2: Does it require a phone-home to verify? **Yes — it adds a network call to the verifier.**
- Q5: Does the change preserve local-first verification? **No — it implies cloud verification is needed.**
- **Fails.** The change is forbidden. The verifier runs locally, period (Skill 2).

### Example 3 — Adding a new vertical skin (solar farm)

**Proposed change:** A new solar-farm skin with `INVERTER_OFFLINE` receipt type, added to the vocabulary file.

**Drift check:**
- Q1: Does it change what is physically true? **No — it renders data from a real inverter.**
- Q2: Does it require a phone-home? **No.**
- Q3: Does it break the chain's integrity? **No — uses the same chain format.**
- Q4: Does it touch OT, store PHI, or claim "deployed"? **No — skin only; read-only integration; no PHI.**
- Q5: Does it preserve receipt + verifier? **Yes — the chain still verifies locally.**
- **Passes.** Ship it.

### Example 4 — Adding a "deployed at" claim to the README

**Proposed change:**
```md
SEARM is deployed at Nelson Mandela Bay, Bird Street site.
```

**Drift check:**
- Q4: Does it claim "deployed" without a signed agreement? **Depends — is there a signed pilot agreement?**
  - If yes, the claim is acceptable in the private pitch deck (with qualifier "pilot active at"); still forbidden in the public README (which strips client names per Skill 5).
  - If no, the claim fails. Use "pilot in discussion with" (and only in the private pitch deck).
- **Conditional.** Verify the pilot agreement exists before using "deployed at".

### Example 5 — Adding a console.log to the verifier

**Proposed change:**
```js
console.log('Verifying chain…', chainPath);
```

**Drift check:**
- Q1-Q4: All no.
- Q5: Does it preserve receipt + verifier? **Yes — a console.log does not affect verification.**
- **Passes.** Ship it. (Though consider whether the log is desirable in production — that's a code review concern, not a drift check concern.)

## The Test Checklist

Before any release:

- [ ] Every commit since the last release has been drift-checked
- [ ] The drift-check results are recorded in the release notes
- [ ] No commit failed the drift check (or, if any did, they were reverted or fixed)
- [ ] The five failure mode tests still pass on the current build
- [ ] The verifier still runs offline and produces `CHAIN INTACT: N entries verified` on a clean chain
- [ ] A chain verified by the previous version still verifies on the new version (backwards compatibility)
- [ ] The public README has been re-scanned for client identifiers, "deployed for" claims, and untagged numbers
- [ ] The private pitch deck has been re-scanned for untagged numbers and unverified claims
- [ ] The PHI/PII audit has been run on all chain entries, test fixtures, and demo data
- [ ] The secret scan has been run on the public repo

## Related Skills

This skill is the master gate. It invokes the other 11 as needed:

- **Skill 1 (No-Primitives Law)** — Q1
- **Skill 2 (Local-First)** — Q2, Q5
- **Skill 3 (WORM Chain)** — Q3, Q5
- **Skill 4 (Cross-Platform)** — Q5 (the verifier runs on every surface)
- **Skill 5 (Dual-Licensing)** — Q4 (public/private repo discipline)
- **Skill 6 (Agent Memory)** — Q1, Q4 (memory writes are observations, not estate modifications)
- **Skill 7 (Fail-Closed Monitoring)** — Q1 (absence receipts)
- **Skill 8 (Vertical Vocabulary)** — Q4 (canonical strings)
- **Skill 9 (Read-Only Edge)** — Q4 (no OT writes)
- **Skill 10 (Claim Classification)** — Q4 (claim tagging)
- **Skill 11 (POPIA/GxP)** — Q4 (PHI/PII and GxP boundary)

## The One-Liner

> *Before any change ships, ask: "Does it change what is physically true, or only how it is shown?" If it changes what is physically true, the change is forbidden. The receipt and the verifier are always handed to the user. We do not ask for trust. We hand over the math.*
