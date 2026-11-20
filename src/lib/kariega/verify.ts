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
import { computeChainHash, computeSourceHash, GENESIS_HASH, publicKeyFromB64 } from './chain'
import type { ChainFile, VerifyResult } from './types'

const GAP_WARN_MS = 5 * 60 * 1000 // warn on >5 min between consecutive entries
const STALE_ANCHOR_MS = 48 * 60 * 60 * 1000

function fail(mode: VerifyResult['failure']['mode'], atSeq: number | undefined, message: string): VerifyResult {
  return { ok: false, entriesCount: 0, head: '', failure: { mode, atSeq, message }, warnings: [], verifiedAt: new Date().toISOString() }
}

/** Pure verification over a chain object + base64 SPKI public key. */
export function verifyChainObject(chain: ChainFile, publicKeyB64: string): VerifyResult {
  // 1 · Genesis check
  if (!chain.genesis || chain.genesis !== GENESIS_HASH) {
    return fail('GENESIS_MISMATCH', undefined, `Expected genesis ${GENESIS_HASH.slice(0, 12)}…, got ${String(chain.genesis).slice(0, 12)}…`)
  }
  const pubKey = publicKeyFromB64(publicKeyB64)

  const entries = chain.entries ?? []
  let prevHash = GENESIS_HASH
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

    // 5 · Signature (if present)
    if (entry.meta?.signature) {
      const sigOk = edVerify(null, Buffer.from(entry.source_hash, 'hex'), pubKey, Buffer.from(entry.meta.signature, 'base64'))
      if (!sigOk) {
        return fail('SIG_INVALID', entry.seq, 'Signature does not verify against identity.json public key')
      }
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

  const head = entries.length ? entries[entries.length - 1].chain_hash : GENESIS_HASH
  return {
    ok: true,
    entriesCount: entries.length,
    head,
    warnings,
    verifiedAt: new Date().toISOString(),
  }
}

/** Verify the chain files at `dir` (chain.json + identity.json). */
export function verifyChainFiles(dir: string): VerifyResult {
  const chainPath = path.join(dir, 'chain.json')
  const identityPath = path.join(dir, 'identity.json')
  if (!fs.existsSync(chainPath)) {
    return { ok: false, entriesCount: 0, head: '', failure: { mode: 'GENESIS_MISMATCH', message: 'chain.json not found — no chain to verify' }, warnings: [], verifiedAt: new Date().toISOString() }
  }
  // Read + parse defensively. Even with atomic writes, a reader could in theory
  // observe a torn read on some filesystems; a corrupt parse must NEVER throw
  // out of the boot endpoint (which would 500 and crash the preview). Return a
  // structured failure so the boot log shows [CORRUPT] and the console renders
  // in degraded mode instead of white-screening.
  let chain: ChainFile
  try {
    chain = JSON.parse(fs.readFileSync(chainPath, 'utf8')) as ChainFile
  } catch (e) {
    return fail('CHAIN_FILE_CORRUPT', undefined, `chain.json failed to parse: ${(e as Error).message}`)
  }
  if (!fs.existsSync(identityPath)) {
    return { ok: false, entriesCount: 0, head: '', failure: { mode: 'SIG_INVALID', message: 'identity.json not found — cannot verify signatures' }, warnings: [], verifiedAt: new Date().toISOString() }
  }
  let identity: { publicKey: string }
  try {
    identity = JSON.parse(fs.readFileSync(identityPath, 'utf8')) as { publicKey: string }
  } catch (e) {
    return fail('SIG_INVALID', undefined, `identity.json failed to parse: ${(e as Error).message}`)
  }
  return verifyChainObject(chain, identity.publicKey)
}

/** Human-readable one-line summary (the auditor's output). */
export function formatVerifyResult(r: VerifyResult): string {
  if (!r.ok) {
    const at = r.failure?.atSeq !== undefined ? ` at seq ${r.failure.atSeq}` : ''
    return `❌ ${r.failure?.mode ?? 'UNKNOWN'}${at}: ${r.failure?.message ?? ''}`
  }
  return `✅ CHAIN INTACT: ${r.entriesCount} entries verified · head ${r.head.slice(0, 12)}…`
}
