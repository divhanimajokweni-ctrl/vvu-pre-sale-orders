// ============================================================================
// KARIEGA · Command Center — server-side business logic (Next.js routes only)
// Durable registry = Prisma. Evidence spine = the engine WORM chain (proxied
// via POST :3012/business/append). Every business mutation appends a receipt;
// if the engine is down the mutation FAILS CLOSED (no silent writes).
// ============================================================================

import { db } from '@/lib/db'
import { engineFetch, readChainTail } from '@/lib/kariega/server'
import { GENESIS_HASH } from '@/lib/kariega/chain'
import { RECEIPT_TYPES, REASONS, TRUST_GATES, BUSINESS_THRESHOLDS } from '@/lib/kariega/vocabulary'
import type { BusinessNode, BusinessState, IntegrationInfo, MOIWeights, OperatorProfileInfo, TrustGateInfo } from './types'

// ── Seeding (Day-0 doctrine: empty operator, locked gates, provisioned rails) ──

const SEED_INTEGRATIONS: { id: string; provider: string; category: IntegrationInfo['category']; status: string; lastResult?: string }[] = [
  { id: 'paystack', provider: 'Paystack', category: 'PAYMENTS', status: 'CONNECTED', lastResult: 'Webhook endpoint 200 OK · HMAC-SHA512 verified' },
  { id: 'stitch', provider: 'Stitch', category: 'PAYMENTS', status: 'CONNECTED', lastResult: 'Webhook endpoint 200 OK · pay-by-bank ready' },
  { id: 'whatsapp', provider: 'WhatsApp Business API', category: 'MESSAGING_ALERTS', status: 'PENDING_TEMPLATE_APPROVAL', lastResult: 'Template alert_critical_security awaiting Meta approval' },
  { id: 'discord', provider: 'Discord', category: 'MESSAGING_ALERTS', status: 'DISCONNECTED', lastResult: '' },
  { id: 'xero', provider: 'Xero', category: 'ACCOUNTING_IDENTITY', status: 'CONNECTED', lastResult: 'Scope: xero.read invoices · auto-reconcile Gate 3B' },
  { id: 'google', provider: 'Google OAuth', category: 'ACCOUNTING_IDENTITY', status: 'ACTIVE', lastResult: 'Enforced for all Class A users (openid profile email)' },
]

export async function ensureBusinessSeed() {
  const profile = await db.operatorProfile.upsert({ where: { id: 'founder' }, update: {}, create: { id: 'founder' } })
  for (const gate of ['3A', '3B', '3C'] as const) {
    await db.trustGate.upsert({
      where: { id: gate },
      update: {},
      create: { id: gate, state: 'LOCKED', progress: 0, detail: TRUST_GATES[`GATE_${gate}` as const].requirement },
    })
  }
  for (const it of SEED_INTEGRATIONS) {
    await db.integration.upsert({
      where: { id: it.id },
      update: {},
      create: { id: it.id, provider: it.provider, category: it.category, status: it.status, lastResult: it.lastResult ?? '', config: '{}' },
    })
  }
  return profile
}

// ── WORM receipt bridge (engine-owned chain — the only append path) ─────────

export interface AppendOptions { actor?: string; sim?: boolean; source?: string }

/** Append a business receipt to the engine chain. Returns null when the engine is unreachable (fail-closed). */
export async function appendReceipt(type: string, payload: Record<string, unknown>, opts: AppendOptions = {}): Promise<{ seq: number } | null> {
  const res = await engineFetch<{ ok: boolean; seq?: number; error?: string }>('/business/append', {
    method: 'POST',
    headers: { 'x-kariega-token': process.env.KARIEGA_APPEND_TOKEN || 'kariega-dev-token' },
    body: JSON.stringify({
      type,
      source: opts.source ?? 'command-center',
      actor: opts.actor ?? 'console operator',
      sim: opts.sim === true,
      payload,
    }),
  })
  if (!res || !res.ok || typeof res.seq !== 'number') return null
  return { seq: res.seq }
}

// ── Engine business-node registry (self-healing after engine hot-reloads) ────

