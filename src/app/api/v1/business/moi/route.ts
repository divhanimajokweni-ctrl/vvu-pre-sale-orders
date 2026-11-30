// POST /api/v1/business/moi — MOI Voting Algebra weight change (Class A only
// in the UI; the server validates the algebra itself: integer weights that
// sum to exactly 100).

import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'
import type { MOIWeights } from '@/lib/business/types'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const body = await request.json().catch(() => ({})) as { weights?: Partial<MOIWeights> }
  const w = { founder: Number(body.weights?.founder), trust: Number(body.weights?.trust), public: Number(body.weights?.public) }
  if ([w.founder, w.trust, w.public].some((v) => !Number.isFinite(v) || v < 0 || v > 100) || w.founder + w.trust + w.public !== 100) {
    return Response.json({ ok: false, error: 'MOI algebra invalid — founder + trust + public must sum to exactly 100' }, { status: 400 })
  }

  const profile = await db.operatorProfile.findUnique({ where: { id: 'founder' } })
  const prev = JSON.parse(profile?.moiWeights || '{}') as Partial<MOIWeights>

  const receipt = await appendReceipt(RECEIPT_TYPES.MOI_WEIGHTS_UPDATED, {
    from: { founder: prev.founder ?? 70, trust: prev.trust ?? 20, public: prev.public ?? 10 },
    to: w,
    guard: 'Class A resolution — special majority rules unchanged',
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — MOI update fails closed' }, { status: 503 })

  await db.operatorProfile.update({
    where: { id: 'founder' },
    data: { moiWeights: JSON.stringify({ ...(prev as object), founder: w.founder, trust: w.trust, public: w.public }) },
  })
  return Response.json({ ok: true, receiptSeq: receipt.seq })
}
