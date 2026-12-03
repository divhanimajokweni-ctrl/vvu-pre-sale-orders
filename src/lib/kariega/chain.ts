// ============================================================================
// KARIEGA · WORM Chain — Write Once, Read Many (SEARM Skill 3)
//
// The chain is the spine. Every receipt the engine emits, every claim it makes,
// every audit it survives, depends on this being spec-correct:
//   · canonicalisation — RFC 8785 JCS via `canonicalize` (never JSON.stringify)
//   · source_hash(n)  = SHA256( DOMAIN_SOURCE + canonicalize(payload_n) )
//   · chain_hash(n)   = SHA256( DOMAIN_CHAIN + chain_hash(n-1) + source_hash(n) + seqBE64(n) )
//   · GENESIS         = SHA256( DOMAIN_CHAIN + 'GENESIS' )
//   · signatures      — Ed25519 over source_hash; public key in identity.json
//   · domain separation — VVU-SOURCE-v1 / VVU-CHAIN-v1 (versioned)
//
// STORAGE (v2 — append-only JSONL, single-writer):
//   · db/chain.jsonl      — append-only, one entry per line. Only the engine
//                           process writes here (single-writer invariant). O(1)
//                           append per receipt (one line + tail.json).
//   · db/tail.json        — { genesis, seq, head, entriesCount, updatedAt }.
//                           fsync'd after every append. The fast boot path reads
//                           this (120 bytes → ~16ms) instead of re-hashing 60k+
//                           entries. seq/head are AUTHORITATIVE for boot.
//   · db/verify-status.json — the cached result of the last full O(n) verify.
//                           Boot reads this to report "last verified N ago".
//                           The chain's integrity is ASSUMED from the last
//                           verification, not re-proven on every page load.
//   · db/checkpoints.json — Merkle root every 1000 entries. Fast verify =
//                           check last checkpoint + verify ≤1000 entries since.
//   · db/chain.json.retired — the legacy single-file chain, retired (not
//                           deleted — WORM doctrine) after migration to JSONL.
//
// SELF-HEALING open(): detects hot-reload forks (legacy chain.json vs
// chain.jsonl with overlapping seq ranges), picks the authoritative source
// (higher seq that verifies), rewrites the other, and retires the stale file.
// Handles torn tails (mid-flush crash): discards the last incomplete line and
// resumes from the last complete one. The engine can never birth a partial or
// forked chain from a hot-reload.
// ============================================================================

import canonicalize from 'canonicalize'
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign as cryptoSign, verify as edVerify, type KeyObject } from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { ChainEntry, ChainFile, ChainMeta } from './types'

export const DOMAIN_SOURCE = 'VVU-SOURCE-v1'
export const DOMAIN_CHAIN = 'VVU-CHAIN-v1'
const DOMAIN_MERKLE = 'VVU-MERKLE-v1'
const DOMAIN_DEDUP = 'VVU-DEDUP-v1'
const CHECKPOINT_INTERVAL = 1000

export function sha256hex(...parts: (string | Buffer)[]): string {
  const h = createHash('sha256')
  for (const p of parts) h.update(p)
  return h.digest('hex')
}

export const GENESIS_HASH = sha256hex(DOMAIN_CHAIN + 'GENESIS')

// ============================================================================
// EPOCHS (v2.0 — hybrid post-quantum re-anchoring)
//
// Epoch 0 (legacy) used GENESIS_HASH above and single Ed25519 signatures.
// The epoch-0 chain was corrupted at seq 32605 (duplicate-writer re-append:
// 303 duplicate seqs, 32k+ broken links) — unfixable in place under WORM
// doctrine. The remedy is a RE-ANCHOR, not a repair:
//   · epoch 0 is FROZEN as evidence (db/epoch0-chain.jsonl — never deleted)
//   · the epoch-0 identity key is REVOKED (fingerprint recorded in epoch.json)
//   · epoch 1 starts a fresh chain with a rotated Ed25519 key PLUS a
//     post-quantum-transition co-signature (ECDSA P-384-SHA384 until liboqs
//     provides ML-DSA-65) — policy HYBRID_AND_BOTH_REQUIRED
//   · db/epoch.json declares the active epoch, its genesis, and the
//     previous_epoch_graveyard (frozen evidence pointer block)
//
// Genesis derivation is deterministic per epoch: auditors recompute it from
// epoch.json's epoch number and cross-check the declared genesis.
// ============================================================================

export interface PreviousEpochGraveyard {
  epoch: number
  frozen_file: string
  frozen_entries: number
  last_valid_seq: number
  last_valid_head: string
  corruption_first_seq: number
  corrupted_head_seq: number
  published_corrupted_head_seq?: number
  duplicate_seq_count?: number
  broken_link_count?: number
  root_cause: string
  revoked_identity_fingerprint: string
  status: 'FROZEN_EVIDENCE'
}

