// POST /api/v1/business/spatial-twin — Day-0 CTA: "Upload CAD or connect
// OpenFreeMap to initialize Spatial Twin." Commits the initialization receipt
// (the twin source + bounds) and flips the profile flag.

import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const body = await request.json().catch(() => ({})) as { source?: string }
  const source = body.source === 'openfreemap' ? 'OpenFreeMap tiles' : body.source === 'cad' ? 'CAD import (DXF/DWG)' : 'OpenFreeMap tiles'

  const receipt = await appendReceipt(RECEIPT_TYPES.SPATIAL_TWIN_INITIALIZED, {
    source,
    corridor: 'Gqeberha Automotive & Industrial Corridor',
    pilot_sites: ['VSL Manufacturing', 'KANU Commercial Body Construction', 'SEW-EURODRIVE'],
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — twin init fails closed' }, { status: 503 })

  await db.operatorProfile.update({ where: { id: 'founder' }, data: { spatialTwin: true } })
  return Response.json({ ok: true, receiptSeq: receipt.seq, source })
}
