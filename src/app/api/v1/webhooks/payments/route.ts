// POST /api/v1/webhooks/payments — the inbound financial rail.
//   1 · SECURITY   : HMAC-SHA512 over the raw body with the provider secret
//                    (x-paystack-signature / x-stitch-signature) — 401 otherwise
//   2 · IDEMPOTENCY: event_id checked against the PaymentEvent ledger — a
//                    replayed webhook never double-counts MRR
//   3 · STATE      : PAYMENT_SUCCESS receipt → Trust Gate 3A/3B progression
// Providers retry on non-2xx: a 503 from a dead WORM chain is the correct
// fail-closed behavior (settlement pauses, nothing is lost).

import { handlePaymentEvent, PROVIDER_SIGNATURE_HEADER, signPaymentPayload, type PaymentProvider } from '@/lib/business/payments'
import type { PaymentWebhookEvent } from '@/lib/business/types'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const rawBody = await request.text()

  const provider: PaymentProvider | null =
    request.headers.has(PROVIDER_SIGNATURE_HEADER.PAYSTACK) ? 'PAYSTACK'
      : request.headers.has(PROVIDER_SIGNATURE_HEADER.STITCH) ? 'STITCH'
        : null
  if (!provider) {
    return Response.json({ ok: false, error: 'missing provider signature header' }, { status: 401 })
  }

  // 1 · HMAC-SHA512 verification over the RAW body (byte-exact — never re-serialize)
  const provided = (request.headers.get(PROVIDER_SIGNATURE_HEADER[provider]) ?? '').toLowerCase()
  const expected = signPaymentPayload(provider, rawBody)
  if (provided.length !== expected.length || provided !== expected) {
    return Response.json({ ok: false, error: 'invalid HMAC-SHA512 signature' }, { status: 401 })
  }

  let event: PaymentWebhookEvent
  try {
    event = JSON.parse(rawBody) as PaymentWebhookEvent
  } catch {
    return Response.json({ ok: false, error: 'malformed JSON body' }, { status: 400 })
  }

  const result = await handlePaymentEvent(provider, event, 'webhook')
  return Response.json(result, { status: result.status })
}
