// ============================================================================
// KARIEGA · reanchor-epoch2.ts — the epoch-2 hybrid re-anchoring executor
//
// Run (from the project root, with the kariega-engine STOPPED — this script
// must be the only writer while it swaps the chain):
//
//     bun scripts/reanchor-epoch2.ts            # execute
//     bun scripts/reanchor-epoch2.ts --dry-run  # scan + plan only
//
// Context: epoch-1 (reanchored 2026-12-03 09:13) suffered a mid-epoch identity
// split. An external workspace restore at 15:37 replaced db/identity.json +
// db/identity-key.json while the chain file kept every entry ever written.
// Result: the epoch-1 chain now carries THREE signature regimes and no single
// surviving identity verifies all of them —
//     seq    0..1151  Ed25519(K_epoch1_original) + PQ(pre-rotation key, lost)
//     seq 1152..end   Ed25519(restored key)     + PQ(epoch-1 key)
// The HASH SPINE itself is fully intact (seq continuity + source_hash +
// chain_hash all verify). But signatures are metadata that WORM doctrine
// forbids rewriting — the only sanctioned repair is freeze + re-anchor.
//
// What it does, in order:
//   1. GUARD   — refuses unless db/epoch.json declares epoch 1 (one-time,
//                irreversible operator action).
//   2. SCAN    — walk db/chain.jsonl: hash spine must be intact; quantify the
//                signature regimes against both surviving public keys.
//   3. FREEZE  — byte-exact copy to db/epoch1-chain.jsonl (WORM evidence —
//                never deleted, never repaired) + db/epoch1-identity.json
//                (the revoked mixed-identity record).
//   4. ROTATE  — brand-new Ed25519 signing key + brand-new P-384 co-signing
//                key. All epoch-1 keys are REVOKED by fingerprint.
//   5. DECLARE — db/epoch.json: active epoch 2, deterministic genesis
//                SHA256(VVU-CHAIN-v1 · 'GENESIS-EPOCH-2'), policy
//                HYBRID_AND_BOTH_REQUIRED, previous_epoch graveyard pointing
//                at the frozen epoch-1 evidence.
//   6. REANCHOR— fresh chain.jsonl; its seq 0 entry is a REANCHOR receipt
//                that embeds the graveyard on-chain (hash-chained,
//                dual-signed by the epoch-2 keys).
//   7. VERIFY  — full verifyChainFiles() pass over the new chain. The script
//                exits non-zero if the epoch-2 chain does not verify clean.
// ============================================================================

