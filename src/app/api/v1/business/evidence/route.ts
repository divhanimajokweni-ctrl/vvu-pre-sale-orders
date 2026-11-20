// POST /api/v1/business/evidence — Gate 3A Phase 2: drag-and-drop upload of
// the Pilot Invoice + Proof of Payment. Each file is SHA-256 hashed and its
// hash committed to the WORM trail (INVOICE_VERIFIED) — the evidence is
// content-addressed, never stored raw, never deletable.

import { createHash } from 'node:crypto'
import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const form = await request.formData().catch(() => null)
  if (!form) return Response.json({ ok: false, error: 'multipart/form-data expected' }, { status: 400 })

  const files = form.getAll('files').filter((f): f is File => f instanceof File)
  if (!files.length) return Response.json({ ok: false, error: 'at least one evidence file (pilot invoice / proof of payment) is required' }, { status: 400 })

  const hashed = await Promise.all(files.slice(0, 6).map(async (f) => {
    const buf = Buffer.from(await f.arrayBuffer())
    return { name: f.name, size: f.size, type: f.type || 'application/octet-stream', sha256: createHash('sha256').update(buf).digest('hex') }
  }))

  const receipt = await appendReceipt(RECEIPT_TYPES.INVOICE_VERIFIED, {
    reason: 'pilot_evidence_uploaded',
    files: hashed,
    note: 'evidence committed by content hash — Gate 3A awaiting settlement webhook',
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — evidence upload fails closed' }, { status: 503 })

  await db.trustGate.update({
    where: { id: '3A' },
    data: { state: 'PENDING', detail: 'Evidence on trail — awaiting settlement (Paystack/Stitch webhook)' },
  }).catch(() => null)

  return Response.json({ ok: true, receiptSeq: receipt.seq, files: hashed })
}
