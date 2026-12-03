// ============================================================================
// KARIEGA · Command Center — business-layer types (Trust Gates, RBAC, grid,
// integrations). Shared by the Next.js routes, the engine business endpoints,
// and the frontend. The engine chain (db/chain.json) remains the spine: every
// business state transition appends a receipt through the engine.
// ============================================================================

import type { ChainEntry } from '@/lib/kariega/types'

// ── RBAC (the Constitution: Class A / Class B / Operator) ───────────────────
export type UserRole = 'FOUNDER_CLASS_A' | 'TRUST_CLASS_B' | 'OPERATOR'

export const ROLE_LABELS: Record<UserRole, string> = {
  FOUNDER_CLASS_A: 'CLASS A · FOUNDER/CEO',
  TRUST_CLASS_B: 'CLASS B · TRUST/ESD',
  OPERATOR: 'OPERATOR · SECURITY/MLOps',
}

// ── Trust Gates ─────────────────────────────────────────────────────────────
export type TrustGateId = '3A' | '3B' | '3C'
export type TrustGateState = 'LOCKED' | 'PENDING' | 'CERTIFIED'

export interface TrustGateInfo {
  id: TrustGateId
  name: string
  requirement: string
  state: TrustGateState
  progress: number // 0..1
  detail: string
}

// ── Business edge nodes (the Operational Grid rows) ──────────────────────────
export type NodeStatus = 'PENDING' | 'STEADY_STATE' | 'DEGRADED' | 'RETIRED'
export type ConsentBasis = 'OPT_IN' | 'EXISTING_CUSTOMER' | 'NONE'

export interface BusinessNode {
  code: string // GQE-N01 (pinned record id)
  name: string
  site: string // pilot site
  status: NodeStatus
  mrr: number // ZAR
  consentBasis: ConsentBasis
  steadyHours: number // elapsed soak (incl. SIM warp), hours
  steadyTarget: number // 72.0
  tempC: number | null // live APU temp from the engine stream (SIM)
  breaching: boolean // temp > 85°C
  receiptSeq: number | null // provisioning WORM receipt
  retired: boolean
}

// ── Integrations ────────────────────────────────────────────────────────────
export type IntegrationStatus = 'CONNECTED' | 'DISCONNECTED' | 'PENDING_TEMPLATE_APPROVAL' | 'ACTIVE'

export interface IntegrationInfo {
  id: string
  provider: string
  category: 'PAYMENTS' | 'MESSAGING_ALERTS' | 'ACCOUNTING_IDENTITY'
  status: IntegrationStatus
  lastSyncAt: string | null
  lastResult: string
}

// ── Operator profile ────────────────────────────────────────────────────────
export interface MOIWeights { founder: number; trust: number; public: number }

export interface OperatorProfileInfo {
  company: string
  cipc: string
  bbbee: string
  vat: string
  cipcStatus: 'UNVERIFIED' | 'VERIFIED'
  vatStatus: 'UNVERIFIED' | 'VERIFIED'
  mrrTotal: number
  moiWeights: MOIWeights
  spatialTwin: boolean
  hasDossier: boolean
}

// ── Aggregate business state (GET /api/v1/business/state) ───────────────────
export interface BusinessState {
  ok: true
  profile: OperatorProfileInfo
  gates: TrustGateInfo[]
  nodes: BusinessNode[]
  churn: number // 0..1 (consent NONE share — financial fail-closed basis)
  integrations: IntegrationInfo[]
  isEmpty: boolean // Day 0: no nodes, no verified revenue, gates LOCKED
  systemStatus: 'PROVISIONING' | 'STEADY_STATE_LOCKED' | 'FAIL_CLOSED' | 'DEGRADED'
  locked: { active: boolean; reason: 'APU_TEMP' | 'CHURN' | null; detail: string }
  engineOnline: boolean
  chain: { seq: number; head: string; entriesCount: number }
}

// ── Boot handshake (GET /api/v1/boot) ───────────────────────────────────────
export interface BootReport {
  ok: boolean
  auth: { status: 'VALID'; operator: string; note: string }
  worm: { ok: boolean; entriesCount: number; seq: number; head: string; genesis: string }
  engine: { online: boolean; sites: number; assets: number; agents: number; bootedAt: string | null }
  ai: { status: 'READY' | 'DEGRADED'; models: string[]; note: string }
  business: { isEmpty: boolean; nodes: number; steadyHoursBest: number }
  chainHead: string
  // present only when the boot handshake degraded instead of 500ing
  bootError?: string
}

// ── Engine business endpoints (3012, server-side only) ─────────────────────
export interface EngineBusinessNode { code: string; site: string; temp: number; breaching: boolean }

export interface EngineAppendRequest {
  type: string
  source: string
  actor: string
  sim: boolean // honest tagging: simulated webhooks/drills are SIM; user actions are not
  payload: Record<string, unknown>
}

export interface EngineAppendResult {
  ok: boolean
  seq?: number
  entry?: ChainEntry
  error?: string
}

// ── Payments webhook contract (Paystack/Stitch shape) ───────────────────────
export interface PaymentWebhookEvent {
  event: string // e.g. 'charge.success'
  data: {
    id: string // idempotency key, e.g. 'pay_12345abcde'
    amount: number // ZAR (rand, NOT cents — we normalize at the boundary)
    currency: string
    customer?: { email?: string }
    metadata?: { trust_gate?: string; node_id?: string }
  }
}

// ── Command palette / navigation ────────────────────────────────────────────
export type CommandCenterView =
  | 'command' // Command Center (widgets)
  | 'onboarding' // The Kariega Protocol (Day-0 funnel)
  | 'grid' // Operational Grid (spreadsheet)
  | 'integrations' // Integration Hub
  | 'ledger' // WORM ledger (existing ChainView)
  | 'presale' // Pre-Sale One-Pager — prices + Kariega V2 proof + QR (VVU Telemetry + VVU Net)
  | 'ratecard' // Rate Card & 90-Day Fleet Lease — VVU-AGMT-2026-V1 (printable agreement page)
  | 'ipstrategy' // IP Protection & Licensing Strategy — VVU-IP-2026-V1 (Class A only, pre-filing confidential)
  | 'estate' | 'pipeline' | 'models' | 'events' | 'chain' | 'agents' | 'hydro' | 'outreach' // operations modules
  | 'twin' // Planetary Digital Twin (Gqeberha massing · hydro-basin · neural observatory)
  | 'perry' // Perry digital-twin avatar — the embodied face of the agent mesh (LLM + TTS lip-sync)
  | 'vvu' // VVU Estate — ground-truth evidence console (edge ledger, gap reviews, audit receipts, contracts)

export type VisualMode = 'cyberpunk' | 'contrast' | 'focus'
export type BootPhase = 'IDLE' | 'BOOTING' | 'CONNECTING' | 'SYNCING' | 'READY' | 'DEGRADED'

// ── Operational mode — SIM vs LIVE production (Constitution: No-Primitives Law) ─
// SIM   : the engine fabricates sensor values via random walk + leak injection (demo).
// LIVE  : the engine NEVER fabricates — real values arrive only via /api/hydro/ingest.
//         Absence > 15s ⇒ SENSOR_ABSENT, never interpolated, never fabricated.
// Class A (Founder) only may toggle the mode. Operators see it read-only.
export type SystemMode = 'SIM' | 'LIVE'
