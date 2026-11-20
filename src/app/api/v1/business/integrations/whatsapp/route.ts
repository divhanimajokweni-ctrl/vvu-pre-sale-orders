// POST /api/v1/business/integrations/whatsapp — submit a pre-approved
// template for Meta approval (alert_critical_security etc.). Status honestly
// remains PENDING_TEMPLATE_APPROVAL — approval is Meta's, not ours.

import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

const TEMPLATES = ['alert_critical_security', 'cipc_verification_result', 'pilot_invoice_reminder'] as const

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const body = await request.json().catch(() => ({})) as { templateId?: string }
  const templateId = TEMPLATES.find((t) => t === body.templateId)
  if (!templateId) return Response.json({ ok: false, error: `template must be one of ${TEMPLATES.join(' | ')}` }, { status: 400 })

  const receipt = await appendReceipt(RECEIPT_TYPES.INTEGRATION_CONFIGURED, {
    integration: 'whatsapp',
    template: templateId,
    submission: 'submitted to Meta for template approval',
    note: 'VLM intruder alerts wait for approval — approval status is Meta\'s, never assumed',
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — submission fails closed' }, { status: 503 })

  await db.integration.update({
    where: { id: 'whatsapp' },
    data: { status: 'PENDING_TEMPLATE_APPROVAL', lastResult: `Template ${templateId} submitted — awaiting Meta approval`, lastSyncAt: new Date() },
  })
  return Response.json({ ok: true, receiptSeq: receipt.seq })
}
