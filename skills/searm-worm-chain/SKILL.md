---
name: searm-worm-chain
description: Implements the SEARM WORM (Write Once, Read Many) cryptographic receipt chain — the canonical hash chain that proves physical state changes. Implements RFC 8785 JCS canonicalisation, SHA-256 source_hash and chain_hash, Ed25519 signatures, and RFC 3161 timestamp anchoring. Use this skill whenever the agent is implementing or modifying the chain itself, the verifier, the signer, the timestamp anchor, or any failure mode (SOURCE_HASH_MISMATCH, SEQ_GAP, CHAIN_LINK_BROKEN, SIG_INVALID, GENESIS_MISMATCH, HEARTBEAT, SENSOR_ABSENT). Also trigger when the user mentions "WORM", "chain.json", "verify-chain", "Ed25519", "RFC 8785", "RFC 3161", "FreeTSA", "source_hash", "chain_hash", "genesis", or any failure-mode string. The chain is the spine of the entire SEARM product — every other skill depends on it being spec-correct.
---

# SEARM Skill 3 · WORM Chain Implementation

## The Chain

Every event in SEARM — a sensor reading, a transaction observation, a heartbeat, a sensor-absence receipt, a TSA anchor — is signed and appended to an append-only hash chain. The chain is stored as a single JSON file (`chain.json`). Anyone with the file and the verifier can confirm the chain has not been tampered with, without contacting SEARM, without an API key, without trusting anything except SHA-256 and Ed25519.

The chain is the spine of SEARM. Every receipt the system emits, every claim it makes, every audit it survives, depends on the chain being spec-correct.

## The Spec (Exact)

### Canonicalisation — RFC 8785 JCS

Use the `canonicalize` package, the reference implementation listed in RFC 8785 Appendix G. It is zero-dependency and produces a deterministic byte sequence for any JSON value.

```js
import canonicalize from 'canonicalize';
const canon = canonicalize(payload);  // string
```

**Never** use `JSON.stringify` — it is not canonical (key order is insertion-dependent, number formatting is implementation-dependent). **Never** write a custom canonicaliser — RFC 8785 has subtle rules around number normalisation, key sorting, and unicode handling that are easy to get wrong.

### Hashing — SHA-256

Two hashes per entry:

- `source_hash(n) = SHA256( DOMAIN_SOURCE + canonicalize(payload_n) )`
- `chain_hash(n)  = SHA256( DOMAIN_CHAIN + chain_hash(n-1) + source_hash(n) + seq(n) as uint64 BE )`

Where:

- `DOMAIN_SOURCE = 'VVU-SOURCE-v1'` (string concatenated, hashed in)
- `DOMAIN_CHAIN  = 'VVU-CHAIN-v1'`
- `GENESIS = SHA256( DOMAIN_CHAIN + 'GENESIS' )`
- `seq(n)` is encoded as an 8-byte big-endian unsigned integer (`Buffer.alloc(8).writeBigUInt64BE(BigInt(seq))`)

