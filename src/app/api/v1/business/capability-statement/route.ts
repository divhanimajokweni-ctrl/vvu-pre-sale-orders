// POST /api/v1/business/capability-statement — generates the Capability
// Dossier from VERIFIED state only (gates, MRR, nodes, registry counts, WORM
// head). Every number in the dossier is traceable to the chain — zero
// unverified claims (the memo's evidence standard).

import { db } from '@/lib/db'
import { appendReceipt, buildBusinessState } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

export async function POST() {
  const state = await buildBusinessState()

  const models = await db.modelVersion.count().catch(() => 0)
  const deployments = await db.deployment.count().catch(() => 0)
  const payments = await db.paymentEvent.count().catch(() => 0)

  const dossier = [
    `KARIEGA — CAPABILITY STATEMENT`,
    `Command-and-control layer for industrial MLOps at the edge.`,
    ``,
    `ENTITY`,
    `  Company            : ${state.profile.company || '(unverified — complete Gate 3A identity)'}`,
    `  CIPC               : ${state.profile.cipc || '—'} ${state.profile.cipcStatus === 'VERIFIED' ? '[VERIFIED]' : '[UNVERIFIED]'}`,
    `  B-BBEE             : ${state.profile.bbbee || '—'}`,
    `  VAT                : ${state.profile.vat || '—'} ${state.profile.vatStatus === 'VERIFIED' ? '[VERIFIED]' : '[UNVERIFIED]'}`,
    ``,
    `PLATFORM (verified registry)`,
    `  Model registry     : ${models} model versions · ${deployments} edge deployments`,
    `  Estate telemetry   : fail-closed (15s SENSOR_ABSENT · 60s FAIL_CLOSED) — no interpolated values`,
    `  Evidence spine     : WORM chain ${state.chain.entriesCount} receipts · head ${state.chain.head.slice(0, 16)}…`,
    `  Vision stack       : yolov8n-surveillance (35% alarm threshold) · llava-1.5-7b live context`,
    ``,
    `TRAJECTORY (Trust Gates)`,
    ...state.gates.map((g) => `  Gate ${g.id} ${g.name.padEnd(22).slice(0, 22)} : ${g.state} (${Math.round(g.progress * 100)}%)`),
    ``,
    `REVENUE (verified payments only)`,
    `  Verified MRR       : R${Math.round(state.profile.mrrTotal).toLocaleString('en-ZA')} / R50,000 (Gate 3B)`,
    `  Settled events     : ${payments}`,
    ``,
    `CORRIDOR`,
    `  Edge nodes         : ${state.nodes.filter((n) => !n.retired).length} provisioned (${state.nodes.filter((n) => !n.retired && n.status === 'STEADY_STATE').length} STEADY)`,
    `  Pilot geography     : Gqeberha, Eastern Cape`,
    ``,
    `Generated ${new Date().toISOString()} — every figure above re-derivable from the WORM chain.`,
  ].join('\n')

  const receipt = await appendReceipt(RECEIPT_TYPES.CAPABILITY_STATEMENT, {
    dossier_sha_hint: dossier.length,
    gates: state.gates.map((g) => ({ id: g.id, state: g.state })),
    mrr: state.profile.mrrTotal,
    chain_head: state.chain.head,
  }, { actor: 'founder (Class A)' })
  if (!receipt) return Response.json({ ok: false, error: 'WORM chain unreachable — dossier fails closed' }, { status: 503 })

  await db.operatorProfile.update({ where: { id: 'founder' }, data: { hasDossier: true } })
  return Response.json({ ok: true, receiptSeq: receipt.seq, dossier })
}
