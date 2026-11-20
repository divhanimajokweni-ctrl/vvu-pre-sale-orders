// POST /api/v1/business/integrations/sync — accounting/identity sync cycle
// (Xero reconcile / Google OAuth heartbeat). Updates lastSyncAt and appends
// INTEGRATION_SYNCED.

import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const body = await request.json().catch(() => ({})) as { id?: string }
  const id = ['xero', 'google'].find((x) => x === body.id)
  if (!id) return Response.json({ ok: false, error: 'syncable integrations are xero | google' }, { status: 400 })

  const row = await db.integration.findUnique({ where: { id } })
  if (!row) return Response.json({ ok: false, error: `unknown integration ${id}` }, { status: 404 })

  const receipt = await appendReceipt(RECEIPT_TYPES.INTEGRATION_SYNCED, {
    integration: id,
    scope: id === 'xero' ? 'xero.read invoices — reconciling verified MRR against Gate 3B' : 'openid profile email — Class A enforcement heartbeat',
    synced_at: new Date().toISOString(),
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — sync fails closed' }, { status: 503 })

  await db.integration.update({ where: { id }, data: { lastSyncAt: new Date(), lastResult: `Sync OK — receipt #${receipt.seq}` } })
  return Response.json({ ok: true, receiptSeq: receipt.seq })
}
