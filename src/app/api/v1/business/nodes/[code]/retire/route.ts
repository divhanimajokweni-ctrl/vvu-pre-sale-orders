// POST /api/v1/business/nodes/[code]/retire — the WORM Doctrine: there is no
// DELETE. A node is Retired (archived in place); its history stays verifiable.

import { db } from '@/lib/db'
import { engineFetch } from '@/lib/kariega/server'
import { appendReceipt } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(_request: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params
  const node = await db.edgeNode.findUnique({ where: { code } })
  if (!node) return Response.json({ ok: false, error: `unknown node ${code}` }, { status: 404 })
  if (node.retired) return Response.json({ ok: false, error: `${code} already retired` }, { status: 409 })

  const receipt = await appendReceipt(RECEIPT_TYPES.NODE_RETIRED, {
    node: code,
    site: node.site,
    reason: 'operator retirement (archive in place — the WORM record is never deleted)',
    final_soak_hours: Number(((Date.now() - node.steadySince.getTime()) / 3_600_000 + node.warpHours).toFixed(1)),
  }, { actor: 'console operator' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — retirement fails closed' }, { status: 503 })

  await db.edgeNode.update({ where: { code }, data: { retired: true, status: 'RETIRED' } })
  await engineFetch('/business/deregister', { method: 'POST', body: JSON.stringify({ code }) })

  return Response.json({ ok: true, receiptSeq: receipt.seq })
}
