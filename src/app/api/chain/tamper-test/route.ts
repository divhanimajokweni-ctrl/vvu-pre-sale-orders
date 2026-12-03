// POST /api/chain/tamper-test — demonstrate the verifier catches tampering.
//
// Copies the chain IN MEMORY, alters one telemetry metric (as an attacker
// would), and runs the pure verifier over the copy. The real db/chain.json is
// NEVER modified — this is narrative-only proof of the five failure modes.
// (Estate/Narrative Drift Check: it changes only how evidence is shown, never
//  the evidence itself.)
import { db } from '@/lib/db'
import { readChainFile, readIdentityFile, fail, ok, chainDir } from '@/lib/kariega/server'
import { verifyChainObject, formatVerifyResult } from '@/lib/kariega/verify'
import { readEpochFile, epochGenesisHash, GENESIS_HASH } from '@/lib/kariega/chain'
import type { ChainFile, VerifyResult } from '@/lib/kariega/types'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let mode = 'tamper'
  try { mode = (await request.json())?.mode ?? 'tamper' } catch { /* default */ }

  const chain = readChainFile()
  const identity = readIdentityFile()
  if (!chain || !identity) return fail('chain files not found — nothing to tamper-test', 404)
  if ((chain.entries ?? []).length < 2) return fail('chain too short to tamper-test (needs ≥2 entries)', 409)

  const copy = JSON.parse(JSON.stringify(chain)) as ChainFile
  let description = ''

  const telemetryIdx = copy.entries.findIndex((e) => e.type === 'TELEMETRY' && (e as { metrics?: unknown }).metrics)
  const targetIdx = telemetryIdx >= 0 ? telemetryIdx : 0

  switch (mode) {
    case 'tamper': {
      // edit a metric in the first telemetry entry — SOURCE_HASH_MISMATCH
      const entry = copy.entries[targetIdx] as { metrics?: Record<string, Record<string, number>> }
      const firstAsset = Object.keys(entry.metrics ?? {})[0]
      if (firstAsset && entry.metrics?.[firstAsset]) {
        const firstMetric = Object.keys(entry.metrics[firstAsset])[0]
        entry.metrics[firstAsset][firstMetric] = 999.99
        description = `edited entries[${targetIdx}].metrics.${firstAsset}.${firstMetric} → 999.99 (a forged sensor value)`
      } else {
        description = 'edited a telemetry payload value'
      }
      break
    }
    case 'delete': {
      copy.entries.splice(1, 1) // SEQ_GAP
      description = 'removed entries[1] entirely (evidence deletion)'
      break
    }
    case 'splice': {
      const forged = JSON.parse(JSON.stringify(copy.entries[1]))
      forged.chain_hash = 'deadbeef'.repeat(8) // CHAIN_LINK_BROKEN
      copy.entries[1] = forged as (typeof copy.entries)[number]
      description = 'forged entries[1].chain_hash (a spliced foreign entry)'
      break
    }
    case 'spoof': {
      ;(copy.entries[0].meta as { signature?: string }).signature = Buffer.from('not-a-real-signature').toString('base64')
      description = 'replaced entries[0].meta.signature (a spoofed signature)'
      break
    }
    default:
      return fail(`unknown tamper mode ${mode}`, 400)
  }

  const epoch = readEpochFile(chainDir())
  const opts = {
    expectedGenesis: epoch ? epochGenesisHash(epoch.epoch) : GENESIS_HASH,
    ...(identity.pqPublicKey ? { pqPublicKeyB64: identity.pqPublicKey } : {}),
    ...(epoch && epoch.epoch >= 1 ? { requirePqSignature: true } : {}),
  }
  const result: VerifyResult = verifyChainObject(copy, identity.publicKey, opts)

  await db.verifyRecord.create({
    data: {
      ok: result.ok,
      entriesCount: result.entriesCount,
      head: result.head,
      failureMode: result.failure?.mode ?? null,
      warnings: JSON.stringify(result.warnings),
      source: 'tamper-test',
    },
  }).catch(() => { /* registry layer down — result still returned */ })

  return ok({
    mode,
    description,
    result,
    summary: formatVerifyResult(result),
    note: 'Operated on an in-memory copy. The real chain on disk was not modified.',
  })
}