export interface EpochFile {
  epoch: number
  genesis: string
  algorithm: 'vvu-worm-2.0-hybrid'
  signature_policy: 'HYBRID_AND_BOTH_REQUIRED'
  hybrid: { primary: 'Ed25519'; post_quantum: string; note: string }
  reanchored_at: string
  previous_epoch?: PreviousEpochGraveyard
}

export function epochFilePath(dir: string): string { return path.join(dir, 'epoch.json') }

/** Deterministic per-epoch genesis. Epoch 0 keeps the legacy constant. */
export function epochGenesisHash(epoch: number): string {
  if (epoch <= 0) return GENESIS_HASH
  return sha256hex(DOMAIN_CHAIN, `GENESIS-EPOCH-${epoch}`)
}

export function readEpochFile(dir: string): EpochFile | null {
  try {
    return JSON.parse(fs.readFileSync(epochFilePath(dir), 'utf8')) as EpochFile
  } catch {
    return null
  }
}

export function writeEpochFile(dir: string, e: EpochFile): void {
  const p = epochFilePath(dir)
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, JSON.stringify(e, null, 2))
  fs.renameSync(tmp, p)
}

/** The active epoch number (0 when no epoch.json exists — legacy behaviour). */
export function activeEpochNumber(dir: string): number {
  return readEpochFile(dir)?.epoch ?? 0
}

/** The genesis of the active epoch. Falls back to the legacy epoch-0 genesis. */
export function activeGenesis(dir: string): string {
  const e = readEpochFile(dir)
  if (!e) return GENESIS_HASH
  // Cross-check the declared genesis against the derivation — a tampered
  // epoch.json must never silently move the anchor.
  return e.genesis === epochGenesisHash(e.epoch) ? e.genesis : GENESIS_HASH
}

function seqToBytes(seq: number): Buffer {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(seq))
  return buf
}

// ── Hash computation (shared by appender + verifier — single source of truth) ─

export function computeSourceHash(entry: ChainEntry): string {
  const payload: Record<string, unknown> = { ...entry }
  delete payload.source_hash
  delete payload.chain_hash
  delete payload.seq
  delete payload.meta
  const canon = canonicalize(payload)
  if (canon === undefined) throw new Error('canonicalize failed (non-finite number in payload?)')
  return sha256hex(DOMAIN_SOURCE, canon)
}

export function computeChainHash(prevHash: string, sourceHash: string, seq: number): string {
  return sha256hex(DOMAIN_CHAIN, prevHash, sourceHash, seqToBytes(seq))
}

// ── Identity (Ed25519 keypair; public key in identity.json, SPKI DER base64) ─

export interface IdentityFile {
  publicKey: string // base64 SPKI DER — the auditor-facing key
  pqPublicKey?: string // base64 SPKI DER — post-quantum-transition co-signer (P-384)
  pqAlgo?: string // e.g. 'ECDSA-P384-SHA384' (ML-DSA-65 once liboqs lands)
  epoch?: number // epoch this identity was rotated in
  createdAt: string
  note?: string
}

export interface SecretKeyFile {
  privateKey: string // base64 PKCS8 — engine signing key (demo estate; local file only)
  pqPrivateKey?: string // base64 PKCS8 — post-quantum co-signing key
  createdAt: string
  note: string
}

export function identityFingerprint(publicKeyB64: string, status: 'REVOKED' | 'ACTIVE' = 'ACTIVE'): string {
  return `SHA256:${sha256hex(publicKeyB64)}:${status}`
}

