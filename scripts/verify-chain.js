#!/usr/bin/env node
// ============================================================================
// KARIEGA · verify-chain.js — the standalone WORM chain verifier
//
// The auditor's tool. Take db/chain.json + db/identity.json onto a machine
// with NO internet connection and run:
//
//     node scripts/verify-chain.js db/chain.json db/identity.json
//     bun  scripts/verify-chain.js db/chain.json db/identity.json
//
// Zero network dependencies: node:crypto, node:fs, canonicalize only.
// Output on success:
//     ✅ CHAIN INTACT: N entries verified
//        Head: <chain_hash>
// On failure (stops at the first break):
//     ❌ SOURCE_HASH_MISMATCH at seq 42: Payload was altered after signing
//
// Five failure modes: GENESIS_MISMATCH · SEQ_GAP · SOURCE_HASH_MISMATCH ·
// CHAIN_LINK_BROKEN · SIG_INVALID (+ ANCHOR_HASH_MISMATCH for TSA anchors)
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

const GENESIS = sha256hex(DOMAIN_CHAIN + 'GENESIS')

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

// ── CLI ─────────────────────────────────────────────────────────────────────
const chainPath = process.argv[2] ?? 'db/chain.json'
const identityPath = process.argv[3] ?? 'db/identity.json'

let chain, identity
try {
  chain = JSON.parse(readFileSync(chainPath, 'utf8'))
} catch (e) {
  console.error(`❌ CANNOT READ CHAIN: ${chainPath} — ${e.message}`)
  process.exit(2)
}
try {
  identity = JSON.parse(readFileSync(identityPath, 'utf8'))
} catch (e) {
  console.error(`❌ CANNOT READ IDENTITY: ${identityPath} — ${e.message}`)
  process.exit(2)
}

// 1 · Genesis
if (!chain.genesis || chain.genesis !== GENESIS) {
  console.error(`❌ GENESIS_MISMATCH: expected ${GENESIS.slice(0, 16)}…, got ${String(chain.genesis).slice(0, 16)}…`)
  process.exit(1)
}

const pubKey = createPublicKey({ key: Buffer.from(identity.publicKey, 'base64'), format: 'der', type: 'spki' })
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

  // 5 · Signature
  if (entry.meta?.signature) {
    const ok = edVerify(null, Buffer.from(entry.source_hash, 'hex'), pubKey, Buffer.from(entry.meta.signature, 'base64'))
    if (!ok) {
      console.error(`❌ SIG_INVALID at seq ${entry.seq}: Signature does not verify against identity.json public key`)
      broken = true
      break
    }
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
  console.log(`✅ CHAIN INTACT: ${entries.length} entries verified`)
  console.log(`   Head: ${prevHash}`)
  if (!lastAnchor) console.log('   ⚠ NO TSA ANCHOR — chain verifies cryptographically; temporal anchoring is advisory')
  else console.log(`   Last anchor: seq ${lastAnchor.seq} @ ${lastAnchor.at}`)
  const simEntries = entries.filter((e) => e.meta?.sim || e.sim === true).length
  console.log(`   SIM-tagged entries: ${simEntries}/${entries.length} (demo estate — No-Primitives Law tagging)`)
  process.exit(0)
}
process.exit(1)
