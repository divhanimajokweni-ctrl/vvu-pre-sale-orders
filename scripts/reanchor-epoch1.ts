// ============================================================================
// KARIEGA · reanchor-epoch1.ts — the epoch-1 hybrid re-anchoring executor
//
// Run (from the project root, with the kariega-engine STOPPED — this script
// must be the only writer while it swaps the chain):
//
//     bun scripts/reanchor-epoch1.ts            # execute
//     bun scripts/reanchor-epoch1.ts --dry-run  # scan + plan only
//
// What it does, in order:
//   1. SCAN    — walk db/chain.jsonl, find the longest verifiable prefix
//                (seq continuity + source_hash + chain_hash + Ed25519 sigs
//                against the CURRENT identity) and quantify the corruption.
//   2. FREEZE  — byte-exact copy to db/epoch0-chain.jsonl (WORM evidence —
//                never deleted, never repaired) + db/epoch0-identity.json
//                (the revoked identity record).
//   3. ROTATE  — brand-new Ed25519 signing key + brand-new P-384 co-signing
//                key. The epoch-0 key is REVOKED by fingerprint (the old key
//                material never appears anywhere in the new epoch).
//   4. DECLARE — db/epoch.json: active epoch 1, deterministic genesis
//                SHA256(VVU-CHAIN-v1 · 'GENESIS-EPOCH-1'), algorithm
//                'vvu-worm-2.0-hybrid', policy HYBRID_AND_BOTH_REQUIRED, and
//                the previous_epoch_graveyard block (the frozen-evidence
//                pointer auditors use to re-verify epoch 0's valid prefix).
//   5. REANCHOR— fresh chain.jsonl; its seq 0 entry is a REANCHOR receipt that
//                embeds the graveyard on-chain (hash-chained, dual-signed).
//   6. VERIFY  — full verifyChainFiles() pass over the new chain. The script
//                exits non-zero if the epoch-1 chain does not verify clean.
//
// Fail-closed: refuses to run if epoch.json already exists (an epoch-1 re-anchor
// is a one-time, irreversible operator action), and refuses (without --force)
// if the valid prefix looks implausibly short.
// ============================================================================

import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash, createPublicKey, generateKeyPairSync, verify as edVerify } from 'node:crypto'
import canonicalize from 'canonicalize'
import {
  KariegaChain,
  DOMAIN_SOURCE,
  DOMAIN_CHAIN,
  GENESIS_HASH,
  epochGenesisHash,
  identityFingerprint,
  chainJsonlPath,
  readEpochFile,
  writeEpochFile,
} from '../src/lib/kariega/chain'
import { verifyChainFiles, formatVerifyResult } from '../src/lib/kariega/verify'
import type { ChainEntry } from '../src/lib/kariega/types'

const DB_DIR = path.join(import.meta.dir, '..', 'db')
const DRY_RUN = process.argv.includes('--dry-run')
const FORCE = process.argv.includes('--force')

/** The last published epoch-0 head before the corruption was discovered and
 *  publication was frozen (public repo vvu-pre-sale-orders). Recorded in the
 *  graveyard so auditors know exactly what the outside world last saw. */
const PUBLISHED_CORRUPTED_HEAD_SEQ = 58754

function sha256hex(...parts: (string | Buffer)[]): string {
  const h = createHash('sha256')
  for (const p of parts) h.update(p)
  return h.digest('hex')
}

function seqToBytes(seq: number): Buffer {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(seq))
  return buf
}

function computeSourceHash(entry: Record<string, unknown>): string {
  const payload = { ...entry }
  delete payload.source_hash
  delete payload.chain_hash
  delete payload.seq
  delete payload.meta
  const canon = canonicalize(payload)
  if (canon === undefined) throw new Error('canonicalize failed')
  return sha256hex(DOMAIN_SOURCE, canon)
}

function computeChainHash(prev: string, sourceHash: string, seq: number): string {
  return sha256hex(DOMAIN_CHAIN, prev, sourceHash, seqToBytes(seq))
}

interface ScanResult {
  totalLines: number
  lastValidSeq: number
  lastValidHead: string
  corruptionFirstSeq: number | null
  corruptedHeadSeq: number
  duplicateSeqCount: number
  brokenLinkCount: number
  sigChecked: number
  sigFailed: number
}

