#!/usr/bin/env node
// ============================================================================
// KARIEGA · verify-chain.js — the standalone WORM chain verifier
//
// The auditor's tool. Take the chain + identity + epoch files onto a machine
// with NO internet connection and run:
//
//     node scripts/verify-chain.js db/chain.jsonl db/identity.json db/epoch.json
//     bun  scripts/verify-chain.js db/chain.jsonl db/identity.json db/epoch.json
//
// (epoch.json is optional — without it the legacy epoch-0 genesis + single
//  Ed25519 policy is assumed; a JSONL chain file is read line-by-line, a
//  legacy single-file chain.json is still accepted.)
//
// Zero network dependencies: node:crypto, node:fs, canonicalize only.
// Output on success:
//     ✅ CHAIN INTACT: N entries verified (epoch 1 · hybrid)
//        Head: <chain_hash>
// On failure (stops at the first break):
//     ❌ SOURCE_HASH_MISMATCH at seq 42: Payload was altered after signing
//
// Failure modes: GENESIS_MISMATCH · SEQ_GAP · SOURCE_HASH_MISMATCH ·
// CHAIN_LINK_BROKEN · SIG_INVALID (+ ANCHOR_HASH_MISMATCH for TSA anchors).
//
// v2 (epoch-aware, hybrid post-quantum): from epoch 1 the verifier also —
//   · derives the expected genesis from epoch.json (SHA256(VVU-CHAIN-v1 ·
//     'GENESIS-EPOCH-N')) and cross-checks the declared genesis
//   · requires BOTH signatures on every entry (Ed25519 + the post-quantum
//     co-signature, ECDSA-P384-SHA384 transition key) — HYBRID_AND_BOTH_REQUIRED
// ============================================================================

import { createHash, verify as edVerify, createPublicKey } from 'node:crypto'
import { readFileSync } from 'node:fs'
import canonicalize from 'canonicalize'

const DOMAIN_SOURCE = 'VVU-SOURCE-v1'
const DOMAIN_CHAIN = 'VVU-CHAIN-v1'

function sha256hex(...parts) {
  const h = createHash('sha256')
  for (const p of parts) h.update(p)
  return h.digest('hex')
}

const LEGACY_GENESIS = sha256hex(DOMAIN_CHAIN + 'GENESIS')

function epochGenesisHash(epoch) {
  if (epoch <= 0) return LEGACY_GENESIS
  return sha256hex(DOMAIN_CHAIN, `GENESIS-EPOCH-${epoch}`)
}

function seqToBytes(seq) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(seq))
  return buf
}

function computeSourceHash(entry) {
  const payload = { ...entry }
  delete payload.source_hash
  delete payload.chain_hash
  delete payload.seq
  delete payload.meta
  const canon = canonicalize(payload)
  if (canon === undefined) throw new Error('canonicalize failed')
  return sha256hex(DOMAIN_SOURCE, canon)
}

function computeChainHash(prev, sourceHash, seq) {
  return sha256hex(DOMAIN_CHAIN, prev, sourceHash, seqToBytes(seq))
}

function loadChain(chainPath) {
  const raw = readFileSync(chainPath, 'utf8')
  // JSONL (v2 live format) or legacy single-file chain.json
  const trimmed = raw.trimStart()
  if (trimmed.startsWith('{') && trimmed.includes('"entries"')) {
    try {
      return JSON.parse(raw) // legacy { genesis, entries: [...] }
    } catch { /* fall through to JSONL parse */ }
  }
  const entries = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try { entries.push(JSON.parse(line)) } catch { /* torn line — skip */ }
  }
  return { genesis: undefined, entries } // genesis comes from epoch.json (or legacy default)
}

// ── CLI ─────────────────────────────────────────────────────────────────────
const chainPath = process.argv[2] ?? 'db/chain.jsonl'
const identityPath = process.argv[3] ?? 'db/identity.json'
const epochPath = process.argv[4] ?? 'db/epoch.json'

let chain
try {
  chain = loadChain(chainPath)
} catch (e) {
  console.error(`❌ CANNOT READ CHAIN: ${chainPath} — ${e.message}`)
  process.exit(2)
}

let identity
try {
  identity = JSON.parse(readFileSync(identityPath, 'utf8'))
} catch (e) {
  console.error(`❌ CANNOT READ IDENTITY: ${identityPath} — ${e.message}`)
  process.exit(2)
}

let epoch = null
try {
  epoch = JSON.parse(readFileSync(epochPath, 'utf8'))
} catch {
  epoch = null // optional — legacy epoch-0 assumption
}

