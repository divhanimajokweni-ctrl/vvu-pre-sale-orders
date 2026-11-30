---
name: searm-claim-classification
description: Enforces the SEARM evidence assessment and claim classification discipline. Every number or claim produced by the system must be tagged [MEASURED], [PUBLIC: source], [DEMO], or [VERIFY]. The phrase "deployed for" is forbidden unless signed; use "pilot in discussion" instead. Use this skill whenever the agent is writing a README, a pitch deck, a UI label, a chain entry, a receipt, or any user-facing text that asserts a fact about SEARM or its deployments. Also trigger when the user mentions "deployed for", "pilot", "in production", "live at", "measured", "verified", "demo", "claim", "evidence", or asks how to phrase a statement about SEARM's status. This skill rejects any untagged number, any "deployed for" claim without a signed agreement, and any synthetic value presented as real.
---

# SEARM Skill 10 · Evidence Assessment & Claim Classification

## The Four Tags

Every number, every claim, every assertion that SEARM produces — in code, in UI, in pitch decks, in README files, in chain entries, in customer communications — must carry one of four tags:

| Tag | Meaning | When to use |
|---|---|---|
| `[MEASURED]` | The value was read from a real, live sensor in a production deployment | For any value that originates from a verified, live measurement |
| `[PUBLIC: source]` | The value is a public fact, attributable to a named source | For statistics like "60.28% water loss" with a citation to the public report |
| `[DEMO]` | The value is synthetic, produced for demonstration purposes | For any value that did not come from a real measurement but appears in a demo, pitch, or test |
| `[VERIFY]` | The value is asserted but not yet independently verified | For claims that need confirmation before being promoted to `[MEASURED]` or `[PUBLIC]` |

A claim with no tag is forbidden. An untagged number is treated as a fabrication (per Skill 1 — No-Primitives Law).

## Why This Exists

Software products routinely make claims they cannot back up. Dashboards show "deployed at 12 hospitals" when the actual count is "2 pilots in discussion". Pitch decks show "60% efficiency gain" with no measurement methodology. README files list "production-ready" when the code has never run in production. These are not lies, exactly — they are optimism, marketing, and the natural drift of a team that wants to look bigger than it is.

For most software, this is a marketing problem. For SEARM, it is an existential problem. SEARM's entire value proposition is "we hand you the receipt and the script to verify it yourself". If SEARM's own claims about itself are not receipt-grade — if the README says "deployed at Nelson Mandela Bay" but no signed pilot agreement exists — then SEARM is asking its customers to trust claims it has not verified for itself. That is the exact failure mode SEARM exists to prevent.

The four-tag discipline forces every claim to declare its epistemic status. A `[DEMO]` claim is allowed in a pitch deck (clearly tagged); a `[DEMO]` claim presented as `[MEASURED]` is a forgery. A `[VERIFY]` claim is allowed in internal docs (clearly tagged); a `[VERIFY]` claim presented as `[PUBLIC]` is a misrepresentation.

## When To Apply

Apply this skill whenever you are:

- Writing or updating a README (public or private)
- Writing or updating a pitch deck, slide, or one-pager
- Writing UI copy that displays a number, statistic, or claim
- Writing a chain entry (the `meta` field carries the tag)
- Writing customer communications (emails, proposals, statements of work)
- Reviewing a PR that adds a new claim to any documentation
- Answering the question "what can we say about SEARM's status?"

## The Tags In Detail

### `[MEASURED]`

The value was read from a real, live sensor in a production deployment. The sensor is identified; the timestamp is recorded; the chain entry exists; the receipt is verifiable. This is the highest grade of evidence SEARM produces.

**Example:** "Bird Street / Cuyler Street site flow_in = 41.3 L/s `[MEASURED: plc_tap_N02, 2026-11-05T14:32:03Z, chain seq 4217]`"

**Forbidden:** Tagging a value `[MEASURED]` when it came from a demo, a simulation, or a test fixture. Tagging a value `[MEASURED]` when the chain entry does not exist or cannot be verified.

### `[PUBLIC: source]`

The value is a public fact, attributable to a named, citable source. The source is part of the tag.

**Example:** "NMB water loss 60.28% `[PUBLIC: NMB Annual Report 2025/26, page 47]`"
**Example:** "Maintenance spend 2.5% of asset value `[PUBLIC: NMB Treasury report 2025]`"

