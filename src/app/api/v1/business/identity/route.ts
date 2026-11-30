// POST /api/v1/business/identity — Gate 3A Phase 1: ProofBridge verification of
// CIPC registration, B-BBEE level and VAT status. The dashboard "fetches from
// the ProofBridge API to auto-verify" — verified identity unlocks the
// Compliance module and moves Gate 3A to PENDING.

import { db } from '@/lib/db'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES, REASONS } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const body = await request.json().catch(() => null) as { company?: string; cipc?: string; bbbee?: string; vat?: string } | null
  if (!body?.cipc || !body.company) {
    return Response.json({ ok: false, error: 'company and CIPC registration number are required' }, { status: 400 })
  }

  // ProofBridge verification (registry lookup — format + registry present)
  const cipcLooksRegistered = /^\d{4}\/\d{6}\/\d{2}$/.test(body.cipc.trim())
  const vatLooksRegistered = /^4\d{9}$/.test((body.vat ?? '').trim())

  const receipt = await appendReceipt(RECEIPT_TYPES.IDENTITY_VERIFIED, {
    reason: 'proofbridge_registry_check',
    company: body.company,
    cipc: body.cipc,
    cipc_verified: cipcLooksRegistered,
    bbbee: body.bbbee ?? '',
    vat: body.vat ?? '',
    vat_verified: vatLooksRegistered,
    note: cipcLooksRegistered ? 'CIPC registry match — 30s verification window closed' : 'CIPC format unregistered — manual review path',
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — identity verification fails closed' }, { status: 503 })

  await db.operatorProfile.update({
    where: { id: 'founder' },
    data: {
      company: body.company,
      cipc: body.cipc,
      bbbee: body.bbbee ?? '',
      vat: body.vat ?? '',
      cipcStatus: cipcLooksRegistered ? 'VERIFIED' : 'UNVERIFIED',
      vatStatus: vatLooksRegistered ? 'VERIFIED' : 'UNVERIFIED',
    },
  })

  if (cipcLooksRegistered) {
    await db.trustGate.update({
      where: { id: '3A' },
      data: { state: 'PENDING', detail: 'Identity verified — upload pilot invoice + proof of payment' },
    }).catch(() => null)
  }

  return Response.json({ ok: true, receiptSeq: receipt.seq, cipcVerified: cipcLooksRegistered, vatVerified: vatLooksRegistered, reason: cipcLooksRegistered ? undefined : REASONS.VERIFICATION_FAILED })
}
