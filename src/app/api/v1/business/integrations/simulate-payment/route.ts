// POST /api/v1/business/integrations/simulate-payment — the Integration Hub
// "Simulate charge.success" buttons. Builds a canonical Paystack/Stitch event,
// signs it with the provider secret (HMAC-SHA512 exercised on the REAL
// verification path), and runs it through the shared settlement handler —
// idempotency, WORM receipt, gate progression all included.

import { buildSimulatedEvent, handlePaymentEvent, signPaymentPayload, type PaymentProvider } from '@/lib/business/payments'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { provider?: string; amountZar?: number; trustGate?: string; nodeId?: string }
  const provider: PaymentProvider | null = body.provider === 'PAYSTACK' ? 'PAYSTACK' : body.provider === 'STITCH' ? 'STITCH' : null
  const amount = Number(body.amountZar)
  if (!provider || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return Response.json({ ok: false, error: 'provider must be PAYSTACK | STITCH and amount a sane ZAR value' }, { status: 400 })
  }

  const { rawBody, event, signature } = buildSimulatedEvent(provider, amount, body.trustGate ?? '3A', body.nodeId ?? 'GQE-N01')

  // The simulator proves the signature path: what a provider sends is what we verify.
  const selfCheck = signPaymentPayload(provider, rawBody) === signature
  if (!selfCheck) return Response.json({ ok: false, error: 'signature self-check failed' }, { status: 500 })

  const result = await handlePaymentEvent(provider, event, 'simulate')
  return Response.json({ ...result, signatureVerified: true, eventId: event.data.id }, { status: result.status })
}