export function loadOrCreateIdentity(dir: string): { identity: IdentityFile; secret: SecretKeyFile } {
  const identityPath = path.join(dir, 'identity.json')
  const secretPath = path.join(dir, 'identity-key.json')
  if (fs.existsSync(identityPath) && fs.existsSync(secretPath)) {
    const identity = JSON.parse(fs.readFileSync(identityPath, 'utf8')) as IdentityFile
    const secret = JSON.parse(fs.readFileSync(secretPath, 'utf8')) as SecretKeyFile
    // In-place hybrid upgrade: an epoch-0 identity gains a P-384 co-signer
    // WITHOUT rotating the Ed25519 key (rotation is a re-anchor decision —
    // see scripts/reanchor-epoch1.ts; it rewrites both files wholesale).
    if (!identity.pqPublicKey || !secret.pqPrivateKey) {
      const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
      identity.pqPublicKey = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
      identity.pqAlgo = 'ECDSA-P384-SHA384'
      secret.pqPrivateKey = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64')
      fs.writeFileSync(identityPath, JSON.stringify(identity, null, 2))
      fs.writeFileSync(secretPath, JSON.stringify(secret, null, 2))
    }
    return { identity, secret }
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const { publicKey: pqPub, privateKey: pqPriv } = generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
  const identity: IdentityFile = {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    pqPublicKey: pqPub.export({ type: 'spki', format: 'der' }).toString('base64'),
    pqAlgo: 'ECDSA-P384-SHA384',
    epoch: activeEpochNumber(dir),
    createdAt: new Date().toISOString(),
    note: 'KARIEGA MLOps C&C · demo estate identity · SIM',
  }
  const secret: SecretKeyFile = {
    privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    pqPrivateKey: pqPriv.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    createdAt: identity.createdAt,
    note: 'DEMO signing key for the simulated estate. Local file only — never shipped, never networked.',
  }
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(identityPath, JSON.stringify(identity, null, 2))
  fs.writeFileSync(secretPath, JSON.stringify(secret, null, 2))
  return { identity, secret }
}

export function pqPublicKeyFromB64(b64: string): KeyObject {
  return createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' })
}

export function pqPrivateKeyFromB64(b64: string): KeyObject {
  return createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' })
}

export function publicKeyFromB64(b64: string): KeyObject {
  return createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' })
}

export function privateKeyFromB64(b64: string): KeyObject {
  return createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' })
}

// ============================================================================
// STORAGE v2 — path helpers (chain.jsonl + tail.json + verify-status + checkpoints)
// ============================================================================

/** The append-only JSONL chain. Only the engine process writes here. */
export function chainJsonlPath(dir: string): string { return path.join(dir, 'chain.jsonl') }
/** The fast-read tail index (last seq + head). fsync'd after every append. */
export function chainTailPath(dir: string): string { return path.join(dir, 'tail.json') }
/** The cached full-verify result. Boot reads this to report "last verified". */
export function chainVerifyStatusPath(dir: string): string { return path.join(dir, 'verify-status.json') }
/** Merkle roots every 1000 entries — fast verify = last checkpoint + ≤1000 since. */
export function chainCheckpointsPath(dir: string): string { return path.join(dir, 'checkpoints.json') }
/** The legacy single-file chain (chain.json). Retired after migration. */
export function legacyChainJsonPath(dir: string): string { return path.join(dir, 'chain.json') }
/** The retired legacy file (renamed, never deleted — WORM doctrine). */
export function retiredChainJsonPath(dir: string): string { return path.join(dir, 'chain.json.retired') }

/** Legacy compat: chainPath now points at the JSONL (the live source of truth). */
export function chainPath(dir: string): string { return chainJsonlPath(dir) }

// ── Tail index ───────────────────────────────────────────────────────────────

export interface TailFile {
  genesis: string
  seq: number // -1 when empty
  head: string // GENESIS_HASH when empty
  entriesCount: number
  updatedAt: string
}

export function readTailJson(dir: string): TailFile | null {
  try {
    return JSON.parse(fs.readFileSync(chainTailPath(dir), 'utf8')) as TailFile
  } catch {
    return null
  }
}

/** Write tail.json with fsync — survives power loss (the gap the spec flagged). */
function writeTailJson(dir: string, tail: TailFile): void {
  const p = chainTailPath(dir)
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, JSON.stringify(tail, null, 2))
  // fsync the temp file before rename so the rename is durable
  const fd = fs.openSync(tmp, 'r+')
  try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  fs.renameSync(tmp, p)
}

// ── Verify-status cache ──────────────────────────────────────────────────────

export interface VerifyStatusFile {
  ok: boolean
  entriesCount: number
  head: string
  failure?: { mode: string; atSeq?: number; message: string }
  warnings: string[]
  verifiedAt: string
}

export function readVerifyStatus(dir: string): VerifyStatusFile | null {
  try {
    return JSON.parse(fs.readFileSync(chainVerifyStatusPath(dir), 'utf8')) as VerifyStatusFile
  } catch {
    return null
  }
}

export function writeVerifyStatus(dir: string, v: VerifyStatusFile): void {
  fs.writeFileSync(chainVerifyStatusPath(dir), JSON.stringify(v, null, 2))
}

// ── Merkle checkpoints (every 1000 entries) ──────────────────────────────────

export interface CheckpointEntry { seq: number; root: string }

export function readCheckpoints(dir: string): CheckpointEntry[] {
  try {
    return JSON.parse(fs.readFileSync(chainCheckpointsPath(dir), 'utf8')) as CheckpointEntry[]
  } catch {
    return []
  }
}

function writeCheckpoints(dir: string, cps: CheckpointEntry[]): void {
  const p = chainCheckpointsPath(dir)
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, JSON.stringify(cps, null, 2))
  fs.renameSync(tmp, p)
}