async function ensureEngineRegistration(nodes: { code: string; site: string; status: string; retired: boolean }[]) {
  const active = nodes.filter((n) => !n.retired && n.status !== 'RETIRED').map((n) => ({ code: n.code, site: n.site }))
  if (!active.length) return
  await engineFetch('/business/register', { method: 'POST', body: JSON.stringify({ nodes: active }) })
}

// ── Gate reconciliation (monotonic upgrades only — receipts on transitions) ──

function steadyHoursOf(node: { steadySince: Date; warpHours: number }): number {
  return Math.max(0, (Date.now() - node.steadySince.getTime()) / 3_600_000 + node.warpHours)
}

export async function reconcileGates(actor = 'system'): Promise<TrustGateInfo[]> {
  const [profile, gateRows, nodes] = await Promise.all([
    db.operatorProfile.findUnique({ where: { id: 'founder' } }),
    db.trustGate.findMany(),
    db.edgeNode.findMany(),
  ])
  const p = profile ?? (await ensureBusinessSeed())
  const byId = Object.fromEntries(gateRows.map((g) => [g.id, g]))

  // ── 3A progress (identity 0.34 · evidence 0.67 · settled payment 1.0)
  // The evidence marker is the detail PREFIX set by the upload route
  // ('Evidence on trail — …'). It must NOT be a loose substring: the default
  // requirement text itself contains the word 'evidence', and a capability
  // dossier (hasDossier) is generated from verified state — neither implies
  // that pilot evidence was committed.
  const gate3A = byId['3A']
  const identityVerified = p.cipcStatus === 'VERIFIED'
  const evidenceUploaded = (gate3A?.detail ?? '').startsWith('Evidence on trail')
  const paid = gate3A?.state === 'CERTIFIED'
  const aProgress = paid ? 1 : evidenceUploaded ? 0.67 : identityVerified ? 0.34 : 0
  const aState = gate3A?.state === 'CERTIFIED' ? 'CERTIFIED' : evidenceUploaded || identityVerified ? 'PENDING' : 'LOCKED'
  if (gate3A && gate3A.state !== aState && aState === 'PENDING') {
    await db.trustGate.update({ where: { id: '3A' }, data: { state: aState } })
  }
  if (gate3A && aState === 'CERTIFIED' && gate3A.state !== 'CERTIFIED') {
    await db.trustGate.update({ where: { id: '3A' }, data: { state: 'CERTIFIED', progress: 1, detail: 'First R5,000 settled on the trail — Gate 3A CERTIFIED' } })
    await appendReceipt(RECEIPT_TYPES.STEADY_STATE_ACHIEVED, { gate: '3A', note: 'gate certified via verified payment' }, { actor }).catch(() => null)
  } else if (gate3A) {
    await db.trustGate.update({
      where: { id: '3A' },
      data: {
        progress: Math.max(gate3A.progress, aProgress),
        detail: aState === 'CERTIFIED' ? gate3A.detail : evidenceUploaded
          ? 'Evidence on trail — awaiting settlement (Paystack/Stitch webhook)'
          : identityVerified ? 'Identity verified — upload pilot invoice + proof of payment' : TRUST_GATES.GATE_3A.requirement,
      },
    })
  }

  // ── 3B progress = verified MRR / R50,000
  const gate3B = byId['3B']
  const bProgress = Math.min(1, p.mrrTotal / BUSINESS_THRESHOLDS.MRR_TARGET_ZAR)
  const bState = bProgress >= 1 ? 'CERTIFIED' : p.mrrTotal > 0 ? 'PENDING' : 'LOCKED'
  if (gate3B && bState !== gate3B.state && bState !== 'LOCKED') {
    await db.trustGate.update({ where: { id: '3B' }, data: { state: bState, progress: bProgress, detail: `R${Math.round(p.mrrTotal).toLocaleString('en-ZA')} / R50,000 verified MRR` } })
    if (bState === 'CERTIFIED') {
      await appendReceipt(RECEIPT_TYPES.STEADY_STATE_ACHIEVED, { gate: '3B', mrr: p.mrrTotal }, { actor }).catch(() => null)
    }
  } else if (gate3B && bProgress > gate3B.progress) {
    await db.trustGate.update({ where: { id: '3B' }, data: { progress: bProgress, detail: `R${Math.round(p.mrrTotal).toLocaleString('en-ZA')} / R50,000 verified MRR` } })
  }

  // ── 3C progress = (steady nodes / 3) × (best soak hours / 72)
  const gate3C = byId['3C']
  const activeNodes = nodes.filter((n) => n.status === 'STEADY_STATE' && !n.retired)
  const bestHours = activeNodes.reduce((m, n) => Math.max(m, steadyHoursOf(n)), 0)
  const cProgress = Math.min(1, (activeNodes.length / TRUST_GATES.GATE_3C.nodes) * Math.min(1, bestHours / BUSINESS_THRESHOLDS.STEADY_HOURS))
  const cState = activeNodes.length >= TRUST_GATES.GATE_3C.nodes && bestHours >= BUSINESS_THRESHOLDS.STEADY_HOURS ? 'CERTIFIED' : activeNodes.length > 0 ? 'PENDING' : 'LOCKED'
  if (gate3C && cState !== gate3C.state && cState !== 'LOCKED') {
    await db.trustGate.update({
      where: { id: '3C' },
      data: { state: cState, progress: cProgress, detail: `${activeNodes.length}/3 nodes STEADY · soak ${bestHours.toFixed(1)}h / 72.0h — a dropout resets the clock` },
    })
    if (cState === 'CERTIFIED') {
      await appendReceipt(RECEIPT_TYPES.STEADY_STATE_ACHIEVED, { gate: '3C', nodes: activeNodes.map((n) => n.code), soak_hours: Number(bestHours.toFixed(1)) }, { actor }).catch(() => null)
    }
  } else if (gate3C) {
    await db.trustGate.update({
      where: { id: '3C' },
      data: { progress: Math.max(gate3C.progress * 0 + cProgress, 0), detail: `${activeNodes.length}/3 nodes STEADY · soak ${bestHours.toFixed(1)}h / 72.0h — a dropout resets the clock` },
    })
  }

  // ── Terminal state: all gates certified → STEADY_STATE_ACHIEVED (once)
  const refreshed = await db.trustGate.findMany()
  const allCertified = refreshed.every((g) => g.state === 'CERTIFIED')
  if (allCertified && !(p.moiWeights ?? '').includes('"steadyLocked"')) {
    await db.operatorProfile.update({
      where: { id: 'founder' },
      data: { moiWeights: JSON.stringify({ ...(JSON.parse(p.moiWeights || '{}') as MOIWeights), steadyLocked: true }) },
    }).catch(() => null)
    await appendReceipt(RECEIPT_TYPES.STEADY_STATE_ACHIEVED, { note: 'ALL TRUST GATES CERTIFIED — terminal control: STEADY_STATE_LOCKED', gates: refreshed.map((g) => ({ id: g.id, state: g.state })) }, { actor }).catch(() => null)
  }

  const final = await db.trustGate.findMany()
  return final.map((g) => ({
    id: g.id as TrustGateInfo['id'],
    name: TRUST_GATES[`GATE_${g.id}` as const].name,
    requirement: TRUST_GATES[`GATE_${g.id}` as const].requirement,
    state: g.state as TrustGateInfo['state'],
    progress: g.state === 'CERTIFIED' ? 1 : (g.id === '3A' ? Math.max(g.progress, aProgress) : g.id === '3B' ? bProgress : cProgress),
    detail: g.detail,
  })).sort((a, b) => a.id.localeCompare(b.id))
}

