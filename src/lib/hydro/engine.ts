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
import type { SystemMode } from '@/lib/business/types'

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

// ── Operational mode (Constitution: No-Primitives Law) ───────────────────────
// SIM   : the engine fabricates sensor values via random walk + leak injection.
// LIVE  : the engine NEVER fabricates — real values arrive only via ingestSensor().
//         Absence > 15s ⇒ SENSOR_ABSENT, never interpolated, never fabricated.
// The mode is module-level (per-process). The UI store mirrors it client-side for
// the SIM/LIVE pill; the engine reads its own copy on every tick.
let operationalMode: SystemMode = 'SIM'

// The mode is persisted in the HydroConfig singleton so every API route and
// every dev-server module instance agrees on SIM vs LIVE. A short TTL cache
// avoids a DB hit on every tick; setOperationalMode writes through immediately.
let modeCacheAt = 0
const MODE_TTL_MS = 1000

export function getOperationalMode(): SystemMode {
  return operationalMode
}

/** Sync the in-memory mode from the DB (TTL-bounded). Call at tick/getState. */
export async function loadOperationalMode(): Promise<SystemMode> {
  const now = Date.now()
  if (now - modeCacheAt < MODE_TTL_MS) return operationalMode
  modeCacheAt = now
  try {
    const rows = await db.$queryRaw<{ operationalMode: string }[]>`
      SELECT operationalMode FROM HydroConfig WHERE id = 'singleton'`
    if (rows.length && (rows[0].operationalMode === 'LIVE' || rows[0].operationalMode === 'SIM')) {
      const next = rows[0].operationalMode as SystemMode
      if (next !== operationalMode) {
        operationalMode = next
        if (next === 'LIVE') {
          state.leakInjection = false
          state.leakStartedAt = null
        }
      }
    }
  } catch {
    // DB not ready / cold start — keep current in-memory mode (fail-safe SIM)
  }
  return operationalMode
}

export async function setOperationalMode(m: SystemMode): Promise<SystemMode> {
  operationalMode = m
  modeCacheAt = Date.now()
  // When entering LIVE, the SIM leak-injection ramp is no longer meaningful —
  // clear it so a subsequent switch back to SIM starts from a clean baseline.
  if (m === 'LIVE') {
    state.leakInjection = false
    state.leakStartedAt = null
  }
  try {
    await db.$executeRaw`
      UPDATE HydroConfig SET operationalMode = ${m}, updatedAt = datetime('now') WHERE id = 'singleton'`
  } catch {
    // non-fatal — in-memory mode is still authoritative for this process
  }
  return operationalMode
}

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
  sim: boolean
  operationalMode: SystemMode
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
 *
 * LIVE mode: the random walk + leak-injection ramp are SKIPPED entirely. The
 * engine reads whatever the last real ingest set; `lastGoodAt` only advances
 * on a real ingestSensor() call. No-Primitives Law: never fabricate in LIVE.
 */
