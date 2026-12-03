// ============================================================================
// KARIEGA · Chain Verifier (SEARM Skill 3 / Skill 2)
//
// The auditor takes db/chain.json + db/identity.json, runs the verifier, and
// gets "✅ CHAIN INTACT: N entries verified". No phone call. No API key.
// No trust. Just math. Zero network dependencies: node:crypto, node:fs,
// canonicalize only.
//
// Five failure modes (acceptance criteria):
//   tamper  → SOURCE_HASH_MISMATCH   · delete  → SEQ_GAP
//   splice  → CHAIN_LINK_BROKEN      · spoof   → SIG_INVALID
//   wrong-chain → GENESIS_MISMATCH
//
// verifyChainObject() is PURE over its inputs — the tamper-test route runs it
// on an in-memory copy (the real chain file is never modified).
// ============================================================================

import { verify as edVerify } from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { computeChainHash, computeSourceHash, GENESIS_HASH, publicKeyFromB64, pqPublicKeyFromB64, readChainJsonl, writeVerifyStatus, chainJsonlPath, readEpochFile, epochGenesisHash } from './chain'
import type { ChainFile, VerifyFailureMode, VerifyResult } from './types'

const GAP_WARN_MS = 5 * 60 * 1000 // warn on >5 min between consecutive entries
const STALE_ANCHOR_MS = 48 * 60 * 60 * 1000

function fail(mode: VerifyFailureMode, atSeq: number | undefined, message: string): VerifyResult {
  return { ok: false, entriesCount: 0, head: '', failure: { mode, atSeq, message }, warnings: [], verifiedAt: new Date().toISOString() }
}

export interface VerifyOpts {
  /** The expected epoch genesis (default: legacy epoch-0 GENESIS_HASH). */
  expectedGenesis?: string
  /** Post-quantum-transition co-signer public key (base64 SPKI DER). */
  pqPublicKeyB64?: string
  /** HYBRID_AND_BOTH_REQUIRED: every entry must carry a verifying pq co-signature. */
  requirePqSignature?: boolean
}

/** Pure verification over a chain object + base64 SPKI public key. */
export function verifyChainObject(chain: ChainFile, publicKeyB64: string, opts: VerifyOpts = {}): VerifyResult {
  const expectedGenesis = opts.expectedGenesis ?? GENESIS_HASH
  // 1 · Genesis check
  if (!chain.genesis || chain.genesis !== expectedGenesis) {
    return fail('GENESIS_MISMATCH', undefined, `Expected genesis ${expectedGenesis.slice(0, 12)}…, got ${String(chain.genesis).slice(0, 12)}…`)
  }
  const pubKey = publicKeyFromB64(publicKeyB64)
  const pqPubKey = opts.pqPublicKeyB64 ? pqPublicKeyFromB64(opts.pqPublicKeyB64) : null

  const entries = chain.entries ?? []
  let prevHash = expectedGenesis
  let lastAnchor: { seq: number; at: string } | null = null

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    const expectedSeq = i

    // 2 · Sequence continuity
    if (entry.seq !== expectedSeq) {
      return fail('SEQ_GAP', entry.seq, `Expected seq ${expectedSeq}, got ${entry.seq} — entries deleted or reordered`)
    }

    // 3 · Source hash — recompute over payload (strip source_hash, chain_hash, seq, meta)
    const recomputedSource = computeSourceHash(entry)
    if (recomputedSource !== entry.source_hash) {
      return fail('SOURCE_HASH_MISMATCH', entry.seq, 'Payload was altered after signing')
    }

    // 4 · Chain link
    const recomputedChain = computeChainHash(prevHash, entry.source_hash, entry.seq)
    if (recomputedChain !== entry.chain_hash) {
      return fail('CHAIN_LINK_BROKEN', entry.seq, 'A foreign entry was spliced in')
    }

    // 5 · Signatures
    if (entry.meta?.signature) {
      const sigOk = edVerify(null, Buffer.from(entry.source_hash, 'hex'), pubKey, Buffer.from(entry.meta.signature, 'base64'))
      if (!sigOk) {
        return fail('SIG_INVALID', entry.seq, 'Signature does not verify against identity.json public key')
      }
    }
    // 5b · Post-quantum co-signature (HYBRID_AND_BOTH_REQUIRED from epoch 1)
    const pqSig = (entry.meta as { pq_signature?: string } | undefined)?.pq_signature
    if (pqSig) {
      if (!pqPubKey) {
        return fail('SIG_INVALID', entry.seq, 'Entry carries a pq_signature but the identity has no post-quantum public key')
      }
      const pqOk = edVerify('sha384', Buffer.from(entry.source_hash, 'hex'), pqPubKey, Buffer.from(pqSig, 'base64'))
      if (!pqOk) {
        return fail('SIG_INVALID', entry.seq, 'Post-quantum co-signature does not verify (HYBRID_AND_BOTH_REQUIRED)')
      }
    } else if (opts.requirePqSignature) {
      return fail('SIG_INVALID', entry.seq, 'Missing post-quantum co-signature — HYBRID_AND_BOTH_REQUIRED (epoch ≥ 1)')
    }

    // 6 · TSA anchor
    if (entry.type === 'TSA_ANCHOR') {
      const anchored = entry.anchored_chain_hash as string | undefined
      if (anchored !== prevHash) {
        return fail('ANCHOR_HASH_MISMATCH', entry.seq, 'TSA anchor does not match the chain head it claims to anchor')
      }
      lastAnchor = { seq: entry.seq, at: String(entry.timestamp) }
    }

    prevHash = entry.chain_hash
  }

  // 7 · Liveness warnings (non-fatal)
  const warnings: string[] = []
  for (let i = 1; i < entries.length; i++) {
    const prev = new Date(entries[i - 1].timestamp).getTime()
    const cur = new Date(entries[i].timestamp).getTime()
    if (Number.isFinite(prev) && Number.isFinite(cur) && cur - prev > GAP_WARN_MS) {
      warnings.push(`GAP: ${Math.round((cur - prev) / 60000)} min between seq ${entries[i - 1].seq} and ${entries[i].seq}`)
    }
  }
  if (!lastAnchor) warnings.push('NO TSA ANCHOR — chain verifies cryptographically; temporal anchoring is advisory')
  else {
    const age = Date.now() - new Date(lastAnchor.at).getTime()
    if (age > STALE_ANCHOR_MS) warnings.push(`STALE ANCHOR — last TSA anchor ${Math.round(age / 3600000)}h old (seq ${lastAnchor.seq})`)
  }

  const head = entries.length ? entries[entries.length - 1].chain_hash : expectedGenesis
  return {
    ok: true,
    entriesCount: entries.length,
    head,
    warnings,
    verifiedAt: new Date().toISOString(),
  }
}

