---
name: searm-local-first-architecture
description: Enforces the SEARM Not-SaaS, local-first architecture constraint. The system's core engine, WORM ledger, and verifier must operate entirely offline and locally on mobile and desktop — no phone-home, no API keys, no internet required to verify a chain. Use this skill whenever the agent is designing system architecture, choosing dependencies, picking storage backends, implementing the verifier, building install/distribution flows, or considering any cloud dependency. Also trigger when the user mentions "local-first", "Not-SaaS", "offline verification", "no phone-home", "no API keys", "verifier", "chain.json", "node verify-chain.js", or expresses any intent to add a cloud service, subscription, login, telemetry, or update-check call. This skill rejects any architecture that depends on a remote service for core verification.
---

# SEARM Skill 2 · Not-SaaS Local-First Architecture

## The Constraint

SEARM is structural evidence assessment software that runs locally. It is not a SaaS product. The defining property of the system is that an auditor — a regulator, a court, a financial institution, a hospital IT department — can take the `chain.json` file and the `verify-chain.js` script onto a machine with **no internet connection**, run the verifier, and get `CHAIN INTACT: n entries verified` as output. No phone-home. No API key. No login. No "authenticating with the SEARM cloud". No trust required beyond the math.

This is not a stylistic preference. It is the entire commercial and epistemic position of the product. If SEARM requires a remote service to verify its own receipts, the receipts are not evidence — they are promises, and SEARM becomes just another vendor asking to be trusted.

## Why This Exists

A SaaS evidence system has a fundamental contradiction: it asks you to trust receipts that it produced and that only it can verify. The moment verification requires a network call to the vendor, the vendor becomes a party to the evidence. Courts, regulators, and auditors reject this — they require independent verifiability. POPIA, GxP, financial audit standards, and chain-of-custody rules all converge on the same requirement: the evidence must be self-proving, on a machine the auditor controls, with no vendor in the loop.

Local-first is also what makes SEARM safe for the operational technology (OT) edge. A water utility's PLC network, a hospital's medical device network, a mine's underground telemetry — these environments often have no internet, deliberate air-gaps, and strict change control. SEARM must run there, not just in a cloud.

## When To Apply

Apply this skill whenever you are:

- Designing or modifying the core engine architecture
- Choosing a dependency (any `import` or `require` that pulls in network code)
- Picking a storage backend (SQLite, local file, IndexedDB, in-memory — all OK; Postgres-in-the-cloud, DynamoDB, Firebase — not OK for core)
- Implementing or modifying the verifier
- Designing install or distribution flows (Tauri bundles, Electron installers, Termux APKs, standalone binaries)
- Considering adding any cloud service, login wall, subscription check, telemetry ping, or update-check call
- Writing build scripts that bundle assets — make sure no runtime fetch is hidden in the bundle
- Reviewing a pull request that touches `verify-chain.js`, `chain.json` handling, or any cryptographic primitive

## How To Apply

### The Five Hard Rules

1. **The verifier is a single file with zero network dependencies.** `verify-chain.js` (and its mobile/desktop equivalents) imports only from `node:crypto`, `node:fs`, and a single canonicalisation library (`canonicalize`, RFC 8785 JCS reference impl). No `fetch`. No `https`. No `axios`. No SDKs. If a new dependency is added, the agent rejects the PR unless the dependency is purely algorithmic and local.

2. **The ledger is a local file.** The chain lives at a path the user controls — `./chain.json`, `~/searm/chain.json`, an IndexedDB store in the browser, or a SQLite blob on mobile. The path is configurable, the file is portable, and the user can copy it off the device and onto an auditor's machine by hand.

3. **Timestamps come from RFC 3161, but verification does not require them.** External anchoring via FreeTSA.org or another RFC 3161 TSA is *advisory* — it proves the chain existed at a given time. But if the TSA is unreachable, the chain still verifies cryptographically. The verifier flags `⚠ NO TSA ANCHOR` as a warning, not an error. A chain with no TSA anchor is still a chain; it just has weaker temporal proof.

4. **No telemetry, no update checks, no login walls.** The application does not ping a SEARM server on startup. It does not check for updates automatically. It does not require a login to read or verify a chain. It does not phone home usage statistics. Crash reports, if any, are opt-in and explicitly user-triggered.

5. **Updates are user-initiated, not silent.** The user downloads a new version of `verify-chain.js` or the SEARM binary. The old version continues to work on old chains forever — backwards compatibility is a hard requirement. A chain verified by v1.0 of the verifier must verify identically on v3.0.

### What's Allowed

Local-first does not mean *no network ever*. The following are acceptable:

- **Optional** cloud sync of the `chain.json` for backup, *if* the user opts in and the local copy is always authoritative
- **Optional** remote attestation of the chain head (RFC 3161 TSA POST) — the chain still verifies without it
- A **mobile app** that uses HealthKit, BLE, TrueDepth, or other local hardware APIs — these are local reads, not cloud calls
- A **desktop app** that reads from local files, local serial ports, local PLC taps — again, local
- A **web preview** that runs entirely in the browser (e.g., a Next.js app that talks only to its own bundled backend or to IndexedDB)
- Bundled assets (GLB models, fonts, icons) — these ship with the binary, not fetched at runtime

### What's Forbidden