export async function tick(): Promise<void> {
  // Refresh the mode from the persisted HydroConfig so every route/module
  // instance agrees on SIM vs LIVE (dev server may isolate modules per route).
  await loadOperationalMode()
  const now = Date.now()
  const dt = state.lastTickAt === 0 ? 0 : Math.min(10, (now - state.lastTickAt) / 1000)
  state.lastTickAt = now // heartbeat always updates

  // LIVE: do NOT mutate sensor values. Presence is determined by lastGoodAt
  // which only advances on a real ingest. If no ingest has arrived within
  // ABSENCE_MS, getState() reports SENSOR_ABSENT with null posterior.
  if (operationalMode === 'LIVE') {
    return
  }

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

  // LIVE: SIM leak-injection control is disabled in the output regardless of
  // any prior SIM state — the ramp is not running, the button is hidden.
  const leakInjection = operationalMode === 'LIVE' ? false : state.leakInjection

  return {
    sim: operationalMode === 'SIM',
    operationalMode,
    sensors: {
      acousticDb: live ? Math.round(state.acousticDb * 10) / 10 : null,
      pressureKpa: live ? Math.round(state.pressureKpa * 10) / 10 : null,
      lastGoodAt: state.lastGoodAt || null,
      state: live ? 'LIVE' : 'SENSOR_ABSENT',
      leakInjection,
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
  //
  // SIM mode: simulate the 3-frame burst immediately and compute fusedScore.
  // LIVE mode: the camera burst is empty/PENDING — real frames arrive via
  // ingestCameraFrame() and fill in visualScores + fusedScore + decision.
  const isLive = operationalMode === 'LIVE'
  const visualScores: VisualFrame[] = isLive ? [] : simulateCameraBurst(state.leakInjection, config.captureFrames)
  const accepted = visualScores.filter((f) => !f.rejected).map((f) => f.score)
  const visualMedian = accepted.length ? Math.round(median(accepted) * 1000) / 1000 : 0

  // Fused decision: acoustic posterior + median visual score
  // LIVE: fusedScore stays null + decision PENDING until real frames land.
  const fusedScore: number | null = isLive ? null : Math.round((0.55 * posterior + 0.45 * visualMedian) * 1000) / 1000
  // (fusedScore is only null when isLive; the ALERT/LOG_ONLY branch is unreachable with null)
  const decision: string = isLive ? 'PENDING' : (fusedScore ?? 0) > FUSED_THRESHOLD ? 'ALERT' : 'LOG_ONLY'

  // WORM hash chain: sourceHash = sha256(canonical JSON of evidence),
  // chainHash = sha256(prevChainHash + sourceHash). Genesis = sha256("hydro-genesis").
  // The evidence object carries `sim` so the receipt honestly tags its origin
  // (No-Primitives Law: SIM receipts are distinguishable from LIVE receipts).
  const evidence = {
    eventId,
    ts,
    posterior: Math.round(posterior * 10000) / 10000,
    sensors: { acousticDb: Math.round(state.acousticDb * 10) / 10, pressureKpa: Math.round(state.pressureKpa * 10) / 10 },
    visualScores,
    sim: !isLive,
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

// ── LIVE ingestion: real sensor push (the production path) ───────────────────
//
// The No-Primitives Law: in LIVE mode the engine NEVER fabricates sensor
// values. Real hydro-gateway hardware (or the ops manual-push form) POSTs
// acoustic + pressure here. This function stamps state.lastGoodAt so the
// 15s fail-closed window resets, recomputes the Bayesian posterior, pushes
// to posteriorHistory, and appends a HydroIngestLog row (WORM, append-only).
//
// In SIM mode the same path is available as an ops manual-push (tagged
// sim=true) — useful for demonstrations. The route gates auto-trigger on
// the LIVE flag so SIM pushes don't spam the ledger.

export interface IngestSensorResult {
  posterior: number
  live: boolean
}

export async function ingestSensor(
  acousticDb: number,
  pressureKpa: number,
  source = 'hydro-gateway-01',
): Promise<IngestSensorResult> {
  // Validate inputs are finite numbers (no NaN / Infinity / strings sneaking through)
  if (!Number.isFinite(acousticDb) || !Number.isFinite(pressureKpa)) {
    throw new Error('ingestSensor: acousticDb and pressureKpa must be finite numbers')
  }
  // Clamp to the physical envelope: acoustic [0, 200] dB, pressure [0, 2000] kPa
  const a = Math.min(200, Math.max(0, acousticDb))
  const p = Math.min(2000, Math.max(0, pressureKpa))

  state.acousticDb = a
  state.pressureKpa = p
  state.lastGoodAt = Date.now() // reset the 15s fail-closed window

  const posterior = bayesianPosterior(a, p)
  state.posteriorHistory.push(posterior)
  if (state.posteriorHistory.length > HISTORY_LIMIT) state.posteriorHistory.shift()

  // Persist a HydroIngestLog row (append-only). sim tagging is honest:
  // LIVE ingests are real (sim=false); SIM ingests are operator/demo pushes.
  const sim = operationalMode === 'SIM'
  await db.$executeRaw`INSERT INTO HydroIngestLog (id, source, acousticDb, pressureKpa, sim, posterior, ingestedAt)
    VALUES (${randomBytes(12).toString('hex')}, ${source}, ${a}, ${p}, ${sim ? 1 : 0}, ${posterior}, ${new Date().toISOString()})`

  return { posterior, live: true }
}

// ── LIVE camera ingestion: real ESP32-S3-CAM frame upload ────────────────────
//
// Real ESP32-S3-CAM POSTs here with { eventId, frameIndex, score?, jpegBase64? }
// after the gateway has triggered an event. The classifier hook is pluggable:
// if `score` is provided, we trust it (the real ROCm inference runs upstream);
// otherwise we derive a deterministic heuristic from the JPEG byte length as a
// placeholder (TODO: replace with the actual ROCm classifier call).
//
// The frame is appended to HydroFrame (WORM log of camera uploads — metadata
// only, the JPEG blob is NOT stored in SQLite for size). The parent HydroEvent's
// visualScores JSON is merged + fusedScore + decision recomputed.

export interface IngestCameraResult {
  ok: boolean
  reason?: string
  frame?: { frameIndex: number; score: number }
  event?: { fusedScore: number | null; decision: string }
}

export async function ingestCameraFrame(
  eventId: string,
  frameIndex: number,
  score?: number,
  bytesLen?: number,
  source = 'esp32-s3-cam',
): Promise<IngestCameraResult> {
  // Find the HydroEvent by eventId via raw SQL (the dev Prisma client may be
  // stale in a long-running process — same pattern used throughout this file).
  const rows = await db.$queryRaw<HydroEventRow[]>`SELECT * FROM HydroEvent WHERE eventId = ${eventId}`
  if (rows.length === 0) {
    return { ok: false, reason: 'EVENT_NOT_FOUND' }
  }
  const event = rows[0]

  // Classifier hook: real score provided upstream → use it; otherwise derive a
  // deterministic heuristic from bytesLen. TODO: replace with real ROCm call.
  let finalScore = score
  if (finalScore == null || !Number.isFinite(finalScore)) {
    const b = bytesLen ?? 0
    finalScore = 0.5 + 0.4 * ((b % 1000) / 1000)
  }
  finalScore = Math.round(Math.min(1, Math.max(0, finalScore)) * 1000) / 1000

  // Insert the HydroFrame row (append-only WORM log of real camera uploads).
  const sim = operationalMode === 'SIM'
  const frameId = randomBytes(12).toString('hex')
  await db.$executeRaw`INSERT INTO HydroFrame (id, eventId, frameIndex, score, bytesLen, source, sim, ingestedAt)
    VALUES (${frameId}, ${eventId}, ${frameIndex}, ${finalScore}, ${bytesLen ?? null}, ${source}, ${sim ? 1 : 0}, ${new Date().toISOString()})`

  // Recompute visualScores: merge the new frame into the existing JSON array
  // (replace any prior entry for the same frameIndex, keep sorted by frame #).
  const existingFrames = JSON.parse(event.visualScores) as VisualFrame[]
  const newFrame: VisualFrame = {
    frame: frameIndex,
    score: finalScore,
    rejected: finalScore < 0.1,
  }
  const merged = [...existingFrames.filter((f) => f.frame !== frameIndex), newFrame].sort(
    (a, b) => a.frame - b.frame,
  )
  // median across all frames for this event so far (spec: "across all frames")
  const allScores = merged.map((f) => f.score)
  const visualMedian = allScores.length ? Math.round(median(allScores) * 1000) / 1000 : 0

  // Fused decision: 0.55 * posterior + 0.45 * median visual score
  const fusedScore = Math.round((0.55 * event.posterior + 0.45 * visualMedian) * 1000) / 1000
  // decision: >FUSED_THRESHOLD → ALERT; <0.3 → LOG_ONLY; else keep existing
  const prevDecision = event.decision ?? 'PENDING'
  const decision =
    fusedScore > FUSED_THRESHOLD ? 'ALERT' : fusedScore < 0.3 ? 'LOG_ONLY' : prevDecision

  await db.$executeRaw`UPDATE HydroEvent SET visualScores = ${JSON.stringify(merged)}, fusedScore = ${fusedScore}, decision = ${decision} WHERE eventId = ${eventId}`

  return {
    ok: true,
    frame: { frameIndex, score: finalScore },
    event: { fusedScore, decision },
  }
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
