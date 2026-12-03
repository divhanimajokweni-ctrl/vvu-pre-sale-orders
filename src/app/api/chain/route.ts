// GET /api/chain?offset=0&limit=40 — WORM chain entries (newest first) + meta
// Reads db/chain.jsonl + db/tail.json DIRECTLY from disk — local-first: works
// even when the engine is down. (v2: the chain lives in chain.jsonl since the
// JSONL migration; epoch metadata from db/epoch.json is included from epoch 1.
// Read-only: never opens the chain with signing rights.)
import { readTailJson, readChainJsonlSlice, readEpochFile, chainJsonlPath, activeGenesis } from '@/lib/kariega/chain'
import { chainDir, fail, ok, readIdentityFile } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const offset = Math.max(0, Number(url.searchParams.get('offset') ?? 0))
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') ?? 40)))

  const dir = chainDir()
  const tail = readTailJson(dir)
  const entries = readChainJsonlSlice(dir, offset, limit)
  const identity = readIdentityFile()
  const epoch = readEpochFile(dir)

  if (!tail && entries.length === 0) {
    return fail('chain.jsonl not found or empty — no chain has been created yet', 404)
  }

  const genesis = tail?.genesis ?? activeGenesis(dir)
  const meta = {
    genesis,
    seq: tail?.seq ?? entries.length - 1,
    head: tail?.head ?? genesis,
    entriesCount: tail?.entriesCount ?? entries.length,
    identity: identity ? { publicKey: identity.publicKey, createdAt: identity.createdAt } : null,
    chainPath: chainJsonlPath(dir),
    ...(epoch
      ? {
          epoch: epoch.epoch,
          algorithm: epoch.algorithm,
          signaturePolicy: epoch.signature_policy,
          ...(epoch.previous_epoch ? { previousEpochFrozenAs: epoch.previous_epoch.frozen_file } : {}),
        }
      : {}),
  }

  return ok({ meta, entries })
}