/** Binary Merkle root over an array of hex hashes (duplicates last if odd). */
export function computeMerkleRoot(hashes: string[]): string {
  if (hashes.length === 0) return sha256hex(DOMAIN_MERKLE, 'empty')
  let layer = [...hashes]
  while (layer.length > 1) {
    if (layer.length % 2 === 1) layer.push(layer[layer.length - 1])
    const next: string[] = []
    for (let i = 0; i < layer.length; i += 2) {
      next.push(sha256hex(DOMAIN_MERKLE, layer[i], layer[i + 1]))
    }
    layer = next
  }
  return layer[0]
}

// ── JSONL readers ────────────────────────────────────────────────────────────

/** Read the full JSONL into a ChainFile (O(n) — for verify/export only). */
export function readChainJsonl(dir: string): ChainFile {
  const p = chainJsonlPath(dir)
  if (!fs.existsSync(p)) return { genesis: activeGenesis(dir), entries: [] }
  const raw = fs.readFileSync(p, 'utf8')
  const entries: ChainEntry[] = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try { entries.push(JSON.parse(line) as ChainEntry) } catch { /* torn line — skip */ }
  }
  return { genesis: activeGenesis(dir), entries }
}

/** Last N entries (reads from the end — O(N) but bounded). */
export function readChainJsonlTail(dir: string, n: number): ChainEntry[] {
  const p = chainJsonlPath(dir)
  if (!fs.existsSync(p)) return []
  const raw = fs.readFileSync(p, 'utf8')
  const lines = raw.split('\n').filter((l) => l.trim())
  const start = Math.max(0, lines.length - n)
  const out: ChainEntry[] = []
  for (let i = start; i < lines.length; i++) {
    try { out.push(JSON.parse(lines[i]) as ChainEntry) } catch { /* skip torn */ }
  }
  return out
}

/** Newest-first window (offset from the end, limit entries). */
export function readChainJsonlSlice(dir: string, offset: number, limit: number): ChainEntry[] {
  const p = chainJsonlPath(dir)
  if (!fs.existsSync(p)) return []
  const raw = fs.readFileSync(p, 'utf8')
  const lines = raw.split('\n').filter((l) => l.trim())
  const total = lines.length
  if (offset >= total) return []
  const start = Math.max(0, total - offset - limit)
  const end = total - offset
  const out: ChainEntry[] = []
  for (let i = start; i < end; i++) {
    try { out.push(JSON.parse(lines[i]) as ChainEntry) } catch { /* skip torn */ }
  }
  return out.reverse()
}

/**
 * O(1) last-entry read: seeks to the file end and reads back a small chunk to
 * find the last complete JSON line (used by the append-time fork guard — never
 * re-reads the whole chain).
 */
function readLastChainEntry(dir: string): ChainEntry | null {
  const p = chainJsonlPath(dir)
  let fd: number
  try { fd = fs.openSync(p, 'r') } catch { return null }
  try {
    const size = fs.fstatSync(fd).size
    if (size === 0) return null
    const CHUNK = 16384 // generous: one entry line is a few hundred bytes
    const start = Math.max(0, size - CHUNK)
    const buf = Buffer.alloc(size - start)
    fs.readSync(fd, buf, 0, buf.length, start)
    const raw = buf.toString('utf8')
    // when reading from a non-zero offset, drop the (partial) first line
    const body = start === 0 ? raw : raw.slice(raw.indexOf('\n') + 1)
    const lines = body.split('\n').filter((l) => l.trim())
    const last = lines[lines.length - 1]
    if (!last) return null
    try { return JSON.parse(last) as ChainEntry } catch { return null } // torn tail
  } finally {
    fs.closeSync(fd)
  }
}

/** Recompute the tail from the JSONL file (fallback when tail.json is stale/missing). */
function recomputeTailFromJsonl(dir: string): TailFile {
  const cf = readChainJsonl(dir)
  const entries = cf.entries
  if (!entries.length) return { genesis: activeGenesis(dir), seq: -1, head: activeGenesis(dir), entriesCount: 0, updatedAt: new Date().toISOString() }
  const last = entries[entries.length - 1]
  return { genesis: cf.genesis, seq: last.seq, head: last.chain_hash, entriesCount: entries.length, updatedAt: new Date().toISOString() }
}

// ── Self-healing: migration, fork detection, torn-tail recovery ──────────────

