// POST /api/v1/business/integrations/discord — save the outbound webhook URL
// (Class A). Stored in integration config; the URL is validated https.

import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const body = await request.json().catch(() => ({})) as { url?: string }
  const url = (body.url ?? '').trim()
  if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(url)) {
    return Response.json({ ok: false, error: 'a valid https Discord webhook URL is required' }, { status: 400 })
  }

  const receipt = await appendReceipt(RECEIPT_TYPES.INTEGRATION_CONFIGURED, {
    integration: 'discord',
    webhook_url_masked: `${url.slice(0, 42)}…${url.slice(-6)}`,
    from: 'DISCONNECTED',
    to: 'CONNECTED',
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — URL save fails closed' }, { status: 503 })

  await db.integration.update({
    where: { id: 'discord' },
    data: { status: 'CONNECTED', config: JSON.stringify({ webhookUrl: url }), lastResult: 'Webhook URL saved — run TEST MESSAGE' },
  })
  return Response.json({ ok: true, receiptSeq: receipt.seq })
}
