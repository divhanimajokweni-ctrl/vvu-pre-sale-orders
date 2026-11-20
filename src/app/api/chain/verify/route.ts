// GET /api/chain/verify — run the verifier against db/chain.json + db/identity.json
// Local-first: reads the files from disk, zero network. Persists a VerifyRecord.
import { db } from '@/lib/db'
import { verifyChainFiles, formatVerifyResult } from '@/lib/kariega/verify'
import { chainDir, fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const result = verifyChainFiles(chainDir())
  if (result.failure?.mode === 'GENESIS_MISMATCH' && result.failure.message.includes('not found')) {
    return fail(result.failure.message, 404)
  }

  await db.verifyRecord.create({
    data: {
      ok: result.ok,
      entriesCount: result.entriesCount,
      head: result.head,
      failureMode: result.failure?.mode ?? null,
      warnings: JSON.stringify(result.warnings),
      source: 'console',
    },
  }).catch(() => { /* registry layer down — verification result still returned */ })

  return ok({ ...result, summary: formatVerifyResult(result) })
}