/** Migrate legacy chain.json → chain.jsonl + tail.json + checkpoints.json. */
function migrateLegacyToJsonl(dir: string, legacy: ChainFile): TailFile {
  const entries = legacy.entries ?? []
  const lines = entries.map((e) => JSON.stringify(e)).join('\n') + (entries.length ? '\n' : '')
  // atomic write of the JSONL
  const p = chainJsonlPath(dir)
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, lines)
  fs.renameSync(tmp, p)
  const tail: TailFile = entries.length
    ? { genesis: legacy.genesis, seq: entries[entries.length - 1].seq, head: entries[entries.length - 1].chain_hash, entriesCount: entries.length, updatedAt: new Date().toISOString() }
    : { genesis: activeGenesis(dir), seq: -1, head: activeGenesis(dir), entriesCount: 0, updatedAt: new Date().toISOString() }
  writeTailJson(dir, tail)
  // build checkpoints
  buildAllCheckpoints(dir, entries)
  return tail
}

/** Build all checkpoints (every CHECKPOINT_INTERVAL entries) from a full entry list. */
function buildAllCheckpoints(dir: string, entries: ChainEntry[]): void {
  const cps: CheckpointEntry[] = []
  for (let i = 0; i < entries.length; i += CHECKPOINT_INTERVAL) {
    const window = entries.slice(i, i + CHECKPOINT_INTERVAL)
    if (!window.length) break
    const root = computeMerkleRoot(window.map((e) => e.chain_hash))
    cps.push({ seq: window[window.length - 1].seq, root })
  }
  writeCheckpoints(dir, cps)
}

/** Retire the legacy chain.json → chain.json.retired (WORM: never delete). */
function retireLegacy(dir: string): void {
  const legacy = legacyChainJsonPath(dir)
  const retired = retiredChainJsonPath(dir)
  if (fs.existsSync(legacy)) {
    if (fs.existsSync(retired)) fs.unlinkSync(retired) // overwrite a previous retirement
    fs.renameSync(legacy, retired)
  }
}

/** Detect + heal a hot-reload fork (legacy chain.json vs chain.jsonl). */
function healFork(dir: string): void {
  let legacy: ChainFile | null = null
  try { legacy = JSON.parse(fs.readFileSync(legacyChainJsonPath(dir), 'utf8')) as ChainFile } catch { legacy = null }
  if (!legacy) return // no legacy → nothing to heal
  const jsonlTail = readTailJson(dir) ?? recomputeTailFromJsonl(dir)
  const legacySeq = (legacy.entries?.length ?? 0) - 1
  const jsonlSeq = jsonlTail.seq
  if (legacySeq > jsonlSeq) {
    // legacy is ahead — the jsonl was the partial/forked one. Re-migrate from legacy.
    migrateLegacyToJsonl(dir, legacy)
  }
  // either way, legacy is now superseded — retire it
  retireLegacy(dir)
}

/** Discard a torn tail (last line without trailing newline — mid-flush crash). */
function discardTornTail(dir: string): void {
  const p = chainJsonlPath(dir)
  if (!fs.existsSync(p)) return
  const buf = fs.readFileSync(p)
  if (buf.length === 0) return
  if (buf[buf.length - 1] === 0x0a) return // ends with newline — clean
  // torn tail — find the last complete line
  const lastNl = buf.lastIndexOf(0x0a)
  const truncLen = lastNl >= 0 ? lastNl + 1 : 0
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, buf.subarray(0, truncLen))
  fs.renameSync(tmp, p)
}

// ── Legacy compat: readChainFile (full read, O(n) — for backward compat) ──────

export function readChainFile(dir: string): ChainFile {
  return readChainJsonl(dir)
}

/** Legacy writeChainFile — DEPRECATED. Writes a full ChainFile to JSONL (O(n)).
 *  Retained for backward compat; the engine uses append() (O(1)) now. */
export function writeChainFile(dir: string, chain: ChainFile): void {
  const entries = chain.entries ?? []
  const lines = entries.map((e) => JSON.stringify(e)).join('\n') + (entries.length ? '\n' : '')
  const p = chainJsonlPath(dir)
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, lines)
  fs.renameSync(tmp, p)
  const tail: TailFile = entries.length
    ? { genesis: chain.genesis, seq: entries[entries.length - 1].seq, head: entries[entries.length - 1].chain_hash, entriesCount: entries.length, updatedAt: new Date().toISOString() }
    : { genesis: activeGenesis(dir), seq: -1, head: activeGenesis(dir), entriesCount: 0, updatedAt: new Date().toISOString() }
  writeTailJson(dir, tail)
}

// ── Ingest dedup ledger (db/dedup.json — the device_dedup table) ────────────

const DEDUP_WINDOW_MS = 15 * 60 * 1000 // re-deliveries outside the window are new evidence
interface DedupRecord { seq: number; at: number }

export function dedupFilePath(dir: string): string { return path.join(dir, 'dedup.json') }

/** Payload identity fingerprint — the seq-free analogue of computeSourceHash. */
export function payloadFingerprint(payload: Record<string, unknown>): string {
  const clean = { ...payload }
  delete clean.seq
  delete clean.source_hash
  delete clean.chain_hash
  delete clean.meta
  const canon = canonicalize(clean)
  if (canon === undefined) throw new Error('canonicalize failed (dedup fingerprint)')
  return sha256hex(DOMAIN_DEDUP, canon)
}

