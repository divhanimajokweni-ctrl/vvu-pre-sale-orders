// GET /api/chain?offset=0&limit=40 — WORM chain entries (newest first) + meta
// Reads db/chain.json DIRECTLY from disk — local-first: works even when the
// engine is down.
import { KariegaChain } from '@/lib/kariega/chain'
import { chainDir, fail, ok } from '@/lib/kariega/server'
import * as fs from 'node:fs'
import * as path from 'node:path'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const offset = Math.max(0, Number(url.searchParams.get('offset') ?? 0))
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') ?? 40)))

  const chainPath = path.join(chainDir(), 'chain.json')
  if (!fs.existsSync(chainPath)) return fail('chain.json not found — no chain has been created yet', 404)

  // Read-only view over the chain file (never opens with signing rights)
  const chainFile = JSON.parse(fs.readFileSync(chainPath, 'utf8')) as { genesis: string; entries: unknown[] }
  const identityPath = path.join(chainDir(), 'identity.json')
  const identity = fs.existsSync(identityPath)
    ? JSON.parse(fs.readFileSync(identityPath, 'utf8')) as { publicKey: string; createdAt: string }
    : null

  const entries = chainFile.entries ?? []
  const lastEntry = entries.length ? (entries[entries.length - 1] as { chain_hash?: string }) : null
  const meta = {
    genesis: chainFile.genesis,
    seq: entries.length - 1,
    head: lastEntry?.chain_hash ?? chainFile.genesis,
    entriesCount: entries.length,
    identity: identity ? { publicKey: identity.publicKey, createdAt: identity.createdAt } : null,
    chainPath,
  }

  const start = Math.max(0, entries.length - offset - limit)
  const slice = entries.slice(start, entries.length - offset).reverse()

  return ok({ meta, entries: slice })
}