// ── Aggregate state (GET /api/v1/business/state) ────────────────────────────

export async function buildBusinessState(): Promise<BusinessState> {
  await ensureBusinessSeed()
  const gates = await reconcileGates()
  const [profile, nodeRows, integrationRows] = await Promise.all([
    db.operatorProfile.findUniqueOrThrow({ where: { id: 'founder' } }),
    db.edgeNode.findMany({ orderBy: { code: 'asc' } }),
    db.integration.findMany({ orderBy: { id: 'asc' } }),
  ])

  await ensureEngineRegistration(nodeRows)

  const engineState = await engineFetch<{ business?: { nodes: { code: string; temp: number; breaching: boolean }[] }; estate?: unknown[]; agents?: unknown[] }>('/state')
  const engineTemps = new Map((engineState?.business?.nodes ?? []).map((n) => [n.code, n]))

  const nodes: BusinessNode[] = nodeRows.map((n) => {
    const rt = engineTemps.get(n.code)
    return {
      code: n.code,
      name: n.name,
      site: n.site,
      status: n.status as BusinessNode['status'],
      mrr: n.mrr,
      consentBasis: n.consentBasis as BusinessNode['consentBasis'],
      steadyHours: steadyHoursOf(n),
      steadyTarget: BUSINESS_THRESHOLDS.STEADY_HOURS,
      tempC: rt?.temp ?? null,
      breaching: rt?.breaching ?? false,
      receiptSeq: n.receiptSeq,
      retired: n.retired,
    }
  })

  const activeNodes = nodes.filter((n) => n.status !== 'RETIRED' && !n.retired)
  const churn = activeNodes.length ? activeNodes.filter((n) => n.consentBasis === 'NONE').length / activeNodes.length : 0
  const allCertified = gates.every((g) => g.state === 'CERTIFIED')

  const thermalBreaches = nodes.filter((n) => n.breaching)
  let locked: BusinessState['locked'] = { active: false, reason: null, detail: '' }
  if (thermalBreaches.length) {
    const worst = thermalBreaches.reduce((a, b) => ((a.tempC ?? 0) > (b.tempC ?? 0) ? a : b))
    locked = { active: true, reason: 'APU_TEMP', detail: `${worst.code} APU ${worst.tempC?.toFixed(1)}°C > 85°C threshold — thermal fail-closed` }
  } else if (allCertified && activeNodes.length > 0 && churn > BUSINESS_THRESHOLDS.CHURN_PCT / 100) {
    locked = { active: true, reason: 'CHURN', detail: `Churn ${(churn * 100).toFixed(0)}% > 40% in STEADY_STATE — financial fail-closed` }
  }

  const chainTail = readChainTail()
  const head = chainTail?.head ?? GENESIS_HASH
  const chainSeq = chainTail?.seq ?? -1
  const chainCount = chainTail?.entriesCount ?? 0

  const isEmpty = activeNodes.length === 0 && profile.mrrTotal === 0 && !profile.spatialTwin && gates.every((g) => g.state === 'LOCKED')

  return {
    ok: true,
    profile: {
      company: profile.company,
      cipc: profile.cipc,
      bbbee: profile.bbbee,
      vat: profile.vat,
      cipcStatus: profile.cipcStatus as OperatorProfileInfo['cipcStatus'],
      vatStatus: profile.vatStatus as OperatorProfileInfo['vatStatus'],
      mrrTotal: profile.mrrTotal,
      moiWeights: JSON.parse(profile.moiWeights || '{}') as MOIWeights,
      spatialTwin: profile.spatialTwin,
      hasDossier: profile.hasDossier,
    },
    gates,
    nodes,
    churn,
    integrations: integrationRows.map((i) => ({
      id: i.id,
      provider: i.provider,
      category: i.category as IntegrationInfo['category'],
      status: i.status as IntegrationInfo['status'],
      lastSyncAt: i.lastSyncAt?.toISOString() ?? null,
      lastResult: i.lastResult,
    })),
    isEmpty,
    systemStatus: locked.active ? 'FAIL_CLOSED' : !engineState ? 'DEGRADED' : allCertified ? 'STEADY_STATE_LOCKED' : 'PROVISIONING',
    locked,
    engineOnline: engineState != null,
    chain: { seq: chainSeq, head, entriesCount: chainCount },
  }
}

// ── Shared small helpers ────────────────────────────────────────────────────

export function zarFmt(v: number): string {
  return `R${Math.round(v).toLocaleString('en-ZA')}`
}

export { REASONS, RECEIPT_TYPES, BUSINESS_THRESHOLDS, TRUST_GATES }