**Forbidden:** Tagging a value `[PUBLIC]` without a source. Tagging a value `[PUBLIC]` when the source is private, internal, or unverifiable.

### `[DEMO]`

The value is synthetic, produced for demonstration purposes. It did not come from a real measurement. It exists to illustrate what a real deployment would look like.

**Example:** "Universal Avatar vitals HR 72 BPM `[DEMO]`"
**Example:** "WORM Receipt Score: 1240 pts `[DEMO]`"
**Example:** "Hydration 0.87 `[DEMO]`"

DEMO values are allowed in:
- Pitch decks (clearly tagged)
- Demo deployments (the chain entry's `meta.demo = true`)
- Training materials
- Test fixtures
- The dashboard's "Seed demo" button output

DEMO values are forbidden in:
- Production chains
- Customer-facing receipts
- Any context where a real measurement is implied

### `[VERIFY]`

The value is asserted but not yet independently verified. It needs confirmation before being promoted to `[MEASURED]` or `[PUBLIC]`.

**Example:** "Huawei Health CSV header `com.huawei.health.data.weight` `[VERIFY]` — confirm against real P40 export"
**Example:** "Cubot BLE service UUID `0x180F` `[VERIFY]` — confirm via nRF Connect"
**Example:** "HostAfrica edge node ping latency 12ms `[VERIFY]` — confirm via live measurement"

`[VERIFY]` is a transient state. Items tagged `[VERIFY]` should be promoted to `[MEASURED]` or `[PUBLIC]` (with verification evidence) or removed (if verification fails) before they appear in any customer-facing artifact.

## The "Deployed For" Rule

The phrase "deployed for" is a `[MEASURED]`-grade claim. It asserts that SEARM is running in production at a named client. This is forbidden unless:

1. There is a signed pilot agreement or deployment agreement with the named client
2. The deployment is actually running (chain entries exist, verified by the client)
3. The client has consented to being named in public communications

If any of these is missing, use one of these phrases instead:

| Forbidden phrase | Acceptable alternative |
|---|---|
| "deployed for Nelson Mandela Bay" | "pilot in discussion with Nelson Mandela Bay" |
| "deployed for Stitch" | "pilot in discussion with Stitch" |
| "deployed for Capitec" | "pilot in discussion with Capitec" |
| "deployed for HostAfrica" | "pilot in discussion with HostAfrica" |
| "in production at Aspen" | "pilot in discussion with Aspen" |
| "live at Fresenius" | "pilot in discussion with Fresenius" |

The private pitch deck (which is not public) may name clients with the qualifier "pilot in discussion". The public README (which is public) must use the stripped, universal version per Skill 5 — no client names at all, even with qualifiers.

### The Exception: Actually Signed Pilots

When a pilot agreement is signed and the deployment is actually running, the phrase becomes acceptable — but only in the private pitch deck, with the qualifier "pilot active at" or "deployed at":

- "pilot active at Nelson Mandela Bay, Bird Street site, since 2026-11-05"
- "deployed at HostAfrica edge node, since 2026-11-04"

The public README still does not name the client.

## The Three-Layer Tagging Rule

When a value appears in multiple places (e.g., a demo value in a pitch deck, in the UI, and in the chain), all three places must carry the tag:

1. **In the value itself** — a `meta.demo = true` flag in the JSON, a `(DEMO)` suffix on the rendered value
2. **In the ledger** — a `meta.demo = true` field in the chain entry
3. **In the UI chrome** — a visible `DEMO` or `SIM` badge in the corner of the panel showing the value

A demo value that is tagged in only one place is treated as a fabrication.

## Worked Examples

### Example 1 — Pitch deck claim

**Bad:**
```md
**Universal Avatar** — vitals bound HR 72 BPM, BP 129/74, Hydration 0.87.
```

**Why bad:** These values are demo values (no real wearable is connected), but they are presented without a `[DEMO]` tag. A reader might assume they are real measurements.

**Good:**
```md
**Universal Avatar** [DEMO] — vitals bound HR 72 BPM [DEMO], BP 129/74 [DEMO], Hydration 0.87 [DEMO]. Live vitals bind only when a real wearable is connected.
```

### Example 2 — README claim

**Bad (public README):**
```md
SEARM is deployed for Nelson Mandela Bay, Stitch, Capitec, and HostAfrica.
```

**Why bad:** "Deployed for" is a `[MEASURED]` claim. The public README is the universal version (per Skill 5) — no client names at all. And there may not be signed pilot agreements yet.

**Good (public README):**
```md
SEARM is operational across multiple verticals — Health, Finance, Industrial, Infrastructure, and Community/Gov. The exact same cryptographic substrate secures each vertical. Pilots are in discussion with various partners; specific deployments are not named in this public repository.
```

**Good (private pitch deck, if pilot agreements are signed):**
```md
**Pilot active at Nelson Mandela Bay** — Bird Street / Cuyler Street site, since 2026-11-05. Live PLC tap reading flow_in=41.3 L/s `[MEASURED: plc_tap_N02, 2026-11-05T14:32:03Z]`.

**Pilot in discussion with** Stitch, Capitec, HostAfrica, Aspen, Fresenius.
```

### Example 3 — Chain entry

**Bad (untagged):**
```json
{
  "type": "VITALS",
  "metrics": { "heart_rate": 72 },
  "source": "wearable_device",
  "timestamp": "2026-11-05T14:32:03Z"
}
```

**Why bad:** No mode tag. A verifier cannot tell whether this is a live measurement, a simulation, or a demo. The UI cannot display the appropriate badge.

**Good (tagged):**
```json
{
  "type": "VITALS",
  "metrics": { "heart_rate": 72 },
  "source": "wearable_device",
  "timestamp": "2026-11-05T14:32:03Z",
  "meta": {
    "signature": "...",
    "device_id": "a3f8c21e9b7d4e6f",
    "signed_at": "2026-11-05T14:32:03.130Z",
    "mode": "DEMO",
    "demo_source": "avatar_compiler_demo_set"
  }
}
```

### Example 4 — Unverified device integration

**Internal note:**
```md
# Cubot BLE integration

Service UUID: `0x180F` `[VERIFY]` — confirm via nRF Connect on a real Cubot V2 device
Characteristic UUID (HR): `0x2A37` `[VERIFY]` — confirm via nRF Connect

**Status:** Not yet verified. Do not promote to `[MEASURED]` until verification is complete.
```

This is acceptable in internal docs. It is forbidden in customer-facing artifacts until `[VERIFY]` is replaced with `[MEASURED]` (with verification evidence).

## The Drift Audit

Periodically (e.g., before each release), audit every claim in:

- The public README
- The private pitch deck
- The UI copy
- The chain entry meta fields
- Customer communications

For each claim, verify:

- [ ] It carries one of the four tags
- [ ] The tag is correct (a `[DEMO]` value is not presented as `[MEASURED]`)
- [ ] If tagged `[MEASURED]`, the chain entry exists and is verifiable
- [ ] If tagged `[PUBLIC: source]`, the source is real and citable
- [ ] If tagged `[VERIFY]`, the claim does not appear in customer-facing artifacts
- [ ] If using "deployed for" or "in production at", a signed agreement exists and the deployment is actually running

## Test Checklist

- [ ] Every number in the public README carries `[PUBLIC: source]` or is removed
- [ ] Every number in the private pitch deck carries `[MEASURED]`, `[PUBLIC: source]`, `[DEMO]`, or `[VERIFY]`
- [ ] No "deployed for" or "in production at" claim appears without a signed agreement
- [ ] Every chain entry's `meta.mode` field is `LIVE`, `SIM`, or `DEMO`
- [ ] The UI displays the mode badge visibly for every value
- [ ] Unverified items (tagged `[VERIFY]`) do not appear in customer-facing artifacts
- [ ] A periodic drift audit is performed before each release

## Related Skills

- **Skill 1 (No-Primitives Law)** — the four tags are part of the discipline of not fabricating values.
- **Skill 5 (Dual-Licensing)** — the public README is the stripped/universal version; client names live in the private pitch deck.
- **Skill 8 (Vertical Vocabulary)** — the mode tags (`LIVE`, `SIM`, `DEMO`) are part of the canonical vocabulary.
- **Skill 11 (POPIA/GxP)** — claims about regulated environments have additional constraints.

## The One-Liner

> *Every number carries its epistemic status. "Deployed for" is a measured claim — and unmeasured, it is forbidden.*
