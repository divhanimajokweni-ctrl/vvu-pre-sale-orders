// POST /api/v1/business/time-warp — SIM drill: fast-forward the 72h soak clock
// by N hours so the Telemetry gate can be exercised without wall-clock waiting.
// Always SIM-tagged in the chain — never conflated with real time.

import { db } from '@/lib/db'
import { appendReceipt, reconcileGates } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { hours?: number }
  const hours = Math.min(72, Math.max(1, Number(body.hours) || 1))

  const nodes = await db.edgeNode.findMany({ where: { retired: false, status: 'STEADY_STATE' } })
  if (!nodes.length) return Response.json({ ok: false, error: 'no steady nodes — provision the corridor first' }, { status: 409 })

  const receipt = await appendReceipt(RECEIPT_TYPES.SIM_TIME_WARP, {
    hours,
    nodes: nodes.map((n) => n.code),
    note: 'SIM drill — soak clock advanced for demonstration; never conflated with live time',
  }, { actor: 'console operator (Class A drill)', sim: true })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — drill fails closed' }, { status: 503 })

  for (const n of nodes) {
    await db.edgeNode.update({ where: { code: n.code }, data: { warpHours: n.warpHours + hours } })
  }
  await reconcileGates('time-warp drill')

  return Response.json({ ok: true, receiptSeq: receipt.seq, hours })
}
