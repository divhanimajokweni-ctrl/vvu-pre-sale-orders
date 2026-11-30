// POST /api/v1/business/nodes/[code]/consent — inline POPIA consent-basis edit
// (OPT_IN / EXISTING_CUSTOMER / NONE). Optimistic UI on save; PROFILE_UPDATED
// receipt follows.

import { db } from '@/lib/db'
import { appendReceipt } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

const BASES = ['OPT_IN', 'EXISTING_CUSTOMER', 'NONE'] as const

export async function POST(request: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params
  const body = await request.json().catch(() => ({})) as { consentBasis?: string }
  const basis = BASES.find((b) => b === body.consentBasis)
  if (!basis) return Response.json({ ok: false, error: 'consentBasis must be OPT_IN | EXISTING_CUSTOMER | NONE' }, { status: 400 })

  const node = await db.edgeNode.findUnique({ where: { code } })
  if (!node) return Response.json({ ok: false, error: `unknown node ${code}` }, { status: 404 })
  if (node.retired) return Response.json({ ok: false, error: `${code} is retired — consent immutable` }, { status: 409 })

  const receipt = await appendReceipt(RECEIPT_TYPES.PROFILE_UPDATED, {
    node: code,
    field: 'consentBasis',
    from: node.consentBasis,
    to: basis,
    lawful_basis_note: 'POPIA consent record — the previous value remains in the chain history',
  }, { actor: 'console operator' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — profile update fails closed' }, { status: 503 })

  await db.edgeNode.update({ where: { code }, data: { consentBasis: basis } })
  return Response.json({ ok: true, receiptSeq: receipt.seq })
}
