// ============================================================================
// HYDRO-GATEWAY · server-only simulation + persistence layer (vertical skin)
//
// Architecture (per the Constitution):
//   [acoustic + pressure sensors] → Bayesian posterior (on the gateway)
//     → posterior > threshold → MQTT event {id, t, posterior}
//     → [ESP32-S3-CAM] wakes, captures 3 JPEGs ~2s apart, uploads w/ event id
//     → ROCm classifier scores frames
//     → Fused decision: acoustic posterior + visual score → ALERT | LOG_ONLY
//
//   · The camera CONFIRMS, never detects. The gateway owns the decision.
//   · Snapshot-on-trigger, never streaming.
//   · All data is SIMULATED and tagged SIM (No-Primitives Law).
//   · Fail-closed: sensor absence (>15s) ⇒ SENSOR_ABSENT, never interpolated.
//   · WORM discipline: events are append-only, hash-chained. No DELETE.
// ============================================================================

import { createHash, randomBytes } from 'node:crypto'
import { db } from '@/lib/db'

// ── Simulation constants ─────────────────────────────────────────────────────

const ACOUSTIC_BASELINE = 42 // dB
const ACOUSTIC_NOISE = 3
const PRESSURE_BASELINE = 410 // kPa
const PRESSURE_NOISE = 6
const ABSENCE_MS = 15_000 // fail-closed window
const HISTORY_LIMIT = 60

const PRIOR = 0.02 // P(leak) — rare-event prior
const FUSED_THRESHOLD = 0.55
const GENESIS_HASH = sha256('hydro-genesis')

// ── Module state (in-memory; cold start ⇒ SENSOR_ABSENT until first tick) ───

interface HydroState {
  acousticDb: number
  pressureKpa: number
  lastTickAt: number
  lastGoodAt: number
  leakInjection: boolean
  leakStartedAt: number | null
  posteriorHistory: number[]
}

const state: HydroState = ((globalThis as { __hydroState?: HydroState }).__hydroState ??= {
  acousticDb: ACOUSTIC_BASELINE,
  pressureKpa: PRESSURE_BASELINE,
  lastTickAt: 0,
  lastGoodAt: 0,
  leakInjection: false,
  leakStartedAt: null,
  posteriorHistory: [],
})

export interface HydroConfigInfo {
  posteriorThreshold: number
  visualThreshold: number
  captureFrames: number
}

export interface HydroSnapshot {
  sim: true
  sensors: {
    acousticDb: number | null
    pressureKpa: number | null
    lastGoodAt: number | null
    state: 'LIVE' | 'SENSOR_ABSENT'
    leakInjection: boolean
  }
  posterior: number | null
  posteriorHistory: number[]
  config: HydroConfigInfo
  chainHead: string | null
}

export interface VisualFrame {
  frame: number
  score: number
  rejected: boolean
}

export interface HydroEventInfo {
  eventId: string
  triggeredAt: string
  acousticDb: number
  pressureKpa: number
  posterior: number
  threshold: number
  visualScores: VisualFrame[]
  fusedScore: number | null
  decision: string
  sourceHash: string
  chainHash: string
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex')
}