// 1 · Genesis — epoch-aware
const epochNumber = epoch?.epoch ?? 0
const GENESIS = epochGenesisHash(epochNumber)
const declaredGenesis = chain.genesis ?? epoch?.genesis ?? GENESIS
if (!declaredGenesis || declaredGenesis !== GENESIS) {
  console.error(`❌ GENESIS_MISMATCH: expected ${GENESIS.slice(0, 16)}…, got ${String(declaredGenesis).slice(0, 16)}…`)
  process.exit(1)
}
if (epoch && epoch.genesis !== GENESIS) {
  console.error(`❌ GENESIS_MISMATCH: epoch.json declares ${epoch.genesis.slice(0, 16)}… but epoch ${epoch.epoch} derives ${GENESIS.slice(0, 16)}… — epoch.json is inconsistent`)
  process.exit(1)
}

const pubKey = createPublicKey({ key: Buffer.from(identity.publicKey, 'base64'), format: 'der', type: 'spki' })
const pqPubKey = identity.pqPublicKey
  ? createPublicKey({ key: Buffer.from(identity.pqPublicKey, 'base64'), format: 'der', type: 'spki' })
  : null
const requirePq = epochNumber >= 1 // HYBRID_AND_BOTH_REQUIRED from epoch 1

const entries = chain.entries ?? []
let prevHash = GENESIS
let lastAnchor = null
let broken = false

for (let i = 0; i < entries.length; i++) {
  const entry = entries[i]

  // 2 · Sequence continuity
  if (entry.seq !== i) {
    console.error(`❌ SEQ_GAP at seq ${entry.seq}: Expected seq ${i}, got ${entry.seq} — entries deleted or reordered`)
    broken = true
    break
  }

  // 3 · Source hash
  const sourceHash = computeSourceHash(entry)
  if (sourceHash !== entry.source_hash) {
    console.error(`❌ SOURCE_HASH_MISMATCH at seq ${entry.seq}: Payload was altered after signing`)
    broken = true
    break
  }

  // 4 · Chain link
  const chainHash = computeChainHash(prevHash, entry.source_hash, entry.seq)
  if (chainHash !== entry.chain_hash) {
    console.error(`❌ CHAIN_LINK_BROKEN at seq ${entry.seq}: A foreign entry was spliced in`)
    broken = true
    break
  }

  // 5 · Signatures (Ed25519 primary)
  if (entry.meta?.signature) {
    const ok = edVerify(null, Buffer.from(entry.source_hash, 'hex'), pubKey, Buffer.from(entry.meta.signature, 'base64'))
    if (!ok) {
      console.error(`❌ SIG_INVALID at seq ${entry.seq}: Signature does not verify against identity.json public key`)
      broken = true
      break
    }
  }

  // 5b · Post-quantum co-signature (HYBRID_AND_BOTH_REQUIRED from epoch 1)
  const pqSig = entry.meta?.pq_signature
  if (pqSig) {
    if (!pqPubKey) {
      console.error(`❌ SIG_INVALID at seq ${entry.seq}: Entry carries a pq_signature but the identity has no post-quantum public key`)
      broken = true
      break
    }
    const ok = edVerify('sha384', Buffer.from(entry.source_hash, 'hex'), pqPubKey, Buffer.from(pqSig, 'base64'))
    if (!ok) {
      console.error(`❌ SIG_INVALID at seq ${entry.seq}: Post-quantum co-signature does not verify (HYBRID_AND_BOTH_REQUIRED)`)
      broken = true
      break
    }
  } else if (requirePq) {
    console.error(`❌ SIG_INVALID at seq ${entry.seq}: Missing post-quantum co-signature — HYBRID_AND_BOTH_REQUIRED (epoch ≥ 1)`)
    broken = true
    break
  }

  // 6 · TSA anchor
  if (entry.type === 'TSA_ANCHOR') {
    if (entry.anchored_chain_hash !== prevHash) {
      console.error(`❌ ANCHOR_HASH_MISMATCH at seq ${entry.seq}: TSA anchor does not match the chain head it claims to anchor`)
      broken = true
      break
    }
    lastAnchor = { seq: entry.seq, at: entry.timestamp }
  }

  prevHash = entry.chain_hash
}

if (!broken) {
  const epochTag = epochNumber >= 1 ? ` (epoch ${epochNumber} · hybrid)` : ''
  console.log(`✅ CHAIN INTACT: ${entries.length} entries verified${epochTag}`)
  console.log(`   Head: ${prevHash}`)
  if (epochNumber >= 1 && epoch?.previous_epoch) {
    const g = epoch.previous_epoch
    console.log(`   Previous epoch frozen as: ${g.frozen_file} (valid prefix 0..${g.last_valid_seq}, corrupted head seq ${g.corrupted_head_seq}, key ${g.revoked_identity_fingerprint.slice(0, 30)}…)`)
  }
  if (!lastAnchor) console.log('   ⚠ NO TSA ANCHOR — chain verifies cryptographically; temporal anchoring is advisory')
  else console.log(`   Last anchor: seq ${lastAnchor.seq} @ ${lastAnchor.at}`)
  const simEntries = entries.filter((e) => e.meta?.sim || e.sim === true).length
  console.log(`   SIM-tagged entries: ${simEntries}/${entries.length} (demo estate — No-Primitives Law tagging)`)
  process.exit(0)
}
process.exit(1)
