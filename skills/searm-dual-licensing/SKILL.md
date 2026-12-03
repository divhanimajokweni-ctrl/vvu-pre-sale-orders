---
name: searm-dual-licensing
description: Enforces the SEARM open-source + commercial dual-licensing discipline. The SEARM core (verifier, chain, EIS library, IVE dashboard) is open-source and auditable; the enterprise wrappers (specific integrations, brand skins, commercial support) are licensed separately. Use this skill whenever the agent is committing code, choosing a license, attributing a third-party asset, writing a README, separating open-source from commercial code, or reviewing what may or may not appear in the public repo. Also trigger when the user mentions "GPL", "Apache", "MIT", "AGPL", "CC-BY", "open-source", "commercial license", "enterprise", "attribution", "third-party asset", "GLB model", "Şevki ÜNAL", "D-Max", or any question about what may go in the public repo vs the private repo. This skill rejects any commit that leaks a secret, customer identifier, or commercial-only code into the public repo.
---

# SEARM Skill 5 · Open-Source & Commercial Dual-Licensing

## The Two Repos

SEARM is published across two repositories, with a strict, mechanical separation between them:

1. **Public repo** (`github.com/searm/searm`) — open-source, Apache-2.0 (or AGPL-3.0 for the network-copyleft variant). Contains: the verifier, the chain spec, the EIS library, the IVE dashboard, the demo claims, the test vectors, the canonical chain format. Anyone may audit this code. Anyone may run it. Anyone may fork it. The receipts this code produces are independently verifiable by anyone with a Python interpreter or Node.js.

2. **Private repo** (`github.com/searm/searm-enterprise`) — commercial license, not public. Contains: enterprise integrations (specific client PLC schemas, proprietary BLE UUIDs, customer-specific brand skins, SSO connectors, paid support tooling). Customers license this code under a commercial agreement. The receipts this code produces are *also* independently verifiable by anyone with a Python interpreter — because the receipts are produced by the open-source verifier, not the commercial wrapper.

The discipline is: the open-source core must be sufficient to produce and verify receipts. The commercial wrappers add convenience, integrations, and brand, never the cryptographic substance.

## Why This Exists

Customers — hospitals, banks, water utilities, mines — need to audit the code that produces their evidence. A closed-source evidence system is an oxymoron: the customer is asked to trust receipts produced by code they cannot read. The open-source core solves this: the customer can audit the verifier, the chain spec, the canonicalisation, the signature scheme, and confirm that the receipts they receive are produced by spec-correct code.

At the same time, SEARM is a commercial product. Specific client integrations (parsing a particular mine's telemetry schema, branding a dashboard for a particular municipality, supporting a particular bank's transaction format) are commercial work — they take engineering time, they are specific to a paying customer, and they may include customer-confidential information that should not be in a public repo.

The dual-license discipline keeps both honest: the open-source core is genuinely open and auditable, and the commercial wrappers are genuinely commercial and confidential.

## When To Apply

Apply this skill whenever you are:

- Committing code to either repo
- Choosing a license for a new file or module
- Attributing a third-party asset (a GLB model, a font, a library, an icon)
- Writing or updating a README, LICENSE, NOTICE, or CONTRIBUTING file
- Reviewing a PR for what may or may not appear in the public repo
- Separating open-source core from commercial wrapper — moving a module between the two repos
- Adding a new client integration — deciding whether it goes in the public or private repo
- Publishing a release artefact (binary, source tarball, Docker image)

## How To Apply

### The Three Hard Rules

1. **The public repo never contains secrets.** No API keys, no customer identifiers, no client-specific credentials, no internal hostnames, no internal IP ranges. A `grep -rE '(api[_-]?key|secret|password|token|client[_-]?id)'` on the public repo should return only documentation that explains *how* to set those values, never the values themselves.

2. **The open-source core is functionally complete.** A user with only the public repo can: install SEARM, ingest evidence from a generic source, append entries to a chain, verify a chain, anchor to a TSA, and emit `SENSOR_ABSENT` receipts. They cannot necessarily integrate with a specific client's PLC schema (that's commercial), but they can run the substrate end-to-end.