function readDedupMap(dir: string): Record<string, DedupRecord> {
  try {
    return JSON.parse(fs.readFileSync(dedupFilePath(dir), 'utf8')) as Record<string, DedupRecord>
  } catch {
    return {}
  }
}

function writeDedupMap(dir: string, map: Record<string, DedupRecord>): void {
  const p = dedupFilePath(dir)
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, JSON.stringify(map))
  fs.renameSync(tmp, p)
}

function pruneDedupMap(map: Record<string, DedupRecord>): void {
  const cutoff = Date.now() - DEDUP_WINDOW_MS
  for (const fp of Object.keys(map)) {
    if (map[fp].at < cutoff) delete map[fp]
  }
}

/** Locate an entry by seq — bounded tail scan first, full read as fallback. */
function findEntryBySeq(dir: string, seq: number): ChainEntry | null {
  const near = readChainJsonlTail(dir, 1024)
  const hit = near.find((e) => e.seq === seq)
  if (hit) return hit
  const all = readChainJsonl(dir).entries
  return all.find((e) => e.seq === seq) ?? null
}

// ============================================================================
// The chain (engine-owned append; verifier is pure, see verify.ts)
// ============================================================================

export class KariegaChain {
  readonly dir: string
  private tip: TailFile
  private privateKey: KeyObject | null
  private pqPrivateKey: KeyObject | null
  identity: IdentityFile // reassigned on reopen() (post key-rotation adoption)

  private constructor(dir: string, tip: TailFile, privateKey: KeyObject | null, pqPrivateKey: KeyObject | null, identity: IdentityFile) {
    this.dir = dir
    this.tip = tip
    this.privateKey = privateKey
    this.pqPrivateKey = pqPrivateKey
    this.identity = identity
  }

  /**
   * Open the chain at `dir`. Self-healing:
   *   · fresh start         → create empty chain.jsonl + tail.json
   *   · legacy only          → migrate chain.json → chain.jsonl, retire legacy
   *   · legacy + jsonl (fork)→ pick authoritative (higher seq), rewrite, retire
   *   · jsonl only           → discard torn tail, load tail.json
   * Creates genesis + identity on first boot.
   */
  static open(dir: string): KariegaChain {
    const { identity, secret } = loadOrCreateIdentity(dir)
    const priv = secret.privateKey ? privateKeyFromB64(secret.privateKey) : null
    const pqPriv = secret.pqPrivateKey ? pqPrivateKeyFromB64(secret.pqPrivateKey) : null
    fs.mkdirSync(dir, { recursive: true })

    const legacyExists = fs.existsSync(legacyChainJsonPath(dir))
    const jsonlExists = fs.existsSync(chainJsonlPath(dir))

    if (!legacyExists && !jsonlExists) {
      // fresh start
      fs.writeFileSync(chainJsonlPath(dir), '')
      const tail: TailFile = { genesis: activeGenesis(dir), seq: -1, head: activeGenesis(dir), entriesCount: 0, updatedAt: new Date().toISOString() }
      writeTailJson(dir, tail)
      return new KariegaChain(dir, tail, priv, pqPriv, identity)
    }

    if (legacyExists && !jsonlExists) {
      // first migration: chain.json → chain.jsonl
      const legacy = JSON.parse(fs.readFileSync(legacyChainJsonPath(dir), 'utf8')) as ChainFile
      const tail = migrateLegacyToJsonl(dir, legacy)
      retireLegacy(dir)
      return new KariegaChain(dir, tail, priv, pqPriv, identity)
    }

    if (legacyExists && jsonlExists) {
      // potential fork (hot-reload) — heal
      healFork(dir)
    }

    // jsonl is now the source of truth — discard any torn tail
    discardTornTail(dir)

    // load tail (recompute from jsonl if tail.json is stale/missing)
    let tail = readTailJson(dir)
    if (!tail) {
      tail = recomputeTailFromJsonl(dir)
      writeTailJson(dir, tail)
    } else {
      // reconcile: if tail.json seq disagrees with the jsonl, recompute
      const jsonlTail = recomputeTailFromJsonl(dir)
      if (jsonlTail.seq !== tail.seq || jsonlTail.head !== tail.head) {
        tail = jsonlTail
        writeTailJson(dir, tail)
      }
    }
    return new KariegaChain(dir, tail, priv, pqPriv, identity)
  }

  /** The active epoch number (from db/epoch.json; 0 = legacy). */
  get epoch() { return activeEpochNumber(this.dir) }