- A login wall in front of the verifier
- An API key requirement to run `verify-chain.js`
- A "verify with our cloud" button that is the only way to verify
- A telemetry call that fires on every chain append
- A dependency on a hosted database for the chain itself (the chain is a file, not a row in a hosted table)
- An auto-update that silently swaps the verifier binary
- A subscription check that disables the verifier if the user stops paying

### The Distribution Test

When the agent ships a build, it must pass this test:

> *Take the install artefact (the `.apk`, the `.dmg`, the `.exe`, the standalone binary, the static HTML+JS bundle). Put it on a machine with no network. Install it. Open a `chain.json` file. Run the verifier. Does it produce `CHAIN INTACT: n entries verified`?*

If the answer is no, the build is not shippable.

### The Stack Choices That Pass

| Layer | Acceptable | Forbidden |
|---|---|---|
| Runtime | Node.js, Bun, Deno, browser, Tauri webview, Electron, Termux | Hosted cloud function |
| Storage | SQLite (local), file system, IndexedDB, in-memory | Hosted Postgres, DynamoDB, Firebase, Supabase (for the chain) |
| Canonicalisation | `canonicalize` (RFC 8785 JCS, zero-dep) | Custom canonical JSON, vendor SDK |
| Hashing | `node:crypto` SHA-256, WebCrypto `SHA-256` | Vendor hashing API |
| Signatures | `node:crypto` Ed25519, WebCrypto Ed25519 (or libsodium-wrappers) | Vendor signing service |
| Timestamping | RFC 3161 via FreeTSA.org (optional) | Vendor timestamp service (required) |
| UI framework | React, Svelte, Vue, Flutter, plain HTML — runs locally | Anything that requires a hosted backend to render |
| Backend | A local Next.js server bound to `localhost:3000`, an Express server, a Tauri command, an in-process WASM module | A managed cloud backend that the verifier must call |

## Worked Examples

### Example 1 — Adding a "check for updates" feature

**Bad:**
```js
// On startup, fetch the latest version from api.searm.io
const r = await fetch('https://api.searm.io/v1/version');
const latest = (await r.json()).version;
if (latest > CURRENT_VERSION) promptUserToUpdate();
```

**Why bad:** This phones home on every launch, leaks usage data (the very existence of a launch), and creates a dependency on `api.searm.io` for the app to feel "alive". Even if the verifier still works offline, the app's behaviour changes when offline.

**Good:**
```js
// Update check is a manual menu item: "Check for updates…"
// When clicked, opens https://searm.io/downloads in the user's browser.
// The app itself never makes the network call.
menu.item('Check for updates…', () => shell.open('https://searm.io/downloads'));
```

### Example 2 — Choosing a storage backend for the chain

**Bad:** Hosted Postgres on Supabase, chain table queried via REST API.

**Why bad:** The chain is no longer a file the auditor can pick up. Verification now requires network access to Supabase. The auditor cannot run `verify-chain.js` against a row in a hosted database without the vendor's permission.

**Good:** Local SQLite file at `~/searm/chain.db` with a `chain_entries` table. The user can `sqlite3 chain.db ".dump" > chain.json` and hand the JSON to an auditor. Alternatively, the chain is natively a JSON file written append-only.

### Example 3 — Adding a cloud sync feature

**Acceptable pattern:**
```js
// User opts in via settings: "Sync chain to my cloud backup (optional)"
if (userSettings.cloudSyncEnabled) {
  // The chain file is uploaded, but the local file is always authoritative.
  // If the upload fails, the chain still appends and verifies locally.
  await uploadChainFile(chainPath, userSettings.cloudSyncURL);
}
// Whether or not cloudSyncEnabled is true, the rest of the app works identically.
```

**Forbidden pattern:**
```js
// Chain appends block until the cloud sync confirms.
await cloudSync.append(entry);  // blocks locally until cloud replies
await localChain.append(entry);
```

## Test Checklist

Before any build is shipped:

- [ ] The verifier runs offline — disconnect the network and run `verify-chain.js chain.json identity.json`; it produces output
- [ ] No DNS lookups occur during verifier execution (`tcpdump` or `strace -e network` should show zero)
- [ ] The chain file is portable — copy `chain.json` to another machine and verify it there
- [ ] No login wall — open the app on a fresh machine, no account required to read or verify a chain
- [ ] No telemetry — `grep -r 'fetch\|https\|XMLHttpRequest' src/` returns only user-initiated calls
- [ ] Updates are manual — there is no `autoUpdater` running on a timer
- [ ] Backwards compatibility — a chain verified by v1.0 of the verifier still verifies on the current version

## Related Skills

- **Skill 3 (WORM Chain)** — defines the chain format the verifier operates on.
- **Skill 4 (Cross-Platform)** — defines the mobile + desktop distribution channels that preserve local-first.
- **Skill 5 (Dual-Licensing)** — defines how the open-source core stays separate from commercial wrappers without compromising local-first.
- **Skill 9 (Read-Only Edge)** — defines the OT/IT safety boundary that requires local-first operation at the edge.

## The One-Liner

> *An auditor takes the `chain.json` file, runs `node verify-chain.js`, and gets `✅ CHAIN INTACT: 4,217 entries verified`. No phone call to SEARM. No API key. No trust. Just math.*
