// POST /api/v1/business/nodes/[code]/anomaly — thermal drill (SIM): injects an
// APU temperature anomaly on the engine wire. The temp crosses 85°C, the
// engine commits THERMAL_BREACH, and the Command Center locks FAIL_CLOSED.
// Explicitly SIM-tagged — a drill, never silent fabrication.

import { db } from '@/lib/db'
import { engineFetch } from '@/lib/kariega/server'
import { appendReceipt } from '@/lib/business/server'
import { RECEIPT_TYPES, REASONS } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(_request: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params
  const node = await db.edgeNode.findUnique({ where: { code } })
  if (!node || node.retired) return Response.json({ ok: false, error: `unknown or retired node ${code}` }, { status: 404 })

  const res = await engineFetch<{ ok: boolean; message?: string; error?: string }>('/business/anomaly', {
    method: 'POST',
    body: JSON.stringify({ code }),
  })
  if (!res || !res.ok) return Response.json({ ok: false, error: res?.error ?? 'engine unreachable — drill fails closed' }, { status: 503 })

  const receipt = await appendReceipt(RECEIPT_TYPES.FAIL_CLOSED_TRIGGERED, {
    reason: REASONS.APU_TEMP_EXCEEDED,
    drill: true,
    node: code,
    threshold_c: 85,
    note: 'SIM drill — engine will commit THERMAL_BREACH on crossing; lock engages on the wire',
  }, { actor: 'console operator (Class A drill)', sim: true })

  return Response.json({ ok: true, message: res.message, receiptSeq: receipt?.seq ?? null })
}