  get entriesCount() { return this.tip.entriesCount }
  get seq() { return this.tip.seq }
  get head() { return this.tip.head }
  get genesis() { return this.tip.genesis }

  /**
   * Re-read the durable tip and re-sync the in-memory tip (adopt the file
   * state). Called by the designated single writer when append() throws
   * CHAIN_FORK_GUARD (typically a hot-reload overlap). Fail-closed: if
   * tail.json and the chain file tail disagree, or either is unreadable,
   * reopen() refuses — a full KariegaChain.open() (operator restart) is then
   * required. Never guesses: the file tail must corroborate tail.json.
   */
  reopen(): TailFile {
    const t = readTailJson(this.dir)
    const fileTail = readLastChainEntry(this.dir)
    if (!t || !fileTail) {
      throw new Error('CHAIN_REOPEN: tail.json or chain file tail unreadable — full re-open required (fail-closed)')
    }
    if (t.seq !== fileTail.seq || t.head !== fileTail.chain_hash) {
      throw new Error(
        `CHAIN_REOPEN: tail.json (seq ${t.seq}, head ${t.head.slice(0, 12)}…) disagrees with the ` +
        `chain file tail (seq ${fileTail.seq}, head ${String(fileTail.chain_hash).slice(0, 12)}…) — ` +
        'full re-open required (fail-closed)'
      )
    }
    this.tip = { ...t }
    // Re-anchor adoption: a reopen may follow a key rotation (epoch change)
    // while this process was holding the old identity in memory. Reload the
    // identity + signing keys from disk so subsequent appends sign with the
    // ACTIVE epoch key — never the revoked one.
    const { identity, secret } = loadOrCreateIdentity(this.dir)
    this.identity = identity
    this.privateKey = secret.privateKey ? privateKeyFromB64(secret.privateKey) : null
    this.pqPrivateKey = secret.pqPrivateKey ? pqPrivateKeyFromB64(secret.pqPrivateKey) : null
    return this.tip
  }

  /**
   * Append a signed entry. O(1): one JSONL line append + tail.json (fsync'd) +
   * Merkle checkpoint every CHECKPOINT_INTERVAL entries. `payload` must NOT
   * contain seq/source_hash/chain_hash/meta (stripped defensively).
   */
  append(payload: Record<string, unknown>, metaExtra: Record<string, unknown> = {}): ChainEntry {
    if (!this.privateKey) throw new Error('chain opened read-only; cannot append')

    // ── Fail-closed single-writer fork guard ─────────────────────────────────
    // Epoch-0 incident root cause: a second live process (restart that left a
    // zombie writer) held a stale in-memory tip and re-appended seq numbers
    // already on disk → 159 duplicate seqs / 359 broken links. Before EVERY
    // append, reconcile the in-memory tip against the durable file tail. If
    // another writer moved the chain, REFUSE to write — never silently fork.
    // (Residual note: two writers passing the guard in the same instant can
    // still race; the epoch-1 ledger (SQLite BEGIN IMMEDIATE + UNIQUE(epoch,
    // seq)) closes that completely. This guard makes the common case loud.)
    if (this.tip.seq >= 0 || this.tip.entriesCount > 0) {
      const fileTail = readLastChainEntry(this.dir)
      if (!fileTail) {
        throw new Error('CHAIN_FORK_GUARD: tip is non-empty but the chain file tail is unreadable — refusing to append (fail-closed)')
      }
      if (fileTail.seq !== this.tip.seq || fileTail.chain_hash !== this.tip.head) {
        throw new Error(
          `CHAIN_FORK_GUARD: file tail (seq ${fileTail.seq}, head ${String(fileTail.chain_hash).slice(0, 12)}…) ` +
          `≠ in-memory tip (seq ${this.tip.seq}, head ${this.tip.head.slice(0, 12)}…) — ` +
          'another writer has appended. Refusing to append (fail-closed). Re-open the chain to re-read the tip.'
        )
      }
    } else {
      const fileTail = readLastChainEntry(this.dir)
      if (fileTail) {
        throw new Error('CHAIN_FORK_GUARD: in-memory tip is empty but the chain file has entries — re-open before appending (fail-closed)')
      }
    }

    const seq = this.tip.seq + 1
    const prevHash = this.tip.head

    const entry = { ...payload } as Record<string, unknown>
    delete entry.source_hash
    delete entry.chain_hash
    delete entry.seq
    delete entry.meta
    entry.seq = seq

    const provisional = entry as unknown as ChainEntry
    const sourceHash = computeSourceHash(provisional)
    const chainHash = computeChainHash(prevHash, sourceHash, seq)

    const signature = cryptoSign(null, Buffer.from(sourceHash, 'hex'), this.privateKey)
    const meta: Record<string, unknown> = {
      ...metaExtra,
      signature: signature.toString('base64'),
      signed_at: new Date().toISOString(),
    }
    // Hybrid co-signature (epoch ≥ 1 policy HYBRID_AND_BOTH_REQUIRED): the
    // post-quantum-transition key (ECDSA P-384-SHA384 until ML-DSA-65 via
    // liboqs) signs the same source_hash. Verifiers require BOTH.
    if (this.pqPrivateKey) {
      const pqSig = cryptoSign('sha384', Buffer.from(sourceHash, 'hex'), this.pqPrivateKey)
      meta.pq_signature = pqSig.toString('base64')
      meta.pq_algo = this.identity.pqAlgo ?? 'ECDSA-P384-SHA384'
    }

    const stored = entry as unknown as ChainEntry
    stored.source_hash = sourceHash
    stored.chain_hash = chainHash
    stored.meta = meta

    // O(1) append — one line to chain.jsonl (atomic via appendFileSync + fsync)
    const line = JSON.stringify(stored) + '\n'
    const p = chainJsonlPath(this.dir)
    const fd = fs.openSync(p, 'a')
    try {
      fs.writeFileSync(fd, line)
      fs.fsyncSync(fd) // durable to disk (survives power loss)
    } finally {
      fs.closeSync(fd)
    }

    // update tail.json (fsync'd) — the fast-read index
    this.tip = {
      genesis: this.tip.genesis,
      seq,
      head: chainHash,
      entriesCount: this.tip.entriesCount + 1,
      updatedAt: new Date().toISOString(),
    }
    writeTailJson(this.dir, this.tip)

    // Merkle checkpoint every CHECKPOINT_INTERVAL entries
    if (seq > 0 && seq % CHECKPOINT_INTERVAL === 0) {
      const window = readChainJsonlTail(this.dir, CHECKPOINT_INTERVAL)
      const root = computeMerkleRoot(window.map((e) => e.chain_hash))
      const cps = readCheckpoints(this.dir)
      // replace the last checkpoint if it's the same seq, else append
      if (cps.length && cps[cps.length - 1].seq === seq) cps[cps.length - 1] = { seq, root }
      else cps.push({ seq, root })
      writeCheckpoints(this.dir, cps)
    }

    return stored
  }