function scanEpoch0(dir: string, oldPublicKey: string): ScanResult {
  const lines = fs.readFileSync(chainJsonlPath(dir), 'utf8').split('\n').filter((l) => l.trim())
  const pub = createPublicKey({ key: Buffer.from(oldPublicKey, 'base64'), format: 'der', type: 'spki' })
  let lastValidSeq = -1
  let lastValidHead = GENESIS_HASH
  let corruptionFirstSeq: number | null = null
  let duplicateSeqCount = 0
  let brokenLinkCount = 0
  let sigChecked = 0
  let sigFailed = 0
  const seen = new Set<number>()
  let corruptedHeadSeq = -1
  for (let i = 0; i < lines.length; i++) {
    const entry = JSON.parse(lines[i]) as ChainEntry
    corruptedHeadSeq = Math.max(corruptedHeadSeq, entry.seq)
    if (seen.has(entry.seq)) duplicateSeqCount++
    seen.add(entry.seq)
    const prev = lastValidSeq === i - 1 ? lastValidHead : lastValidHead // chain link is only meaningful on the contiguous prefix
    const s = computeSourceHash(entry as unknown as Record<string, unknown>)
    const c = computeChainHash(lastValidSeq >= 0 ? lastValidHead : GENESIS_HASH, s, entry.seq)
    const linkOk = entry.seq === i && s === entry.source_hash && c === entry.chain_hash
    if (!linkOk && corruptionFirstSeq === null) corruptionFirstSeq = entry.seq
    if (!linkOk && c !== entry.chain_hash) brokenLinkCount++
    if (linkOk) {
      lastValidSeq = entry.seq
      lastValidHead = entry.chain_hash
      if (entry.meta?.signature) {
        sigChecked++
        try {
          const ok = edVerify(null, Buffer.from(entry.source_hash, 'hex'), pub, Buffer.from(entry.meta.signature, 'base64'))
          if (!ok) sigFailed++
        } catch {
          sigFailed++
        }
      }
    }
  }
  return {
    totalLines: lines.length,
    lastValidSeq,
    lastValidHead,
    corruptionFirstSeq,
    corruptedHeadSeq,
    duplicateSeqCount,
    brokenLinkCount,
    sigChecked,
    sigFailed,
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────

function main(): number {
  const chainJsonl = chainJsonlPath(DB_DIR)
  if (readEpochFile(DB_DIR)) {
    console.error('✋ REFUSED: db/epoch.json already exists — this chain is already re-anchored. Re-anchoring is a one-time, irreversible operator action.')
    return 1
  }
  if (!fs.existsSync(chainJsonl)) {
    console.error(`✋ REFUSED: ${chainJsonl} not found.`)
    return 1
  }

  // 1 · SCAN
  const oldIdentity = JSON.parse(fs.readFileSync(path.join(DB_DIR, 'identity.json'), 'utf8')) as {
    publicKey: string
    createdAt: string
  }
  const scan = scanEpoch0(DB_DIR, oldIdentity.publicKey)
  console.log('── EPOCH-0 SCAN ─────────────────────────────────────────')
  console.log(`  lines on disk            : ${scan.totalLines}`)
  console.log(`  longest valid prefix     : seq 0..${scan.lastValidSeq} (${scan.lastValidSeq + 1} entries)`)
  console.log(`  last valid head          : ${scan.lastValidHead.slice(0, 16)}…`)
  console.log(`  first corrupt seq        : ${scan.corruptionFirstSeq ?? '—'} (re-appended duplicate)`)
  console.log(`  file head seq            : ${scan.corruptedHeadSeq}`)
  console.log(`  duplicate seqs           : ${scan.duplicateSeqCount}`)
  console.log(`  broken chain links       : ${scan.brokenLinkCount}`)
  console.log(`  signatures on prefix     : ${scan.sigChecked} checked · ${scan.sigFailed} failed`)
  if (scan.sigFailed > 0) {
    console.error('✋ REFUSED: the valid prefix does not verify against the current identity.json — investigate before re-anchoring.')
    return 1
  }
  if (scan.lastValidSeq < 1000 && !FORCE) {
    console.error(`✋ REFUSED: valid prefix implausibly short (${scan.lastValidSeq + 1} entries). Use --force to override.`)
    return 1
  }

  const now = new Date().toISOString()
  const graveyard = {
    epoch: 0,
    frozen_file: 'epoch0-chain.jsonl',
    frozen_entries: scan.totalLines,
    last_valid_seq: scan.lastValidSeq,
    last_valid_head: scan.lastValidHead,
    corruption_first_seq: scan.corruptionFirstSeq ?? scan.lastValidSeq + 1,
    corrupted_head_seq: scan.corruptedHeadSeq,
    published_corrupted_head_seq: PUBLISHED_CORRUPTED_HEAD_SEQ,
    duplicate_seq_count: scan.duplicateSeqCount,
    broken_link_count: scan.brokenLinkCount,
    root_cause:
      'dual-writer re-append: a restarted ingestion writer re-appended seq numbers already on disk from a stale in-memory tip (the fail-closed CHAIN_FORK_GUARD did not yet exist). Corruption is unrepairable under WORM doctrine — the epoch is frozen as evidence and the chain re-anchored.',
    revoked_identity_fingerprint: identityFingerprint(oldIdentity.publicKey, 'REVOKED'),
    status: 'FROZEN_EVIDENCE' as const,
  }

  console.log('── RE-ANCHOR PLAN (epoch 1 · vvu-worm-2.0-hybrid) ───────')
  console.log(`  genesis                  : ${epochGenesisHash(1).slice(0, 16)}…  (SHA256 · 'GENESIS-EPOCH-1')`)
  console.log(`  signatures               : Ed25519 + ECDSA-P384-SHA384 (HYBRID_AND_BOTH_REQUIRED)`)
  console.log(`  epoch-0 key              : ${graveyard.revoked_identity_fingerprint.slice(0, 40)}…`)
  console.log(`  frozen evidence          : db/${graveyard.frozen_file} (${graveyard.frozen_entries} lines, byte-exact)`)

  if (DRY_RUN) {
    console.log('\n[DRY RUN] no files were modified. Re-run without --dry-run to execute.')
    return 0
  }

  // 2 · FREEZE (byte-exact copy — WORM evidence, never deleted)
  fs.copyFileSync(chainJsonl, path.join(DB_DIR, 'epoch0-chain.jsonl'))
  fs.writeFileSync(
    path.join(DB_DIR, 'epoch0-identity.json'),
    JSON.stringify(
      {
        publicKey: oldIdentity.publicKey,
        epoch: 0,
        status: 'REVOKED',
        createdAt: oldIdentity.createdAt,
        revokedAt: now,
        revokedReason:
          'Epoch-1 re-anchor after chain corruption. The epoch-0 demo key was also previously exposed in a public release clone (removed since; burn note in the release history). Fingerprints only — key material retired.',
        fingerprint: graveyard.revoked_identity_fingerprint,
      },
      null,
      2,
    ),
  )

  // 3 · ROTATE (brand-new Ed25519 + brand-new P-384 — never derived from old key)
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const { publicKey: pqPub, privateKey: pqPriv } = generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
  fs.writeFileSync(
    path.join(DB_DIR, 'identity.json'),
    JSON.stringify(
      {
        publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
        pqPublicKey: pqPub.export({ type: 'spki', format: 'der' }).toString('base64'),
        pqAlgo: 'ECDSA-P384-SHA384',
        epoch: 1,
        createdAt: now,
        note: 'Epoch-1 rotated identity (hybrid). The epoch-0 key is REVOKED — see epoch0-identity.json.',
      },
      null,
      2,
    ),
  )
  fs.writeFileSync(
    path.join(DB_DIR, 'identity-key.json'),
    JSON.stringify(
      {
        privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
        pqPrivateKey: pqPriv.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
        createdAt: now,
        note: 'Epoch-1 hybrid signing key (rotated at re-anchor). Local file only — never shipped, never networked, git-ignored.',
      },
      null,
      2,
    ),
  )

  // 4 · DECLARE the epoch
  writeEpochFile(DB_DIR, {
    epoch: 1,
    genesis: epochGenesisHash(1),
    algorithm: 'vvu-worm-2.0-hybrid',
    signature_policy: 'HYBRID_AND_BOTH_REQUIRED',
    hybrid: {
      primary: 'Ed25519',
      post_quantum: 'ECDSA-P384-SHA384',
      note: 'Transition co-signer until ML-DSA-65 (FIPS 204) lands via liboqs. Policy requires BOTH signatures on every epoch-1 entry; the verifier fails closed on either.',
    },
    reanchored_at: now,
    previous_epoch: graveyard,
  })

  // 5 · REANCHOR — fresh chain, genesis receipt embeds the graveyard
  fs.unlinkSync(chainJsonl)
  fs.rmSync(path.join(DB_DIR, 'dedup.json'), { force: true }) // fresh dedup ledger for the fresh epoch
  fs.writeFileSync(path.join(DB_DIR, 'checkpoints.json'), '[]')

  const chain = KariegaChain.open(DB_DIR)
  chain.append(
    {
      type: 'REANCHOR',
      epoch: 1,
      algorithm: 'vvu-worm-2.0-hybrid',
      signature_policy: 'HYBRID_AND_BOTH_REQUIRED',
      reason: 'EPOCH_0_CORRUPTION_REANCHOR',
      previous_epoch_graveyard: graveyard,
      reanchored_at: now,
      timestamp: now,
      sim: true,
    },
    { engine: 'reanchor-epoch1', actor: 'operator', sim: true },
  )

  // 6 · VERIFY — the new epoch must verify clean or the script fails
  const result = verifyChainFiles(DB_DIR)
  console.log('── EPOCH-1 VERIFY ──────────────────────────────────────')
  console.log(`  ${formatVerifyResult(result)}`)
  if (result.epoch !== undefined) console.log(`  epoch                    : ${result.epoch}`)
  if (!result.ok) {
    console.error('\n✋ FAILED: the epoch-1 chain did not verify. The frozen epoch-0 evidence is intact (db/epoch0-chain.jsonl) — investigate db/ before restarting the engine.')
    return 1
  }

  console.log('\n✅ RE-ANCHOR COMPLETE — epoch 1 is live.')
  console.log('   · db/epoch0-chain.jsonl   — frozen evidence (keep forever; publish with the next release)')
  console.log('   · db/epoch.json           — epoch declaration + graveyard (auditor-facing)')
  console.log('   · db/identity.json        — rotated hybrid identity (Ed25519 + P-384)')
  console.log('   · db/identity-key.json    — rotated signing keys (git-ignored, local only)')
  console.log('   NEXT: restart the kariega-engine (it adopts the epoch-1 keys on reopen).')
  return 0
}

process.exit(main())
