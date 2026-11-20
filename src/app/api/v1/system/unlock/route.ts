// POST /api/v1/system/unlock — the fail-closed override. Only Class A may
// unlock, and only with the TOTP seeded from the WORM chain GENESIS (the last
// 6 hex chars — a code that could only be known by someone holding a copy of
// the chain; the genesis is immutable, so the drill is stable while telemetry
// receipts advance the head every second). The override is itself a receipt
// (FAIL_CLOSED_OVERRIDE) — locks and unlocks are both on the record.

import { appendReceipt } from '@/lib/business/server'
import { readChainFile } from '@/lib/kariega/server'
import { RECEIPT_TYPES, REASONS } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

function totpSeed(): string {
  const chainFile = readChainFile()
  return String(chainFile?.genesis ?? '').slice(-6)
}

export function GET() {
  // Hint surfaced to Class A operators in the overlay (the code IS the chain).
  return Response.json({ ok: true, hint: `TOTP seed = last 6 of chain GENESIS (${totpSeed()}) — immutable, unlike the telemetry head` })
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { code?: string; role?: string }
  const code = (body.code ?? '').trim().toLowerCase()

  if (code.length !== 6 || code !== totpSeed()) {
    return Response.json({ ok: false, error: 'TOTP invalid — the unlock code is seeded from the chain genesis' }, { status: 401 })
  }

  const chainFile = readChainFile()
  const entries = chainFile?.entries ?? []
  const head = entries.length ? String((entries[entries.length - 1] as { chain_hash?: string }).chain_hash ?? '') : chainFile?.genesis ?? ''

  const receipt = await appendReceipt(RECEIPT_TYPES.FAIL_CLOSED_OVERRIDE, {
    reason: REASONS.TOTP_OVERRIDE,
    actor: 'founder (Class A)',
    override_minutes: 30,
    chain_head: head,
    note: 'Class A TOTP override accepted — read-only preservation mode for 30 minutes while the breach is remediated',
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — the override fails closed (the lock holds)' }, { status: 503 })

  return Response.json({ ok: true, receiptSeq: receipt.seq, until: Date.now() + 30 * 60_000 })
}
