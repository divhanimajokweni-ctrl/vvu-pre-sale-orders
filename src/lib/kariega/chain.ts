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
// The chain is a LOCAL FILE (db/chain.json) — portable, offline-verifiable,
// no phone-home. Runs in bun (engine) and node (Next.js routes, verifier).
// ============================================================================

import canonicalize from 'canonicalize'
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign as edSign, verify as edVerify, type KeyObject } from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { ChainEntry, ChainFile, ChainMeta } from './types'

export const DOMAIN_SOURCE = 'VVU-SOURCE-v1'
export const DOMAIN_CHAIN = 'VVU-CHAIN-v1'

export function sha256hex(...parts: (string | Buffer)[]): string {
  const h = createHash('sha256')
  for (const p of parts) h.update(p)
  return h.digest('hex')
}

export const GENESIS_HASH = sha256hex(DOMAIN_CHAIN + 'GENESIS')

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
  createdAt: string
  note?: string
}

export interface SecretKeyFile {
  privateKey: string // base64 PKCS8 — engine signing key (demo estate; local file only)
  createdAt: string
  note: string
}

export function loadOrCreateIdentity(dir: string): { identity: IdentityFile; secret: SecretKeyFile } {
  const identityPath = path.join(dir, 'identity.json')
  const secretPath = path.join(dir, 'identity-key.json')
  if (fs.existsSync(identityPath) && fs.existsSync(secretPath)) {
    return {
      identity: JSON.parse(fs.readFileSync(identityPath, 'utf8')) as IdentityFile,
      secret: JSON.parse(fs.readFileSync(secretPath, 'utf8')) as SecretKeyFile,
    }
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const identity: IdentityFile = {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    createdAt: new Date().toISOString(),
    note: 'KARIEGA MLOps C&C · demo estate identity · SIM',
  }
  const secret: SecretKeyFile = {
    privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    createdAt: identity.createdAt,
    note: 'DEMO signing key for the simulated estate. Local file only — never shipped, never networked.',
  }
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(identityPath, JSON.stringify(identity, null, 2))
  fs.writeFileSync(secretPath, JSON.stringify(secret, null, 2))
  return { identity, secret }
}

export function publicKeyFromB64(b64: string): KeyObject {
  return createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' })
}

export function privateKeyFromB64(b64: string): KeyObject {
  return createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' })
}

// ── Chain file IO ───────────────────────────────────────────────────────────

export function chainPath(dir: string) { return path.join(dir, 'chain.json') }

export function readChainFile(dir: string): ChainFile {
  return JSON.parse(fs.readFileSync(chainPath(dir), 'utf8')) as ChainFile
}

/**
 * Atomic write — temp file + rename. A non-atomic write of a multi-MB chain.json
 * (which happens on every EVENT_RECEIPT) lets concurrent readers in the boot /
 * verify / export routes catch a half-written file and throw JSON.parse errors,
 * which surfaces as a 500 → client-side exception in the preview. POSIX rename
 * is atomic at the inode level, so readers always see either the old or the new
 * file, never a partial one.
 */
export function writeChainFile(dir: string, chain: ChainFile) {
  fs.mkdirSync(dir, { recursive: true })
  const finalPath = chainPath(dir)
  const tmpPath = `${finalPath}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmpPath, JSON.stringify(chain, null, 2))
  fs.renameSync(tmpPath, finalPath)
}

// ── The chain (engine-owned append; verifier is pure, see verify.ts) ────────

export class KariegaChain {
  readonly dir: string
  private chain: ChainFile
  private privateKey: KeyObject | null
  readonly identity: IdentityFile

  private constructor(dir: string, chain: ChainFile, privateKey: KeyObject | null, identity: IdentityFile) {
    this.dir = dir
    this.chain = chain
    this.privateKey = privateKey
    this.identity = identity
  }

  /** Open the chain at `dir`. Creates genesis + identity on first boot. */
  static open(dir: string): KariegaChain {
    const { identity, secret } = loadOrCreateIdentity(dir)
    const priv = privateKeyFromB64(secret.privateKey)
    let chain: ChainFile
    if (fs.existsSync(chainPath(dir))) {
      chain = readChainFile(dir) // WORM: continue appending — offline-first reconciliation
    } else {
      chain = { genesis: GENESIS_HASH, entries: [] }
      writeChainFile(dir, chain)
    }
    return new KariegaChain(dir, chain, priv, identity)
  }

  get entriesCount() { return this.chain.entries.length }
  get seq() { return this.chain.entries.length - 1 }
  get head() { return this.chain.entries.length ? this.chain.entries[this.chain.entries.length - 1].chain_hash : GENESIS_HASH }
  get genesis() { return this.chain.genesis }

  /**
   * Append a signed entry. `payload` must NOT contain seq/source_hash/chain_hash/meta
   * (they are stripped defensively). Returns the stored entry.
   */
  append(payload: Record<string, unknown>, metaExtra: Record<string, unknown> = {}): ChainEntry {
    if (!this.privateKey) throw new Error('chain opened read-only; cannot append')
    const seq = this.chain.entries.length
    const prevHash = this.head

    const entry = { ...payload } as Record<string, unknown>
    delete entry.source_hash
    delete entry.chain_hash
    delete entry.seq
    delete entry.meta
    entry.seq = seq

    const provisional = entry as unknown as ChainEntry
    const sourceHash = computeSourceHash(provisional)
    const chainHash = computeChainHash(prevHash, sourceHash, seq)

    const signature = edSign(null, Buffer.from(sourceHash, 'hex'), this.privateKey)
    const meta = {
      ...metaExtra,
      signature: signature.toString('base64'),
      signed_at: new Date().toISOString(),
    }

    const stored = entry as unknown as ChainEntry
    stored.source_hash = sourceHash
    stored.chain_hash = chainHash
    stored.meta = meta

    this.chain.entries.push(stored)
    writeChainFile(this.dir, this.chain)
    return stored
  }

  /** Last N entries (for feeds) */
  tail(n: number): ChainEntry[] {
    return this.chain.entries.slice(-n)
  }

  slice(offset: number, limit: number): ChainEntry[] {
    // newest-first window over the entries
    const total = this.chain.entries.length
    if (offset >= total) return []
    const start = Math.max(0, total - offset - limit)
    const out = this.chain.entries.slice(start, total - offset)
    return out.reverse()
  }

  meta(): ChainMeta {
    return {
      genesis: this.chain.genesis,
      seq: this.seq,
      head: this.head,
      entriesCount: this.entriesCount,
      identity: { publicKey: this.identity.publicKey, createdAt: this.identity.createdAt },
      chainPath: chainPath(this.dir),
    }
  }

  raw(): ChainFile { return this.chain }
}

export { edVerify }
