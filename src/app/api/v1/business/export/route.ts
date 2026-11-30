// POST /api/v1/business/export — "Export CSV to WORM": generates the CSV of the
// selected (or all) rows, appends an EXPORT_RECEIPT with the content SHA-256,
// and returns the CSV for download. The export itself is evidence.

import { createHash } from 'node:crypto'
import { db } from '@/lib/db'
import { appendReceipt } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { codes?: string[] }
  const codes = (body.codes ?? []).filter((c) => typeof c === 'string')
  const nodes = codes.length
    ? await db.edgeNode.findMany({ where: { code: { in: codes } }, orderBy: { code: 'asc' } })
    : await db.edgeNode.findMany({ orderBy: { code: 'asc' } })
  if (!nodes.length) return Response.json({ ok: false, error: 'no rows to export' }, { status: 404 })

  const header = 'record,node,site,fsm_status,consent_basis,mrr_zar,steady_hours,apu_temp_live,provision_receipt_seq'
  const rows = nodes.map((n) => {
    const hours = ((Date.now() - n.steadySince.getTime()) / 3_600_000 + n.warpHours).toFixed(1)
    return `${n.code},"${n.name}","${n.site}",${n.status},${n.consentBasis},${n.mrr.toFixed(2)},${hours},(wire),${n.receiptSeq ?? ''}`
  })
  const csv = [header, ...rows].join('\n')
  const sha256 = createHash('sha256').update(csv).digest('hex')

  const receipt = await appendReceipt(RECEIPT_TYPES.EXPORT_RECEIPT, {
    rows: nodes.length,
    columns: header.split(',').length,
    content_sha256: sha256,
    note: 'CSV snapshot exported — content-addressed for independent re-derivation',
  }, { actor: 'console operator' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — export fails closed' }, { status: 503 })

  return Response.json({ ok: true, receiptSeq: receipt.seq, csv, sha256, rows: nodes.length })
}
