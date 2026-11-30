// ============================================================================
// KARIEGA · Financial rails — Paystack / Stitch webhook contract
//   1. Security: HMAC-SHA512 over the raw body with the provider secret
//   2. Idempotency: event_id checked against the PaymentEvent ledger — a
//      replayed webhook never double-counts MRR
//   3. State change: PAYMENT_SUCCESS receipt → Trust Gate progression
// The simulate endpoint signs a canonical event and runs it through the SAME
// handler (signature verification exercised on the real path).
// ============================================================================

import { createHmac, randomUUID } from 'node:crypto'
import { db } from '@/lib/db'
import { appendReceipt } from './server'
import { RECEIPT_TYPES, REASONS, BUSINESS_THRESHOLDS } from '@/lib/kariega/vocabulary'
import type { PaymentWebhookEvent } from './types'

export type PaymentProvider = 'PAYSTACK' | 'STITCH'

export const PROVIDER_SECRETS: Record<PaymentProvider, string> = {
  PAYSTACK: process.env.PAYSTACK_SECRET_KEY ?? 'sk_kariega_dev_paystack',
  STITCH: process.env.STITCH_SECRET_KEY ?? 'sk_kariega_dev_stitch',
}

export const PROVIDER_SIGNATURE_HEADER: Record<PaymentProvider, string> = {
  PAYSTACK: 'x-paystack-signature',
  STITCH: 'x-stitch-signature',
}

export function signPaymentPayload(provider: PaymentProvider, rawBody: string): string {
  return createHmac('sha512', PROVIDER_SECRETS[provider]).update(rawBody, 'utf8').digest('hex')
}

export interface PaymentResult {
  status: number
  ok: boolean
  duplicate?: boolean
  receiptSeq?: number
  error?: string
}

/** The single settlement path — used by the live webhook route AND the simulator. */
export async function handlePaymentEvent(provider: PaymentProvider, event: PaymentWebhookEvent, via: 'webhook' | 'simulate'): Promise<PaymentResult> {
  if (!event?.event || !event?.data?.id || typeof event?.data?.amount !== 'number' || event.data.amount <= 0) {
    return { status: 400, ok: false, error: 'malformed payment payload' }
  }

  // 2 · idempotency — replayed webhooks never double-count
  const existing = await db.paymentEvent.findUnique({ where: { eventId: event.data.id } }).catch(() => null)
  if (existing) {
    await appendReceipt(RECEIPT_TYPES.PAYMENT_SUCCESS, {
      reason: REASONS.DUPLICATE_SUPPRESSED,
      provider,
      event_id: event.data.id,
      original_seq: existing.receiptSeq ?? null,
      note: 'idempotent replay suppressed — MRR unchanged',
    }, { sim: via === 'simulate', source: `${provider.toLowerCase()}-webhook` }).catch(() => null)
    return { status: 200, ok: true, duplicate: true, receiptSeq: existing.receiptSeq ?? undefined }
  }

  // normalize: Paystack posts cents; Stitch posts rand
  const amountZar = provider === 'PAYSTACK' ? event.data.amount / 100 : event.data.amount

  // 3 · durable ledger row + MRR + optional node attribution
  const node = event.data.metadata?.node_id
  const receipt = await appendReceipt(RECEIPT_TYPES.PAYMENT_SUCCESS, {
    reason: 'charge.success',
    provider,
    event_id: event.data.id,
    amount_zar: Number(amountZar.toFixed(2)),
    currency: 'ZAR',
    trust_gate: event.data.metadata?.trust_gate ?? null,
    node_id: node ?? null,
    customer_email: event.data.customer?.email ?? null,
    via,
  }, { sim: via === 'simulate', source: `${provider.toLowerCase()}-webhook` })
  if (!receipt) return { status: 503, ok: false, error: 'WORM chain unreachable — settlement fails closed, provider will retry' }

  const created = await db.paymentEvent.create({
    data: {
      provider,
      eventId: event.data.id,
      amount: amountZar,
      trustGate: event.data.metadata?.trust_gate ?? '',
      nodeId: node ?? null,
      receiptSeq: receipt.seq,
    },
  }).catch(() => null)
  if (!created) return { status: 500, ok: false, error: 'ledger write failed' }

  const profile = await db.operatorProfile.findUnique({ where: { id: 'founder' } })
  if (profile) {
    await db.operatorProfile.update({ where: { id: 'founder' }, data: { mrrTotal: profile.mrrTotal + amountZar } })
  }
  if (node) {
    const n = await db.edgeNode.findUnique({ where: { code: node } })
    if (n) await db.edgeNode.update({ where: { code: node }, data: { mrr: n.mrr + amountZar } })
  }

  // 4 · Trust Gate logic — first settled R5k certifies 3A
  const gate = event.data.metadata?.trust_gate ?? ''
  if (gate === '3A' && amountZar >= BUSINESS_THRESHOLDS.FIRST_INVOICE_ZAR) {
    const g = await db.trustGate.findUnique({ where: { id: '3A' } })
    if (g && g.state !== 'CERTIFIED') {
      await db.trustGate.update({ where: { id: '3A' }, data: { state: 'CERTIFIED', progress: 1, detail: `First ${'R'}5,000 settled (receipt #${receipt.seq}) — Gate 3A CERTIFIED` } })
    }
  }

  return { status: 200, ok: true, receiptSeq: receipt.seq }
}

/** Canonical simulated event (the Integration Hub "Simulate" buttons). */
export function buildSimulatedEvent(provider: PaymentProvider, amountZar: number, trustGate?: string, nodeId?: string): { rawBody: string; event: PaymentWebhookEvent; signature: string } {
  const id = `${provider === 'PAYSTACK' ? 'pay' : 'stx'}_${randomUUID().replace(/-/g, '').slice(0, 12)}`
  const event: PaymentWebhookEvent = {
    event: 'charge.success',
    data: {
      id,
      amount: provider === 'PAYSTACK' ? Math.round(amountZar * 100) : amountZar, // cents vs rand — per provider contract
      currency: 'ZAR',
      customer: { email: 'ops@buffelsdraai.coop' },
      metadata: { trust_gate: trustGate ?? '3A', node_id: nodeId ?? 'GQE-N01' },
    },
  }
  const rawBody = JSON.stringify(event)
  return { rawBody, event, signature: signPaymentPayload(provider, rawBody) }
}