3. **Third-party assets are properly attributed.** Every asset that ships with SEARM — a GLB model, a font, an icon set, a library — has its license documented in `NOTICE.md` and its attribution visible in the UI where the asset is used. The D-Max GLB model is CC-BY-4.0, attributed to Şevki ÜNAL. The font is SIL OFL. The verifier's only canonicalisation dependency is `canonicalize` (MIT).

### Repo Layout

**Public repo (`searm/searm`):**
```
searm/
├── LICENSE                              # Apache-2.0
├── NOTICE.md                           # Third-party attributions
├── README.md                           # Public, stripped of customer names
├── CONTRIBUTING.md
├── prisma/schema.prisma                # The 6-model schema
├── src/
│   ├── lib/eis/                        # The 8 EIS modules
│   ├── components/ive/                 # The IVE panels + Borromean mark
│   ├── app/                            # Next.js routes (the dashboard)
│   └── verify-chain.js                 # The standalone verifier
├── tests/                              # The 5 failure-mode test vectors
└── docs/                               # Spec, RFC references, theorem docs
```

**Private repo (`searm/searm-enterprise`):**
```
searm-enterprise/
├── LICENSE                             # Commercial — SEARM Enterprise License v1.0
├── integrations/
│   ├── aspen_plc_tap/                  # Aspen-specific PLC schema reader
│   ├── fresenius_vitals/               # Fresenius device-specific vitals parser
│   ├── nmb_ward_twin/                  # Nelson Mandela Bay ward twin
│   ├── stitch_transactions/            # Stitch transaction sequence reader
│   └── capitec_payments/               # Capitec payment gateway reader
├── skins/                              # Customer-branded dashboard skins
├── sso/                                # Enterprise SSO connectors
└── support/                            # Paid support tooling
```

### License Choice

For the public repo, **Apache-2.0** is the recommended license because:

- It is permissive (anyone can use, modify, distribute)
- It includes an explicit patent grant (important for a cryptographic product)
- It is compatible with most commercial licenses
- It requires attribution (preserves SEARM's name)

The alternative is **AGPL-3.0**, which forces anyone who runs a modified SEARM as a network service to publish their modifications. This is the "network copyleft" — it prevents a competitor from taking SEARM, modifying it, and running it as a SaaS without contributing back. AGPL is more protective of the open-source community but can be a commercial friction (some enterprises have a "no AGPL" policy).

The recommendation: **Apache-2.0 for the core, AGPL-3.0 optional for the network-facing layer if SaaS competition is a concern.**

### Asset Attribution Pattern

Every third-party asset ships with:

- The asset file itself (e.g., `public/models/isuzu-dmax.glb`)
- A `LICENSE` file in the asset's directory (e.g., `public/models/LICENSE`)
- An entry in the root `NOTICE.md`
- A visible attribution in the UI where the asset is rendered

Example `NOTICE.md` entry:

```md
## Isuzu D-Max GLB Model

- **File:** `public/models/isuzu-dmax.glb`
- **Author:** Şevki ÜNAL
- **License:** CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)
- **Source:** https://sketchfab.com/3d-models/isuzu-d-max-...
- **Attribution:** "Isuzu D-Max" by Şevki ÜNAL, licensed under CC BY 4.0
```

And in the UI, when the model is rendered (e.g., on the Industrial Twin hood):

```jsx
<Footer>
  3D Model: "Isuzu D-Max" by Şevki ÜNAL (CC BY 4.0)
</Footer>
```

### The Secret Scan

Before any commit to the public repo, run:

```bash
# Scan for common secret patterns
grep -rE '(api[_-]?key|secret|password|token|bearer|client[_-]?id|customer[_-]?id)\s*[=:]\s*["\x27][A-Za-z0-9+/=]{8,}' src/ docs/ prisma/ public/ README.md NOTICE.md
# Should return zero matches in the public repo (only documentation that
# explains how to set these env vars is allowed)

# Also scan for likely-customer identifiers
grep -rE '(aspen|fresenius|stitch|capitec|hostafrica|micron|ge[_ ]vernova|isuzu|vw|stillwater|nmb|nelson mandela)' src/ docs/ README.md
# Should return zero matches in the public repo
```

A pre-commit hook (`scripts/secret-scan.sh`) runs these checks and refuses the commit if any match is found.

### What Goes Where — Decision Table

| Item | Public repo | Private repo |
|---|---|---|
| Verifier (`verify-chain.js`) | ✓ | — |
| EIS library (`src/lib/eis/`) | ✓ | — |
| IVE dashboard components | ✓ | — |
| Generic BLE integration (`navigator.bluetooth`) | ✓ | — |
| Cubot-specific BLE UUIDs | — | ✓ (until verified per Skill 10) |
| Huawei Health CSV parser (generic) | ✓ | — |
| Huawei Health CSV parser (P40-specific headers) | — | ✓ (until verified) |
| Aspen PLC schema reader | — | ✓ |
| Nelson Mandela Bay ward IDs | — | ✓ |
| Stitch / Capitec transaction formats | — | ✓ |
| Customer brand skins | — | ✓ |
| SSO connectors (SAML, OIDC enterprise) | — | ✓ |
| Borromean brand mark | ✓ (open-source brand) | — |
| D-Max GLB model + attribution | ✓ (CC-BY-4.0) | — |
| Fonts (Inter, Geist, JetBrains Mono) | ✓ (OFL) | — |
| Customer-specific pilot results | — | ✓ |

## Worked Examples

### Example 1 — Adding a new client integration

**Question:** "Add a reader for the Acme Corp water utility PLC schema."

**Decision:**
- The schema is Acme-confidential — private repo
- Create `searm-enterprise/integrations/acme_plc_tap/`
- The integration produces SEARM chain entries via the open-source EIS — it does not modify the chain format
- The receipts this integration produces are still verifiable by the open-source `verify-chain.js` — no Acme-specific knowledge required to verify

**Forbidden:** Putting the Acme schema in the public repo, even temporarily "for testing".

### Example 2 — Committing a config file

**Bad:**
```js
// src/config/customers.js
export const CUSTOMERS = [
  { id: 'aspen_001', plcHost: '10.42.0.5', plcPort: 502 },
  { id: 'fresenius_002', deviceType: 'FMC_5008' },
];
```

**Why bad:** This file is in `src/`, which is the public repo's source tree. It leaks customer identifiers and infrastructure details.

**Good:**
```js
// In the private repo:
// searm-enterprise/integrations/aspen_plc_tap/config.js
export const ASPEN_CONFIG = {
  plcHost: process.env.ASPEN_PLC_HOST,
  plcPort: parseInt(process.env.ASPEN_PLC_PORT ?? '502'),
};

// In the public repo, the chain append code reads from a generic interface:
interface EvidenceSource {
  read(): Promise<SensorReading | null>;
}
// The Aspen implementation is in the private repo; the public repo has a
// demo source that produces sample readings.
```

### Example 3 — Attributing a new GLB model

**Question:** "We're using a new 3D model of a pump station. How do we attribute it?"

**Steps:**
1. Identify the license — if it's CC-BY, you must attribute the author. If it's a commercial license, you cannot redistribute the model itself; you can only use it inside the private repo or in a customer's branded build.
2. Place the model in `public/models/pump-station.glb` (if CC-BY) or `searm-enterprise/assets/pump-station.glb` (if commercial).
3. Add a `LICENSE` file in the model's directory.
4. Add an entry to `NOTICE.md`.
5. Render the attribution visibly in the UI where the model is shown.

## Test Checklist

Before any commit to the public repo:

- [ ] `scripts/secret-scan.sh` returns zero matches
- [ ] No customer identifiers (aspen, fresenius, stitch, capitec, hostafrica, micron, isuzu, vw, stillwater, nmb) appear in source, docs, README, or commit messages
- [ ] All third-party assets have a LICENSE file in their directory and an entry in NOTICE.md
- [ ] All CC-BY assets have visible attribution in the UI where they are rendered
- [ ] The public repo's README is the stripped/universal version (per Skill 10) — no company names
- [ ] The verifier runs from the public repo alone — no dependency on the private repo
- [ ] A fork of the public repo can produce and verify chains without reference to the private repo

## Related Skills

- **Skill 2 (Local-First)** — the open-source core must be functionally complete (local-first verification works without the commercial wrappers).
- **Skill 10 (Claim Classification)** — defines the `[VERIFY]` and `[DEMO]` tags that govern what numbers may appear in the public README.
- **Skill 11 (POPIA/GxP)** — defines the privacy constraints that further restrict what may appear in either repo.

## The One-Liner

> *The open-source core is sufficient to produce and verify receipts. The commercial wrappers add convenience, integrations, and brand, never the cryptographic substance.*