import * as fs from 'node:fs'
import * as path from 'node:path'
import { createPublicKey, generateKeyPairSync, verify as edVerify } from 'node:crypto'
import {
  KariegaChain,
  computeChainHash,
  computeSourceHash,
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

/** The last published epoch-1 head before the freeze (public repo
 * vvu-pre-sale-orders @ HEAD: db/chain.jsonl). */
const PUBLISHED_EPOCH1_HEAD_SEQ = 6476

interface ScanResult {
  totalLines: number
  lastSeq: number
  lastHead: string
  hashBreaks: number
  seqGaps: number
  regimeA: { from: number; to: number; ed: boolean; pq: boolean } | null
  regimeB: { from: number; to: number; ed: boolean; pq: boolean } | null
}

function scanEpoch1(dir: string, edPubA: string, edPubB: string, pqPub: string): ScanResult {
  const lines = fs.readFileSync(chainJsonlPath(dir), 'utf8').split('\n').filter((l) => l.trim())
  const pubA = createPublicKey({ key: Buffer.from(edPubA, 'base64'), format: 'der', type: 'spki' })
  const pubB = createPublicKey({ key: Buffer.from(edPubB, 'base64'), format: 'der', type: 'spki' })
  const pqK = createPublicKey({ key: Buffer.from(pqPub, 'base64'), format: 'der', type: 'spki' })
  let prev = epochGenesisHash(1)
  let prevSeq = -1
  let hashBreaks = 0
  let seqGaps = 0
  let lastSeq = -1
  let lastHead = prev
  let regimeA: ScanResult['regimeA'] = null
  let regimeB: ScanResult['regimeB'] = null
  for (const line of lines) {
    const entry = JSON.parse(line) as ChainEntry
    const s = computeSourceHash(entry)
    const c = computeChainHash(prev, entry.source_hash, entry.seq)
    if (s !== entry.source_hash || c !== entry.chain_hash) hashBreaks++
    if (entry.seq !== prevSeq + 1) seqGaps++
    // signature regime classification
    const edA = entry.meta?.signature
      ? edVerify(null, Buffer.from(entry.source_hash, 'hex'), pubA, Buffer.from(entry.meta.signature, 'base64'))
      : false
    const edB = entry.meta?.signature
      ? edVerify(null, Buffer.from(entry.source_hash, 'hex'), pubB, Buffer.from(entry.meta.signature, 'base64'))
      : false
    const pqOk = entry.meta?.pq_signature
      ? edVerify('sha384', Buffer.from(entry.source_hash, 'hex'), pqK, Buffer.from(entry.meta.pq_signature, 'base64'))
      : false
    if (edA && !edB) {
      regimeA = { from: regimeA?.from ?? entry.seq, to: entry.seq, ed: true, pq: pqOk }
    } else if (edB) {
      regimeB = { from: regimeB?.from ?? entry.seq, to: entry.seq, ed: true, pq: pqOk }
    }
    prev = entry.chain_hash
    prevSeq = entry.seq
    lastSeq = entry.seq
    lastHead = entry.chain_hash
  }
  return { totalLines: lines.length, lastSeq, lastHead, hashBreaks, seqGaps, regimeA, regimeB }
}

// ── Main ─────────────────────────────────────────────────────────────────────

function main(): number {
  const epoch = readEpochFile(DB_DIR)
  if (!epoch || epoch.epoch !== 1) {
    console.error('✋ REFUSED: db/epoch.json must declare epoch 1 — reanchor-epoch2 is the one-time epoch 1 → 2 operator action.')
    return 1
  }
  const chainJsonl = chainJsonlPath(DB_DIR)
  if (!fs.existsSync(chainJsonl)) {
    console.error(`✋ REFUSED: ${chainJsonl} not found.`)
    return 1
  }

  // 2 · SCAN — against both surviving Ed public halves + the active pq public
  const identity = JSON.parse(fs.readFileSync(path.join(DB_DIR, 'identity.json'), 'utf8')) as {
    publicKey: string
    pqPublicKey: string
  }
  const keys = JSON.parse(fs.readFileSync(path.join(DB_DIR, 'identity-key.json'), 'utf8')) as {
    privateKey: string
  }
  const restoredEdPub = createPublicKey({
    key: Buffer.from(keys.privateKey, 'base64'),
    format: 'der',
    type: 'pkcs8',
  })
    .export({ type: 'spki', format: 'der' })
    .toString('base64')

  const scan = scanEpoch1(DB_DIR, identity.publicKey, restoredEdPub, identity.pqPublicKey)
  console.log('── EPOCH-1 SCAN ─────────────────────────────────────────')
  console.log(`  lines on disk            : ${scan.totalLines}`)
  console.log(`  hash spine               : ${scan.hashBreaks === 0 ? 'INTACT (0 breaks)' : `${scan.hashBreaks} BREAKS`}, ${scan.seqGaps} seq gaps`)
  console.log(`  head seq                 : ${scan.lastSeq} (head ${scan.lastHead.slice(0, 16)}…)`)
  console.log(`  regime A (declared id)   : seq ${scan.regimeA?.from ?? '—'}..${scan.regimeA?.to ?? '—'}`)
  console.log(`  regime B (restored key)  : seq ${scan.regimeB?.from ?? '—'}..${scan.regimeB?.to ?? '—'}`)
  if (scan.hashBreaks > 0) {
    console.error('✋ REFUSED: the epoch-1 hash spine is broken — investigate before re-anchoring (this script only repairs identity-layer splits).')
    return 1
  }
  if (scan.lastSeq < 1000 && !FORCE) {
    console.error(`✋ REFUSED: epoch-1 chain implausibly short (${scan.lastSeq + 1} entries). Use --force to override.`)
    return 1
  }

  const now = new Date().toISOString()
  const graveyard = {
    epoch: 1,
    frozen_file: 'epoch1-chain.jsonl',
    frozen_entries: scan.totalLines,
    last_valid_seq: scan.lastSeq,
    last_valid_head: scan.lastHead,
    hash_spine_intact: true,
    published_epoch1_head_seq: PUBLISHED_EPOCH1_HEAD_SEQ,
    signature_regime_a: `seq ${scan.regimeA?.from}..${scan.regimeA?.to} — declared identity.json Ed25519 half; PQ co-signature from a pre-rotation key whose public half no longer exists on disk`,
    signature_regime_b: `seq ${scan.regimeB?.from}..${scan.regimeB?.to} — restored identity-key.json Ed25519 + epoch-1 PQ key`,
    root_cause:
      'mid-epoch identity split: an external workspace restore replaced db/identity.json and db/identity-key.json while chain.jsonl retained every entry ever written; the engine then continued signing with the restored keys. Three signature regimes resulted and no surviving identity verifies the whole epoch. The hash spine is intact; the signature layer is unrepairable under WORM doctrine — the epoch is frozen as evidence and the chain re-anchored.',
    revoked_identity_fingerprint: identityFingerprint(identity.publicKey, 'REVOKED'),
    revoked_restored_key_fingerprint: identityFingerprint(restoredEdPub, 'REVOKED'),
    status: 'FROZEN_EVIDENCE' as const,
  }

  console.log('── RE-ANCHOR PLAN (epoch 2 · vvu-worm-2.0-hybrid) ───────')
  console.log(`  genesis                  : ${epochGenesisHash(2).slice(0, 16)}…  (SHA256 · 'GENESIS-EPOCH-2')`)
  console.log(`  signatures               : Ed25519 + ECDSA-P384-SHA384 (HYBRID_AND_BOTH_REQUIRED)`)
  console.log(`  frozen evidence          : db/${graveyard.frozen_file} (${graveyard.frozen_entries} lines, byte-exact)`)

  if (DRY_RUN) {
    console.log('\n[DRY RUN] no files were modified. Re-run without --dry-run to execute.')
    return 0
  }

  // 3 · FREEZE (byte-exact copy — WORM evidence, never deleted)
  fs.copyFileSync(chainJsonl, path.join(DB_DIR, 'epoch1-chain.jsonl'))
  fs.writeFileSync(
    path.join(DB_DIR, 'epoch1-identity.json'),
    JSON.stringify(
      {
        publicKey: identity.publicKey,
        pqPublicKey: identity.pqPublicKey,
        restoredKeyFileEd25519: restoredEdPub,
        epoch: 1,
        status: 'REVOKED',
        createdAt: epoch.reanchored_at,
        revokedAt: now,
        revokedReason:
          'Epoch-2 re-anchor after a mid-epoch identity split (external workspace restore swapped the identity files mid-flight). Mixed signature regimes are unrepairable under WORM doctrine. Fingerprints only — key material retired.',
        fingerprint: graveyard.revoked_identity_fingerprint,
      },
      null,
      2,
    ),
  )

  // 4 · ROTATE (brand-new Ed25519 + brand-new P-384 — never derived from old keys)
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const { publicKey: pqPub, privateKey: pqPriv } = generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
  fs.writeFileSync(
    path.join(DB_DIR, 'identity.json'),
    JSON.stringify(
      {
        publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
        pqPublicKey: pqPub.export({ type: 'spki', format: 'der' }).toString('base64'),
        pqAlgo: 'ECDSA-P384-SHA384',
        epoch: 2,
        createdAt: now,
        note: 'Epoch-2 rotated identity (hybrid). The epoch-1 identity is REVOKED — see epoch1-identity.json.',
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
        note: 'Epoch-2 hybrid signing key (rotated at re-anchor). Local file only — never shipped, never networked, git-ignored.',
      },
      null,
      2,
    ),
  )

  // 5 · DECLARE the epoch
  writeEpochFile(DB_DIR, {
    epoch: 2,
    genesis: epochGenesisHash(2),
    algorithm: 'vvu-worm-2.0-hybrid',
    signature_policy: 'HYBRID_AND_BOTH_REQUIRED',
    hybrid: {
      primary: 'Ed25519',
      post_quantum: 'ECDSA-P384-SHA384',
      note: 'Transition co-signer until ML-DSA-65 (FIPS 204) lands via liboqs. Policy requires BOTH signatures on every epoch-2 entry; the verifier fails closed on either.',
    },
    reanchored_at: now,
    previous_epoch: graveyard,
  })

  // 6 · REANCHOR — fresh chain, genesis receipt embeds the graveyard
  fs.unlinkSync(chainJsonl)
  fs.rmSync(path.join(DB_DIR, 'dedup.json'), { force: true }) // fresh dedup ledger for the fresh epoch
  fs.rmSync(path.join(DB_DIR, 'tail.json'), { force: true }) // fresh tip (fresh start re-creates it)
  fs.rmSync(path.join(DB_DIR, 'verify-status.json'), { force: true }) // stale failure status must not survive
  fs.writeFileSync(path.join(DB_DIR, 'checkpoints.json'), '[]')

  const chain = KariegaChain.open(DB_DIR)
  chain.append(
    {
      type: 'REANCHOR',
      epoch: 2,
      algorithm: 'vvu-worm-2.0-hybrid',
      signature_policy: 'HYBRID_AND_BOTH_REQUIRED',
      reason: 'EPOCH_1_IDENTITY_SPLIT_REANCHOR',
      previous_epoch_graveyard: graveyard,
      reanchored_at: now,
      timestamp: now,
      sim: true,
    },
    { engine: 'reanchor-epoch2', actor: 'operator', sim: true },
  )

  // 7 · VERIFY — the new epoch must verify clean or the script fails
  const result = verifyChainFiles(DB_DIR)
  console.log('── EPOCH-2 VERIFY ──────────────────────────────────────')
  console.log(`  ${formatVerifyResult(result)}`)
  if (result.epoch !== undefined) console.log(`  epoch                    : ${result.epoch}`)
  if (!result.ok) {
    console.error('\n✋ FAILED: the epoch-2 chain did not verify. The frozen epoch-1 evidence is intact (db/epoch1-chain.jsonl) — investigate db/ before restarting the engine.')
    return 1
  }

  console.log('\n✅ RE-ANCHOR COMPLETE — epoch 2 is live.')
  console.log('   · db/epoch1-chain.jsonl   — frozen evidence (keep forever; publish with the next release)')
  console.log('   · db/epoch1-identity.json — revoked mixed epoch-1 identity record (auditor-facing)')
  console.log('   · db/epoch.json          — epoch-2 declaration + graveyard (auditor-facing)')
  console.log('   · db/identity.json       — rotated hybrid identity (Ed25519 + P-384)')
  console.log('   · db/identity-key.json   — rotated signing keys (git-ignored, local only)')
  console.log('   NEXT: restart the kariega-engine (it adopts the epoch-2 keys on reopen).')
  return 0
}

process.exit(main())