/** Canonical JSON: sorted keys, no whitespace (RFC 8785-flavoured). */
function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  const keys = Object.keys(v as Record<string, unknown>).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(',')}}`
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x))
}

/**
 * Bayesian posterior P(leak | acoustic, pressure) — log-odds fusion:
 *
 *   acoustic evidence strength  a = sigmoid((dB - 52) / 6)
 *   pressure evidence strength p = sigmoid((ΔkPa - 15) / 8)
 *
 * Each evidence strength maps to a likelihood ratio LR = e/(1-e), combined in
 * log-odds space with prior odds 0.02/0.98:
 *
 *   logit(posterior) = logit(prior) + log(LR_acoustic) + log(LR_pressure)
 *   posterior = sigmoid(logit(posterior))
 */
export function bayesianPosterior(acousticDb: number, pressureKpa: number): number {
  const a = sigmoid((acousticDb - 52) / 6)
  const p = sigmoid((Math.max(0, PRESSURE_BASELINE - pressureKpa) - 15) / 8)
  const priorOdds = PRIOR / (1 - PRIOR)
  // evidence strengths as likelihood ratios (clamped away from 0/1 for honesty)
  const aClamped = Math.min(0.995, Math.max(0.005, a))
  const pClamped = Math.min(0.995, Math.max(0.005, p))
  const logOdds =
    Math.log(priorOdds) + Math.log(aClamped / (1 - aClamped)) + Math.log(pClamped / (1 - pClamped))
  return sigmoid(logOdds)
}

// ── Sensor simulation (random walk + leak injection ramp) ────────────────────

/**
 * Evolve the sensor values. Called on every API request. Uses time-based
 * interpolation from the last tick so the walk pace is wall-clock stable.
 * FAIL-CLOSED: if the module hasn't ticked within ABSENCE_MS (cold start,
 * process stall), values are NOT fabricated — sensors read SENSOR_ABSENT.
 */
export function tick(): void {
  const now = Date.now()
  const dt = state.lastTickAt === 0 ? 0 : Math.min(10, (now - state.lastTickAt) / 1000)
  state.lastTickAt = now

  if (dt === 0) {
    // cold start — first tick establishes presence; values seeded at baseline
    state.acousticDb = ACOUSTIC_BASELINE + (Math.random() - 0.5) * 2 * ACOUSTIC_NOISE
    state.pressureKpa = PRESSURE_BASELINE + (Math.random() - 0.5) * 2 * PRESSURE_NOISE
    state.lastGoodAt = now
    return
  }

  // random walk (mean-reverting to current target)
  const leakElapsed = state.leakInjection && state.leakStartedAt ? (now - state.leakStartedAt) / 1000 : 0
  const leakRamp = Math.min(1, leakElapsed / 20) // ~20s ramp
  const acousticTarget = state.leakInjection
    ? ACOUSTIC_BASELINE + leakRamp * (68 - ACOUSTIC_BASELINE + Math.random() * 10)
    : ACOUSTIC_BASELINE
  const pressureTarget = state.leakInjection
    ? PRESSURE_BASELINE - leakRamp * (25 + Math.random() * 20)
    : PRESSURE_BASELINE

  state.acousticDb += (acousticTarget - state.acousticDb) * Math.min(1, dt * 0.4) + (Math.random() - 0.5) * 2 * ACOUSTIC_NOISE * dt
  state.pressureKpa += (pressureTarget - state.pressureKpa) * Math.min(1, dt * 0.4) + (Math.random() - 0.5) * 2 * PRESSURE_NOISE * dt
  // clamp to the physical envelope (baseline ± noise, leak ceiling 78 dB / floor 365 kPa)
  state.acousticDb = Math.min(78, Math.max(36, state.acousticDb))
  state.pressureKpa = Math.min(422, Math.max(365, state.pressureKpa))
  state.lastGoodAt = now
}

function sensorsLive(): boolean {
  // lastGoodAt === 0 ⇒ cold start, no data ever received ⇒ absent (fail-closed)
  return state.lastGoodAt > 0 && Date.now() - state.lastGoodAt <= ABSENCE_MS
}

// ── Persistence ─────────────────────────────────────────────────────────────
// NOTE: raw SQL (db.$queryRaw / $executeRaw) is used deliberately — it is
// robust against a stale generated Prisma client in a long-running dev
// process, and keeps the WORM discipline identical (append-only INSERT +
// ordered SELECT; no UPDATE, no DELETE anywhere).

interface HydroEventRow {
  eventId: string
  triggeredAt: string
  acousticDb: number
  pressureKpa: number
  posterior: number
  threshold: number
  visualScores: string
  fusedScore: number | null
  decision: string
  sourceHash: string
  chainHash: string
}

async function getConfig(): Promise<HydroConfigInfo> {
  const rows = await db.$queryRaw<{ posteriorThreshold: number; visualThreshold: number; captureFrames: number }[]>`
    SELECT posteriorThreshold, visualThreshold, captureFrames FROM HydroConfig WHERE id = 'singleton'`
  if (rows.length === 0) {
    await db.$executeRaw`INSERT INTO HydroConfig (id, posteriorThreshold, visualThreshold, captureFrames, updatedAt)
      VALUES ('singleton', 0.62, 0.5, 3, datetime('now'))`
    return { posteriorThreshold: 0.62, visualThreshold: 0.5, captureFrames: 3 }
  }
  const r = rows[0]
  return { posteriorThreshold: r.posteriorThreshold, visualThreshold: r.visualThreshold, captureFrames: r.captureFrames }
}

async function chainHeadHash(): Promise<string | null> {
  const rows = await db.$queryRaw<{ chainHash: string }[]>`SELECT chainHash FROM HydroEvent ORDER BY createdAt DESC, rowid DESC LIMIT 1`
  return rows[0]?.chainHash ?? null
}

// ── State snapshot ───────────────────────────────────────────────────────────

export async function getState(): Promise<HydroSnapshot> {
  const live = sensorsLive()
  const config = await getConfig()

  let posterior: number | null = null
  if (live) {
    posterior = bayesianPosterior(state.acousticDb, state.pressureKpa)
    state.posteriorHistory.push(posterior)
    if (state.posteriorHistory.length > HISTORY_LIMIT) state.posteriorHistory.shift()
  }

  const chainHead = await chainHeadHash()

  return {
    sim: true,
    sensors: {
      acousticDb: live ? Math.round(state.acousticDb * 10) / 10 : null,
      pressureKpa: live ? Math.round(state.pressureKpa * 10) / 10 : null,
      lastGoodAt: state.lastGoodAt || null,
      state: live ? 'LIVE' : 'SENSOR_ABSENT',
      leakInjection: state.leakInjection,
    },
    posterior,
    posteriorHistory: live ? [...state.posteriorHistory] : [],
    config,
    chainHead,
  }
}

// ── Trigger: MQTT event → camera burst → ROCm scoring → fused decision ──────

function simulateCameraBurst(leakInjected: boolean, frames: number): VisualFrame[] {
  return Array.from({ length: frames }, (_, i) => {
    const score = leakInjected ? 0.55 + Math.random() * 0.35 : 0.05 + Math.random() * 0.30
    return { frame: i + 1, score: Math.round(score * 1000) / 1000, rejected: score < 0.1 }
  })
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

export interface TriggerResult {
  triggered: boolean
  reason?: string
  posterior?: number | null
  event?: HydroEventInfo
}

export async function triggerEvent(force = false): Promise<TriggerResult> {
  if (!sensorsLive()) {
    return { triggered: false, reason: 'SENSOR_ABSENT', posterior: null }
  }
  const config = await getConfig()
  const posterior = bayesianPosterior(state.acousticDb, state.pressureKpa)
  if (!force && posterior <= config.posteriorThreshold) {
    return { triggered: false, reason: 'POSTERIOR_BELOW_THRESHOLD', posterior }
  }

  // MQTT event {id, t, posterior}
  const ts = Date.now()
  const eventId = `HYD-${ts}-${randomBytes(3).toString('hex')}`

  // ESP32-S3-CAM wakes: snapshot-on-trigger, 3 JPEGs ~2s apart (camera
  // CONFIRMS, never detects — the gateway already decided to look).
  const visualScores = simulateCameraBurst(state.leakInjection, config.captureFrames)
  const accepted = visualScores.filter((f) => !f.rejected).map((f) => f.score)
  const visualMedian = Math.round(median(accepted) * 1000) / 1000

  // Fused decision: acoustic posterior + median visual score
  const fusedScore = Math.round((0.55 * posterior + 0.45 * visualMedian) * 1000) / 1000
  const decision = fusedScore > FUSED_THRESHOLD ? 'ALERT' : 'LOG_ONLY'

  // WORM hash chain: sourceHash = sha256(canonical JSON of evidence),
  // chainHash = sha256(prevChainHash + sourceHash). Genesis = sha256("hydro-genesis").
  const evidence = {
    eventId,
    ts,
    posterior: Math.round(posterior * 10000) / 10000,
    sensors: { acousticDb: Math.round(state.acousticDb * 10) / 10, pressureKpa: Math.round(state.pressureKpa * 10) / 10 },
    visualScores,
  }
  const sourceHash = sha256(canonicalJson(evidence))
  const prevHash = await chainHeadHash()
  const chainHash = sha256((prevHash ?? GENESIS_HASH) + sourceHash)

  await db.$executeRaw`INSERT INTO HydroEvent
    (id, eventId, triggeredAt, acousticDb, pressureKpa, posterior, threshold, visualScores, fusedScore, decision, sourceHash, chainHash, createdAt)
    VALUES (${randomBytes(12).toString('hex')}, ${eventId}, ${new Date(ts).toISOString()}, ${evidence.sensors.acousticDb}, ${evidence.sensors.pressureKpa},
      ${evidence.posterior}, ${config.posteriorThreshold}, ${JSON.stringify(visualScores)}, ${fusedScore}, ${decision}, ${sourceHash}, ${chainHash}, ${new Date(ts).toISOString()})`

  return {
    triggered: true,
    posterior,
    event: {
      eventId,
      triggeredAt: new Date(ts).toISOString(),
      acousticDb: evidence.sensors.acousticDb,
      pressureKpa: evidence.sensors.pressureKpa,
      posterior: evidence.posterior,
      threshold: config.posteriorThreshold,
      visualScores,
      fusedScore,
      decision,
      sourceHash,
      chainHash,
    },
  }
}

// ── Leak injection (SIM scenario control) ────────────────────────────────────

export function injectLeak(on: boolean): { ok: true; leakInjection: boolean } {
  state.leakInjection = on
  state.leakStartedAt = on ? Date.now() : null
  return { ok: true, leakInjection: on }
}

// ── Recent events (WORM ledger, append-only reads) ───────────────────────────

export async function recentEvents(limit = 20): Promise<HydroEventInfo[]> {
  const rows = await db.$queryRaw<HydroEventRow[]>`SELECT * FROM HydroEvent ORDER BY createdAt DESC, rowid DESC LIMIT ${limit}`
  return rows.map((r) => ({
    eventId: r.eventId,
    triggeredAt: new Date(r.triggeredAt).toISOString(),
    acousticDb: r.acousticDb,
    pressureKpa: r.pressureKpa,
    posterior: r.posterior,
    threshold: r.threshold,
    visualScores: JSON.parse(r.visualScores) as VisualFrame[],
    fusedScore: r.fusedScore,
    decision: r.decision,
    sourceHash: r.sourceHash,
    chainHash: r.chainHash,
  }))
}