/** Verify the chain files at `dir` (chain.jsonl + identity.json). Writes the cached
 *  result to verify-status.json so the fast boot path can report "last verified".
 *  This is the on-demand full O(n) verify — boot never calls this. */
export function verifyChainFiles(dir: string): VerifyResult {
  const jsonlPath = chainJsonlPath(dir)
  const identityPath = path.join(dir, 'identity.json')
  if (!fs.existsSync(jsonlPath)) {
    const r = { ok: false, entriesCount: 0, head: '', failure: { mode: 'GENESIS_MISMATCH' as VerifyFailureMode, message: 'chain.jsonl not found — no chain to verify' }, warnings: [], verifiedAt: new Date().toISOString() } as VerifyResult
    return r
  }
  // Read + parse defensively. Even with atomic appends, a reader could observe
  // a torn line; a corrupt parse must NEVER throw out of the boot endpoint.
  let chain: ChainFile
  try {
    chain = readChainJsonl(dir)
  } catch (e) {
    const r = fail('CHAIN_FILE_CORRUPT', undefined, `chain.jsonl failed to parse: ${(e as Error).message}`)
    writeVerifyStatus(dir, r)
    return r
  }
  if (!fs.existsSync(identityPath)) {
    const r = { ok: false, entriesCount: 0, head: '', failure: { mode: 'SIG_INVALID' as VerifyFailureMode, message: 'identity.json not found — cannot verify signatures' }, warnings: [], verifiedAt: new Date().toISOString() } as VerifyResult
    writeVerifyStatus(dir, r)
    return r
  }
  let identity: { publicKey: string; pqPublicKey?: string }
  try {
    identity = JSON.parse(fs.readFileSync(identityPath, 'utf8')) as { publicKey: string; pqPublicKey?: string }
  } catch (e) {
    const r = fail('SIG_INVALID', undefined, `identity.json failed to parse: ${(e as Error).message}`)
    writeVerifyStatus(dir, r)
    return r
  }
  // Epoch awareness (v2.0 hybrid re-anchoring): epoch.json declares the active
  // epoch, its genesis, and — from epoch 1 — the HYBRID_AND_BOTH_REQUIRED
  // signature policy. A declared genesis that does not match the deterministic
  // per-epoch derivation is itself a GENESIS_MISMATCH (tampered epoch.json).
  const epoch = readEpochFile(dir)
  const expectedGenesis = epoch ? epochGenesisHash(epoch.epoch) : GENESIS_HASH
  if (epoch && epoch.genesis !== expectedGenesis) {
    const r = fail('GENESIS_MISMATCH', undefined, `epoch.json declares genesis ${epoch.genesis.slice(0, 12)}… but epoch ${epoch.epoch} derives ${expectedGenesis.slice(0, 12)}… — epoch.json is inconsistent with the chain it claims`)
    writeVerifyStatus(dir, r)
    return r
  }
  const verifyOpts = {
    expectedGenesis,
    ...(identity.pqPublicKey ? { pqPublicKeyB64: identity.pqPublicKey } : {}),
    ...(epoch && epoch.epoch >= 1 ? { requirePqSignature: true } : {}),
  }
  const result = verifyChainObject(chain, identity.publicKey, verifyOpts)
  const resultWithEpoch = { ...result, ...(epoch ? { epoch: epoch.epoch, ...(epoch.previous_epoch ? { previousEpochFrozenAs: epoch.previous_epoch.frozen_file } : {}) } : {}) } as VerifyResult
  // cache the result for the fast boot path
  writeVerifyStatus(dir, resultWithEpoch)
  return resultWithEpoch
}

/** Human-readable one-line summary (the auditor's output). */
export function formatVerifyResult(r: VerifyResult): string {
  if (!r.ok) {
    const at = r.failure?.atSeq !== undefined ? ` at seq ${r.failure.atSeq}` : ''
    return `❌ ${r.failure?.mode ?? 'UNKNOWN'}${at}: ${r.failure?.message ?? ''}`
  }
  const epoch = typeof r.epoch === 'number' ? ` (epoch ${r.epoch} · hybrid)` : ''
  return `✅ CHAIN INTACT: ${r.entriesCount} entries verified · head ${r.head.slice(0, 12)}…${epoch}`
}
