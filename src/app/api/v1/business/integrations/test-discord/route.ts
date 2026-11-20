// POST /api/v1/business/integrations/test-discord — outbound webhook POST to
// the configured Discord channel (#kariega-devops). Real attempt, real
// timeout, honest result — a deleted channel surfaces a red alert, and the
// attempt is WORM-receipted (ALERT_DISPATCHED) either way.

import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST() {
  await ensureBusinessSeed()
  const row = await db.integration.findUnique({ where: { id: 'discord' } })
  const url = (JSON.parse(row?.config || '{}') as { webhookUrl?: string }).webhookUrl
  if (!url) {
    await db.integration.update({ where: { id: 'discord' }, data: { lastResult: 'No webhook URL configured — save one first' } })
    return Response.json({ ok: false, error: 'No webhook URL configured — save one first' }, { status: 400 })
  }

  const embed = {
    username: 'Kariega Sentinel',
    embeds: [{
      title: 'MLOps Pipeline Health — Command Center',
      color: 0xf59e0b,
      fields: [
        { name: 'Model', value: 'yolov8n-surveillance', inline: true },
        { name: 'Estate', value: 'Gqeberha corridor (SIM-tagged)', inline: true },
      ],
      footer: { text: `WORM test dispatch · Kariega C2` },
    }],
  }

  let ok = false
  let detail = ''
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(embed),
      signal: AbortSignal.timeout(5000),
    })
    ok = res.ok
    detail = `HTTP ${res.status} ${res.statusText}`
  } catch (err) {
    ok = false
    detail = err instanceof Error ? err.message : 'network unreachable'
  }

  const receipt = await appendReceipt(RECEIPT_TYPES.ALERT_DISPATCHED, {
    channel: 'discord',
    result: ok ? 'DELIVERED' : 'FAILED',
    detail,
    note: ok ? 'test message dispatched to #kariega-devops' : 'webhook failed — update the URL',
  }, { actor: 'founder (Class A)' })

  await db.integration.update({
    where: { id: 'discord' },
    data: { lastResult: ok ? `Test sent OK (${detail}) — receipt #${receipt?.seq ?? '—'}` : `FAILED — ${detail}. Update the URL.` },
  })

  return Response.json({ ok, detail }, { status: 200 })
}
