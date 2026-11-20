// POST /api/v1/business/nodes/[code]/status — Gate 3C timer rule: "If the node
// drops below STEADY_STATE, the timer resets." Degrading or restoring a node
// restarts its soak clock (steadySince=now, warp=0) and appends NODE_STATUS.

import { db } from '@/lib/db'
import { appendReceipt } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params
  const body = await request.json().catch(() => ({})) as { status?: string }
  const next = body.status === 'DEGRADED' ? 'DEGRADED' : body.status === 'STEADY_STATE' ? 'STEADY_STATE' : null
  if (!next) return Response.json({ ok: false, error: 'status must be DEGRADED or STEADY_STATE' }, { status: 400 })

  const node = await db.edgeNode.findUnique({ where: { code } })
  if (!node) return Response.json({ ok: false, error: `unknown node ${code}` }, { status: 404 })
  if (node.retired) return Response.json({ ok: false, error: `${node.code} is retired` }, { status: 409 })

  const receipt = await appendReceipt(RECEIPT_TYPES.NODE_STATUS, {
    node: code,
    from: node.status,
    to: next,
    soak_clock: 'RESET — a dropout below STEADY_STATE restarts the 72.0h window',
    prior_soak_hours: Number(((Date.now() - node.steadySince.getTime()) / 3_600_000 + node.warpHours).toFixed(1)),
  }, { actor: 'console operator' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — status change fails closed' }, { status: 503 })

  await db.edgeNode.update({ where: { code }, data: { status: next, steadySince: new Date(), warpHours: 0 } })
  return Response.json({ ok: true, receiptSeq: receipt.seq })
}