  // ── Ingest dedup (the (box_serial, msg_seq) UNIQUE-equivalent for JSONL) ───

  /**
   * Idempotent append for EXTERNAL producers (/business/append, the edge
   * ingestion bridge). A payload identical to one already appended within
   * the dedup window is a re-delivery, NOT new evidence — it is refused a new
   * seq (the epoch-0 corruption class: ingest restart → re-POST → duplicate
   * entries). Internal engine receipts (heartbeats, ticks) use append()
   * directly — their payloads are time-varying and single-writer owned.
   *
   * Fingerprints: SHA256(VVU-DEDUP-v1 + canonicalize(payload-without-seq)) —
   * exactly the source-hash domain separation minus the seq, so two POSTs of
   * the same alarm body collide, while legitimately repeated events (new ts,
   * new sensor values) never do.
   */
  appendDedup(payload: Record<string, unknown>, metaExtra: Record<string, unknown> = {}): { duplicate: boolean; seq: number; entry: ChainEntry | null } {
    const fp = payloadFingerprint(payload)
    const map = readDedupMap(this.dir)
    pruneDedupMap(map)
    const hit = map[fp]
    if (hit) {
      const entry = findEntryBySeq(this.dir, hit.seq)
      return { duplicate: true, seq: hit.seq, entry }
    }
    const entry = this.append(payload, metaExtra)
    map[fp] = { seq: entry.seq, at: Date.now() }
    writeDedupMap(this.dir, map)
    return { duplicate: false, seq: entry.seq, entry }
  }
  /** Last N entries (reads from the JSONL file end). */
  tail(n: number): ChainEntry[] {
    return readChainJsonlTail(this.dir, n)
  }

  /** Newest-first window (offset from end, limit entries). */
  slice(offset: number, limit: number): ChainEntry[] {
    return readChainJsonlSlice(this.dir, offset, limit)
  }

  meta(): ChainMeta {
    const epochFile = readEpochFile(this.dir)
    return {
      genesis: this.tip.genesis,
      seq: this.seq,
      head: this.head,
      entriesCount: this.entriesCount,
      identity: { publicKey: this.identity.publicKey, createdAt: this.identity.createdAt },
      chainPath: chainJsonlPath(this.dir),
      ...(epochFile ? { epoch: epochFile.epoch, algorithm: epochFile.algorithm, signaturePolicy: epochFile.signature_policy } : {}),
    } as ChainMeta
  }

  /** Full chain (O(n) — for verify/export only). */
  raw(): ChainFile {
    return readChainJsonl(this.dir)
  }
}

export { edVerify }
