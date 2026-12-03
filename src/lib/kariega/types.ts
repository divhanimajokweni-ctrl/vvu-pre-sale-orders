// ============================================================================
// KARIEGA · MLOps Command & Control — shared types
// Kariega is the command-and-control layer for industrial MLOps at the edge.
// Vertical: Industrial / IoT (SEARM). Engine + Next.js app share these types.
// ============================================================================

// ── Fail-closed sensor states (Skill 7: LIVE <15s · SENSOR_ABSENT 15–60s · FAIL_CLOSED >60s)
export type SensorState = 'LIVE' | 'SENSOR_ABSENT' | 'FAIL_CLOSED'
export type AssetState = 'LIVE' | 'SENSOR_ABSENT' | 'FAIL_CLOSED' | 'LEAK_ACTIVE' | 'BREAKER_TRIPPED'

// ── Pipeline phase status (YOLO review: phase_N.status markers, canonical)
export type PhaseStatus = 'started' | 'ok' | 'degraded' | 'failed'
export type PipelineStatus = 'running' | 'ok' | 'degraded' | 'failed'

// ── CV event outcomes (35% confidence threshold calibration policy)
export type EventOutcome = 'ALARM_SENT' | 'SNIPPED'

// ── Agent mesh
export type AgentStatus = 'online' | 'busy' | 'offline'
export interface AgentInfo {
  id: string
  name: string
  role: string
  color: string
  initials: string
  status: AgentStatus
  version: string
  wormCommits: number
  lastAction: string
  desc: string
}

// ── Estate (SIM-tagged demo estate — No-Primitives Law: three-layer tagging)
export interface SensorReading {
  id: string // e.g. "plc_tap_PRESS_L01_vib" (canonical plc tap naming)
  metric: string // canonical metric name
  unit: string
  value: number | null // null => SENSOR_ABSENT (never interpolated)
  state: SensorState
  lastGoodAt: string | null
  lastGoodSeq: number | null
  history: number[] // recent live values for sparkline (rendering only)
}

export interface Asset {
  id: string // e.g. "PRESS-L01"
  name: string
  type: string // vocabulary asset type
  siteId: string
  state: AssetState
  sensors: SensorReading[]
  faultReason: string | null
  breakerTripped: boolean
  acknowledgedRecovery: boolean
}

export interface Site {
  id: string // e.g. "SITE-STN-01"
  name: string
  code: string
  kind: 'industrial' | 'municipal'
  assets: Asset[]
}

// ── Six-phase YOLO pipeline (per YOLO Pipeline Code Review, phases 1–6)
export interface PhaseState {
  index: number // 1..6
  key: string // "phase_1" ... canonical phase_N.status markers
  name: string
  detail: string
  status: PhaseStatus | 'idle'
  startedAt: number | null
  endedAt: number | null
  note?: string
}

export interface PipelineLogLine {
  ts: number
  phase: string
  level: 'INFO' | 'WARN' | 'ERROR' | 'OK'
  text: string
}

export interface PipelineInfo {
  runNumber: number
  running: boolean
  phases: PhaseState[]
  log: PipelineLogLine[]
  lastStatus: PipelineStatus | null
  artifactChain: string[]
  epochs: { current: number; total: number }
  deploymentsSent: number
}

// ── CV surveillance events
export interface CVEventInfo {
  id: string
  ts: number
  cameraId: string
  assetId: string
  className: string
  confidence: number
  threshold: number
  outcome: EventOutcome
  merkleRoot?: string
  receiptSeq?: number
}

// ── Drift monitoring (no cloud backhaul)
export interface DriftInfo {
  modelId: string
  baselineMap: number
  currentMap: number
  driftScore: number
  threshold: number
  history: number[]
  alert: boolean
}

// ── Chain
export interface ChainMeta {
  genesis: string
  seq: number
  head: string
  entriesCount: number
  identity: { publicKey: string; createdAt: string }
  chainPath: string
  /** Active epoch (v2.0 hybrid re-anchoring) — present from epoch 1 onward. */
  epoch?: number
  algorithm?: string
  signaturePolicy?: string
}

export interface ChainEntry {
  seq: number
  type: string
  timestamp: string
  [k: string]: unknown
  source_hash: string
  chain_hash: string
  meta: {
    signature: string
    signed_at: string
    sim?: boolean
    [k: string]: unknown
  }
}

export type ChainFile = { genesis: string; entries: ChainEntry[] }

export type VerifyFailureMode =
  | 'GENESIS_MISMATCH'
  | 'SEQ_GAP'
  | 'SOURCE_HASH_MISMATCH'
  | 'CHAIN_LINK_BROKEN'
  | 'SIG_INVALID'
  | 'ANCHOR_HASH_MISMATCH'
  | 'CHAIN_FILE_CORRUPT'

export interface VerifyResult {
  ok: boolean
  entriesCount: number
  head: string
  failure?: { mode: VerifyFailureMode; atSeq?: number; message: string }
  warnings: string[]
  verifiedAt: string
  /** Active epoch (v2.0 hybrid) — present from epoch 1 onward. */
  epoch?: number
  /** The frozen evidence file of the previous epoch (graveyard pointer). */
  previousEpochFrozenAs?: string
}

// ── Engine snapshot (GET /state + socket engine:snapshot)
export interface EngineSnapshot {
  bootedAt: string
  sim: true
  estate: Site[]
  agents: AgentInfo[]
  pipeline: PipelineInfo
  events: CVEventInfo[]
  drift: DriftInfo[]
  chain: ChainMeta
  windows: { staleMs: number; failClosedMs: number; heartbeatMs: number }
  business?: { nodes: { code: string; site: string; temp: number; breaching: boolean }[] }
}

// ── Socket broadcast payloads
export interface EstateTickPayload {
  ts: number
  sites: {
    id: string
    assets: {
      id: string
      state: AssetState
      faultReason: string | null
      sensors: { id: string; value: number | null; state: SensorState; lastGoodAt: string | null }[]
    }[]
  }[]
}
