// POST /api/v1/business/nodes — Gate 3C: provision a Gqeberha corridor edge node
// (physical or engine-simulated). Creates the registry row, registers the live
// telemetry runtime with the engine, and appends NODE_PROVISIONED to the WORM.

import { db } from '@/lib/db'
import { engineFetch } from '@/lib/kariega/server'
import { appendReceipt, ensureBusinessSeed } from '@/lib/business/server'
import { RECEIPT_TYPES, TRUST_GATES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

const PILOT_SITES = ['VSL Manufacturing (Primary)', 'KANU Commercial Body Construction (Secondary)', 'SEW-EURODRIVE (Tertiary)']

export async function POST(request: Request) {
  await ensureBusinessSeed()
  const body = await request.json().catch(() => ({})) as { site?: string; simulated?: boolean }

  const existing = await db.edgeNode.findMany({ where: { retired: false } })
  if (existing.length >= 6) {
    return Response.json({ ok: false, error: 'corridor pilot scope is 6 nodes — retire one before provisioning more' }, { status: 409 })
  }
  const code = `GQE-N${String(existing.length + 1).padStart(2, '0')}`
  const site = body.site && PILOT_SITES.some((s) => s.startsWith(body.site!)) ? body.site : PILOT_SITES[existing.length % PILOT_SITES.length]

  const receipt = await appendReceipt(RECEIPT_TYPES.NODE_PROVISIONED, {
    node: code,
    site,
    telemetry: 'engine-simulated APU thermal + current (SIM-tagged wire)',
    steady_since: new Date().toISOString(),
    soak_target_hours: TRUST_GATES.GATE_3C.hours,
  }, { actor: 'founder (Class A)', sim: true })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — provisioning fails closed' }, { status: 503 })

  const node = await db.edgeNode.create({
    data: { code, name: `${site.split(' (')[0]} edge unit`, site, status: 'STEADY_STATE', receiptSeq: receipt.seq },
  })
  await engineFetch('/business/register', { method: 'POST', body: JSON.stringify({ nodes: [{ code, site }] }) })

  const gate = await db.trustGate.findUnique({ where: { id: '3C' } })
  if (gate && gate.state === 'LOCKED') {
    await db.trustGate.update({ where: { id: '3C' }, data: { state: 'PENDING', detail: `1/3+ nodes STEADY — soak clock running (72.0h)` } })
  }

  return Response.json({ ok: true, receiptSeq: receipt.seq, node })
}
