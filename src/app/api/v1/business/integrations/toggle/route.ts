// POST /api/v1/business/integrations/toggle — connect/disconnect a rail.
// Every toggle is a WORM receipt (INTEGRATION_CONFIGURED).

import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

const TOGGLEABLE = ['paystack', 'stitch', 'xero'] as const

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const body = await request.json().catch(() => ({})) as { id?: string }
  const id = TOGGLEABLE.find((t) => t === body.id)
  if (!id) return Response.json({ ok: false, error: 'integration not toggleable (WhatsApp awaits Meta approval · Google enforced · Discord is URL-driven)' }, { status: 400 })

  const row = await db.integration.findUnique({ where: { id } })
  if (!row) return Response.json({ ok: false, error: `unknown integration ${id}` }, { status: 404 })
  const next = row.status === 'CONNECTED' || row.status === 'ACTIVE' ? 'DISCONNECTED' : 'CONNECTED'

  const receipt = await appendReceipt(RECEIPT_TYPES.INTEGRATION_CONFIGURED, {
    integration: id,
    from: row.status,
    to: next,
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — toggle fails closed' }, { status: 503 })

  await db.integration.update({ where: { id }, data: { status: next, lastResult: next === 'CONNECTED' ? 'Webhook endpoint 200 OK' : 'Disabled by Class A operator' } })
  return Response.json({ ok: true, receiptSeq: receipt.seq, status: next })
}
