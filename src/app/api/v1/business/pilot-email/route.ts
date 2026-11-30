// POST /api/v1/business/pilot-email — bulk outreach from the grid's row
// selection ("Send Pilot Email to Selected"). Appends PILOT_EMAIL_SENT with
// the recipient set; consent basis is the POPIA precondition recorded per node.

import { db } from '@/lib/db'
import { appendReceipt } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { codes?: string[] }
  const codes = (body.codes ?? []).filter((c) => typeof c === 'string').slice(0, 12)
  if (!codes.length) return Response.json({ ok: false, error: 'no recipients selected' }, { status: 400 })

  const nodes = await db.edgeNode.findMany({ where: { code: { in: codes } } })
  if (!nodes.length) return Response.json({ ok: false, error: 'no matching nodes' }, { status: 404 })

  const consentSnapshot = nodes.map((n) => ({ node: n.code, basis: n.consentBasis }))
  const receipt = await appendReceipt(RECEIPT_TYPES.PILOT_EMAIL_SENT, {
    recipients: consentSnapshot,
    template: 'pilot_introduction_v1',
    popia_note: 'outreach recorded against each node consent basis — NONE requires lawful-basis review before dispatch',
  }, { actor: 'console operator' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — outreach fails closed' }, { status: 503 })

  return Response.json({ ok: true, receiptSeq: receipt.seq, sent: consentSnapshot.length })
}