The domain separation prefixes prevent cross-protocol collisions (a `source_hash` from another Ed25519 system can't be smuggled in as a SEARM `source_hash`).

### Signatures — Ed25519

Each entry is signed with Ed25519 over its `source_hash`. The signature lives in `entry.meta.signature` as base64. The public key lives in a separate `identity.json` file (SPKI DER, base64-encoded).

```js
import { generateKeyPairSync, sign, verify } from 'node:crypto';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const sig = sign(null, Buffer.from(entry.source_hash, 'hex'), privateKey);
// store: entry.meta.signature = sig.toString('base64')
```

### Timestamp Anchoring — RFC 3161 (Optional, Advisory)

Every 24 hours (or per policy), the chain head is anchored to an external RFC 3161 Time Stamping Authority. FreeTSA.org is the default.

```bash
# Build the timestamp query
openssl ts -query -data chain_head.txt -cert -sha256 -no_nonce \
  -out tsa_req.tsq

# POST it to FreeTSA
curl -sS -X POST https://freetsa.org/tsa \
  -H "Content-Type: application/timestamp-query" \
  --data-binary @tsa_req.tsq \
  -o tsa_resp.tsr
```

The TSA response is stored alongside the chain. The verifier checks the response cryptographically and records the anchor as a `TSA_ANCHOR` entry in the chain itself, containing the `anchored_chain_hash` and the timestamp.

**Important:** if the TSA is unreachable, the chain still verifies cryptographically. The verifier flags `⚠ NO TSA ANCHOR` or `⚠ STALE ANCHOR` as a warning, not an error. The chain's integrity does not depend on the TSA.

## The Chain Structure

```json
{
  "genesis": "GENESIS_HASH_HEX",
  "entries": [
    {
      "seq": 0,
      "type": "VITALS",
      "timestamp": "2026-11-05T14:32:03.127Z",
      "metrics": { "heart_rate": 72, "spo2": 98 },
      "absent": ["bp", "hydration", "hrv", "temp", "ecg"],
      "source": "wearable_device",
      "confidence": "medium",
      "batch": true,
      "source_hash": "f4a2b8c1...",
      "chain_hash": "9e3d1a7f...",
      "meta": {
        "signature": "base64_ed25519_sig",
        "device_id": "a3f8c21e9b7d4e6f",
        "signed_at": "2026-11-05T14:32:03.130Z"
      }
    },
    {
      "seq": 1,
      "type": "TSA_ANCHOR",
      "timestamp": "2026-11-06T00:00:00.000Z",
      "anchored_chain_hash": "9e3d1a7f...",
      "tsa_response_b64": "base64_der_tsr...",
      "source_hash": "...",
      "chain_hash": "...",
      "meta": { "signature": "...", "signed_at": "..." }
    }
  ]
}
```

## The Verifier (`verify-chain.js`)

The verifier is the canonical reference implementation. It is a single file, zero network dependencies (only `node:crypto`, `node:fs`, `canonicalize`). It performs, in order:

1. **Genesis check** — verify `chain.genesis === SHA256(DOMAIN_CHAIN + 'GENESIS')`. If not, fail with `GENESIS_MISMATCH`.
2. **Sequence continuity** — for each entry, `entry.seq === expectedSeq`. If not, fail with `SEQ_GAP` (entries deleted or reordered).
3. **Source hash** — recompute `SHA256(DOMAIN_SOURCE + canonicalize(payload))` (where `payload` is `entry` with `source_hash`, `chain_hash`, `seq`, `meta` stripped). If the recomputed value ≠ `entry.source_hash`, fail with `SOURCE_HASH_MISMATCH` — the payload was edited after signing.
4. **Chain link** — recompute `SHA256(DOMAIN_CHAIN + expectedPrev + entry.source_hash + seqBytes)` where `expectedPrev` is the previous entry's `chain_hash` (or `GENESIS` for seq=0). If the recomputed value ≠ `entry.chain_hash`, fail with `CHAIN_LINK_BROKEN` — a foreign entry was spliced in.
5. **Signature** — if `entry.meta.signature` exists, verify it against the public key in `identity.json` over `entry.source_hash`. If invalid, fail with `SIG_INVALID`.
6. **TSA anchor** — if `entry.type === 'TSA_ANCHOR'`, verify `entry.anchored_chain_hash === expectedPrev`. If not, fail with `ANCHOR_HASH_MISMATCH`.
7. **Liveness warnings** (non-fatal) — if the gap between two consecutive entries exceeds 5 minutes, warn `⚠ GAP: N min between seq X and Y`. If no TSA anchor exists in the chain, warn `⚠ NO TSA ANCHOR`. If the last TSA anchor is >48h old, warn `⚠ STALE ANCHOR`.

Output on success:

```
✅ CHAIN INTACT: 4217 entries verified
   Head: <chain_hash>
   Last anchor: seq 4216 @ 2026-11-06T00:00:00.000Z
```

Output on failure (stops at first failure):

```
❌ SOURCE_HASH_MISMATCH at seq 42: Payload was altered after signing
```

## The Five Failure Modes (Test Matrix)

Every implementation must pass these five tests. They are the acceptance criteria for the chain:

| Test | Action | Expected Failure |
|---|---|---|
| **Tamper** | Edit a metric in `entries[10].metrics.heart_rate` from 72 to 99 | `SOURCE_HASH_MISMATCH at seq 10` |
| **Delete** | Remove `entries[15]` entirely | `SEQ_GAP at seq 15: Expected seq 15, got 16` |
| **Splice** | Insert a foreign entry between `entries[20]` and `entries[21]` with a forged `chain_hash` | `CHAIN_LINK_BROKEN at seq 21` |
| **Spoof** | Replace `entries[5].meta.signature` with a signature from a different key | `SIG_INVALID at seq 5` |
| **Wrong chain** | Run the verifier with `identity.json` from a different deployment | `GENESIS_MISMATCH` (if genesis differs) or `SIG_INVALID` (if genesis matches but keys differ) |

Plus the two liveness receipts:

| Receipt | Trigger | What it proves |
|---|---|---|
| `SENSOR_ABSENT` | Sensor returned no data for >15s (see Skill 7) | The system was alive, the sensor was not. Absence is a receipt. |
| `HEARTBEAT` | No sensor data for >60s but the engine is still running | The engine is alive; nothing to report. Liveness, not tampering. |

## The Domain Separation Rule

The two domain prefixes (`VVU-SOURCE-v1`, `VVU-CHAIN-v1`) are versioned (`-v1`). When (if ever) the chain format changes in a non-backwards-compatible way, the version is bumped to `-v2`. The verifier checks the domain string explicitly and refuses to verify a chain from a different domain version unless the user passes `--allow-cross-version` (which prints a loud warning).

This prevents a class of attack where a malicious actor creates a chain using domain `VVU-CHAIN-v2` (with relaxed rules) and tries to pass it off as a v1 chain.

## Worked Examples

### Example 1 — Appending a sensor reading

```js
const entry = {
  seq: chain.entries.length,
  type: 'TELEMETRY',
  timestamp: new Date().toISOString(),
  metrics: { flow_in: 41.3, flow_out: 33.3 },
  absent: [],
  source: 'plc_tap_N02',
  confidence: 'high',
  batch: false,
};

const payload = { ...entry };
delete payload.source_hash;
delete payload.chain_hash;
delete payload.seq;
delete payload.meta;

entry.source_hash = sha256(DOMAIN_SOURCE + canonicalize(payload));
const prevHash = chain.entries.at(-1)?.chain_hash ?? GENESIS;
entry.chain_hash = sha256(
  DOMAIN_CHAIN + prevHash + entry.source_hash,
  seqToBytes(entry.seq)
);

const sig = sign(null, Buffer.from(entry.source_hash, 'hex'), privateKey);
entry.meta = {
  signature: sig.toString('base64'),
  device_id: deviceId,
  signed_at: new Date().toISOString(),
};

chain.entries.push(entry);
await fs.writeFile(chainPath, JSON.stringify(chain, null, 2));
```

### Example 2 — Emitting a `SENSOR_ABSENT` receipt

```js
// Sensor has been silent for >15s
const entry = {
  seq: chain.entries.length,
  type: 'ABSENCE_RECEIPT',
  timestamp: new Date().toISOString(),
  absent_metrics: ['flow_out'],
  reason: 'SENSOR_ABSENT',
  source: 'plc_tap_N02',
  last_good_seq: lastGoodEntrySeq,
  // ... hash + sign as above
};
```

### Example 3 — Anchoring the chain head to FreeTSA

```bash
#!/bin/bash
# Run daily via cron or systemd timer
CHAIN_HEAD=$(jq '.entries[-1].chain_hash' chain.json | tr -d '"')
echo "$CHAIN_HEAD" > /tmp/chain_head.txt
openssl ts -query -data /tmp/chain_head.txt -cert -sha256 -no_nonce -out /tmp/tsq
curl -sS -X POST https://freetsa.org/tsa \
  -H "Content-Type: application/timestamp-query" \
  --data-binary @/tmp/tsq \
  -o /tmp/tsr
# Then call your chain's anchor function with the chain_head and tsr file
node append-anchor.js --chain-head "$CHAIN_HEAD" --tsr /tmp/tsr
```

## Test Checklist

- [ ] All five failure modes produce the correct error string and stop the verifier
- [ ] The verifier runs offline (no `fetch`, no `https`, no DNS lookups during execution)
- [ ] The verifier accepts a chain with no TSA anchor (warns, does not fail)
- [ ] The verifier accepts a chain with a stale TSA anchor (warns, does not fail)
- [ ] The verifier produces `✅ CHAIN INTACT: N entries verified` on a clean chain
- [ ] A chain verified by v1.0 of the verifier still verifies on the current version
- [ ] The `canonicalize` package is the only canonicalisation dependency
- [ ] Ed25519 is the only signature scheme (no RSA, no ECDSA, no "Ed25519+secp256k1 hybrid")
- [ ] Domain strings are versioned (`-v1`) and checked explicitly by the verifier

## Related Skills

- **Skill 1 (No-Primitives Law)** — defines when `SENSOR_ABSENT` is emitted.
- **Skill 2 (Local-First)** — requires the verifier to have zero network dependencies.
- **Skill 7 (Fail-Closed Monitoring)** — defines the 15s/60s timeouts that trigger absence and heartbeat receipts.
- **Skill 11 (POPIA/GxP)** — defines what may appear in the chain (salted hashes, not raw PHI).

## The One-Liner

> *An auditor takes the `chain.json` file, runs `node verify-chain.js`, and gets `✅ CHAIN INTACT: 4,217 entries verified`. No phone call to SEARM. No API key. No trust. Just math.*
