// ============================================================================
// KARIEGA ENGINE · MLOps Command & Control — the estate engine
// Ports: 3011 (socket.io, path '/') · 3012 (HTTP API, server-side only)
//
// Owns:
//   · the simulated industrial estate (SIM-tagged — No-Primitives Law)
//   · the fail-closed telemetry loop (15s SENSOR_ABSENT · 60s FAIL_CLOSED)
//   · the WORM chain (RFC 8785 + SHA-256 + Ed25519, db/chain.json)
//   · the six-phase YOLO pipeline machine
//   · the SENTINEL CV event stream + Merkle roots
//   · the six-agent orchestrator mesh + drift monitoring
//
// Never: interpolates a missing value, retries silently, or fabricates estate
// data. Absence is a receipt. The chain is a local file.
// ============================================================================

import { createServer } from 'http'
import { Server } from 'socket.io'
import * as path from 'node:path'
import { KariegaChain } from '../../src/lib/kariega/chain'
import { verifyChainFiles, verifyChainObject } from '../../src/lib/kariega/verify'
import type { Asset, ChainEntry, EngineSnapshot, Site } from '../../src/lib/kariega/types'
import { PIPELINE, RECEIPT_TYPES, REASONS, WINDOWS } from '../../src/lib/kariega/vocabulary'
import { seedEstate, readSensor, sensorState, estateSitesSnapshot, type Estate, type AssetRuntime, type SensorRuntime } from './lib/estate'
import { PipelineMachine, type PipelineRunHooks } from './lib/pipeline'
import { EventStream } from './lib/events'
import { AgentMesh } from './lib/agents'

const WS_PORT = 3011
const API_PORT = 3012
const CHAIN_DIR = path.join(import.meta.dir, '../../db')
const NEXTJS_INTERNAL = 'http://localhost:3000/api/internal/sync'

const chain = KariegaChain.open(CHAIN_DIR)
const estate: Estate = seedEstate()
const mesh = new AgentMesh()
const events = new EventStream()
const pipeline = new PipelineMachine()

const bootedAt = new Date().toISOString()
let tickCount = 0
let lastHeartbeatAt = Date.now()
let lastSyncWarn = 0

// ── Drift monitor (no cloud backhaul) ──────────────────────────────────────
const drift = {
  modelId: 'yolov8n-surveillance',
  baselineMap: 0.87,
  currentMap: 0.83,
  threshold: 0.15,
  history: [] as number[],
  alert: false,
}
function driftScore() { return Math.max(0, (drift.baselineMap - drift.currentMap) / drift.baselineMap) }
function driftInfo() {
  return {
    modelId: drift.modelId,
    baselineMap: drift.baselineMap,
    currentMap: Number(drift.currentMap.toFixed(3)),
    driftScore: Number(driftScore().toFixed(3)),
    threshold: drift.threshold,
    history: drift.history.slice(-40),
    alert: drift.alert,
  }
}

// ── Internal sync to the Next.js registry layer (tolerates downtime) ───────
function syncNext(payload: Record<string, unknown>) {
  fetch(NEXTJS_INTERNAL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, engineBootedAt: bootedAt }),
  }).catch(() => {
    if (Date.now() - lastSyncWarn > 60_000) {
      lastSyncWarn = Date.now()
      console.log('[sync] Next.js registry layer unreachable — chain remains the source of truth')
    }
  })
}

// ── Commit + broadcast plumbing ─────────────────────────────────────────────
function commit(type: string, payload: Record<string, unknown>, metaExtra: Record<string, unknown> = {}): { seq: number; entry: ChainEntry } {
  let entry: ChainEntry
  try {
    entry = chain.append({ type, ...payload, sim: true }, { sim: true, engine: 'kariega-engine', ...metaExtra })
  } catch (err) {
    // CHAIN_FORK_GUARD (fail-closed single-writer guard, chain.ts): another
    // process appended while our in-memory tip was stale (typically a hot-
    // reload overlap leaving a zombie writer). Adopt the durable file state
    // and retry EXACTLY once — this writer is the designated single writer;
    // a zombie that hits the guard without recovery wedges and stops writing
    // (which is exactly what we want). If the retry still refuses, the tick
    // fails loudly — never silently fork.
    if (!(err instanceof Error) || !err.message.startsWith('CHAIN_FORK_GUARD')) throw err
    console.warn(`[chain] ${err.message.split('—')[0].trim()} — reopening and retrying once`)
    chain.reopen()
    entry = chain.append({ type, ...payload, sim: true }, { sim: true, engine: 'kariega-engine', ...metaExtra })
  }
  mesh.attribute(type)
  io.emit('chain:append', entry)
  return { seq: entry.seq, entry }
}

// ── HTTP API (port 3012 — server-side only; the frontend proxies via Next.js) ─
const apiServer = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${API_PORT}`)
  const json = (code: number, body: unknown) => {
    res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
    res.end(JSON.stringify(body))
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type',
    })
    return res.end()
  }

  if (req.method === 'GET' && url.pathname === '/state') {
    return json(200, snapshot())
  }
  if (req.method === 'GET' && url.pathname === '/chain') {
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const limit = Math.min(200, Number(url.searchParams.get('limit') ?? 40))
    return json(200, { meta: chain.meta(), entries: chain.slice(offset, limit) })
  }
  if (req.method === 'GET' && url.pathname === '/chain/export') {
    return json(200, chain.raw())
  }
  if (req.method === 'GET' && url.pathname === '/verify') {
    return json(200, verifyChainFiles(CHAIN_DIR))
  }
  if (req.method === 'POST' && url.pathname === '/pipeline/run') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      let trigger = 'operator'
      try { trigger = JSON.parse(body || '{}').trigger ?? 'operator' } catch { /* default */ }
      if (pipeline.running) return json(409, { ok: false, error: 'pipeline already running' })
      const runNum = pipeline.runNumber + 1
      void startPipeline(trigger)
      json(200, { ok: true, runNumber: runNum })
    })
    return
  }
  if (req.method === 'POST' && url.pathname === '/pipeline/abort') {
    return json(200, pipeline.abort())
  }
  if (req.method === 'POST' && (url.pathname === '/assets/ack' || url.pathname === '/assets/reset-breaker')) {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      let assetId = ''
      try { assetId = JSON.parse(body || '{}').assetId ?? '' } catch { /* default */ }
      const asset = findAsset(assetId)
      if (!asset) return json(404, { ok: false, error: `unknown asset ${assetId}` })
      if (url.pathname === '/assets/ack') {
        asset.acknowledgedRecovery = true
        commit(RECEIPT_TYPES.ABSENCE_RECEIPT, {
          reason: REASONS.RECOVERY_ACKNOWLEDGED,
          asset_id: asset.def.id,
          operator: 'console operator',
          last_good_at: asset.sensors.find((s) => s.lastGoodAt)?.lastGoodAt ? new Date(Number(asset.sensors.find((s) => s.lastGoodAt)?.lastGoodAt)).toISOString() : null,
        })
        io.emit('estate:ack', { assetId, ok: true })
        return json(200, { ok: true, message: `recovery acknowledged for ${assetId} — reverification will restore LIVE` })
      }
      // reset-breaker
      asset.breakerTripped = false
      asset.breakerReceiptEmitted = false
      asset.faultReason = null
      commit(RECEIPT_TYPES.BREAKER_RECEIPT, {
        reason: REASONS.BREAKER_TRIPPED,
        breaker_state: 'RESET',
        asset_id: asset.def.id,
        operator: 'console operator',
      })
      io.emit('estate:ack', { assetId, ok: true, breakerReset: true })
      return json(200, { ok: true, message: `breaker reset for ${assetId}` })
    })
    return
  }
  if (req.method === 'POST' && url.pathname === '/simulate') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      let action = ''
      let target = ''
      try { const b = JSON.parse(body || '{}'); action = b.action ?? ''; target = b.target ?? '' } catch { /* default */ }
      const result = applySimulate(action, target)
      return json(result.ok ? 200 : 400, result)
    })
    return
  }
  // ── Business endpoints (Command Center · proxied by Next.js /api/v1/*) ────
  if (req.method === 'POST' && url.pathname === '/business/register') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const b = JSON.parse(body || '{}') as { nodes?: { code: string; site?: string }[] }
        const nodes = (b.nodes ?? []).filter((n) => n && typeof n.code === 'string')
        for (const n of nodes) businessRegister(n.code, n.site ?? 'Gqeberha')
        return json(200, { ok: true, count: businessNodes.size })
      } catch {
        return json(400, { ok: false, error: 'invalid body' })
      }
    })
    return
  }
  if (req.method === 'POST' && url.pathname === '/business/deregister') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      let code = ''
      try { code = JSON.parse(body || '{}').code ?? '' } catch { /* default */ }
      const removed = businessDeregister(code)
      return json(200, { ok: true, removed })
    })
    return
  }
  if (req.method === 'POST' && url.pathname === '/business/anomaly') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      let code = ''
      try { code = JSON.parse(body || '{}').code ?? '' } catch { /* default */ }
      const result = businessAnomaly(code)
      return json(result.ok ? 200 : 404, result)
    })
    return
  }
  if (req.method === 'POST' && url.pathname === '/business/append') {
    // HMAC auth (production gap fix): only authorized producers may append.
    // The shared token lives in KARIEGA_APPEND_TOKEN (env). Prototype default
    // 'kariega-dev-token' — logged once on boot if unset. The ingestion service
    // + the Next.js business routes send this as the `x-kariega-token` header.
    const expectedToken = process.env.KARIEGA_APPEND_TOKEN || 'kariega-dev-token'
    const sentToken = req.headers['x-kariega-token']
    if (!sentToken || sentToken !== expectedToken) {
      return json(401, { ok: false, error: 'unauthorized — invalid or missing x-kariega-token (KARIEGA_APPEND_TOKEN)' })
    }
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const b = JSON.parse(body || '{}') as { type?: string; source?: string; actor?: string; sim?: boolean; payload?: Record<string, unknown> }
        if (!b.type) return json(400, { ok: false, error: 'missing receipt type' })
        const { seq, entry } = commitBusiness(b.type, b.source ?? 'command-center', b.actor ?? 'console operator', b.payload ?? {}, b.sim === true)
        syncNext({ receipt: b.type, seq })
        return json(200, { ok: true, seq, entry })
      } catch (err) {
        return json(400, { ok: false, error: String(err) })
      }
    })
    return
  }
  json(404, { error: 'not found' })
})

// ── Business layer (Command Center · v2) ──────────────────────────────────────
// The engine is the simulated-telemetry authority for the BUSINESS edge nodes
// too (No-Primitives Law: values are generated here, SIM-tagged in the chain
// and on the wire — never fabricated in the UI). Next.js owns the durable
// business registry (Prisma); the engine owns the live wire + the chain.
interface BusinessNodeRT {
  code: string
  site: string
  temp: number
  anomalyTicks: number // >0 → thermal drill in progress (SIM)
  breachActive: boolean
}
const businessNodes = new Map<string, BusinessNodeRT>()

function businessRegister(code: string, site: string) {
  if (!businessNodes.has(code)) {
    businessNodes.set(code, { code, site, temp: 46 + Math.random() * 8, anomalyTicks: 0, breachActive: false })
  }
  const n = businessNodes.get(code)!
  n.site = site
  return n
}

function businessDeregister(code: string) {
  return businessNodes.delete(code)
}

function businessAnomaly(code: string): { ok: boolean; message?: string; error?: string } {
  const n = businessNodes.get(code)
  if (!n) return { ok: false, error: `unknown business node ${code}` }
  n.anomalyTicks = 26 // ~52s of elevated temps, then natural decay — a drill, not a brick
  return { ok: true, message: `thermal drill injected on ${code} — APU temp will cross 85°C (SIM)` }
}

/**
 * Business WORM append — the Next.js business routes proxy every receipt here.
 * v2.1: appendDedup — external producer payloads are fingerprinted
 * (VVU-DEDUP-v1, the (box_serial, msg_seq) UNIQUE-equivalent). A re-delivered
 * payload inside the 15-min dedup window is idempotent: it returns the
 * ORIGINAL seq instead of minting a duplicate entry (the epoch-0 corruption
 * class: ingest restart → re-POST → duplicate seqs). Internal engine receipts
 * (heartbeats, ticks — time-varying, single-writer owned) use commit().
 */
function commitBusiness(type: string, source: string, actor: string, payload: Record<string, unknown>, sim: boolean) {
  const { duplicate, seq, entry } = chain.appendDedup(
    { type, source, ...payload, ...(sim ? { sim: true } : {}) },
    { actor, engine: 'kariega-engine', ...(sim ? { sim: true } : {}) },
  )
  if (duplicate) {
    // re-delivery — the entry is already on chain; do NOT broadcast a second
    // chain:append (the UI would render a ghost commit). Report it honestly.
    console.log(`[chain] DEDUP: ${type} from ${source} is a re-delivery of seq ${seq} — no new entry`)
    return { seq, entry, duplicate }
  }
  if (entry) io.emit('chain:append', entry)
  return { seq, entry, duplicate }
}

function businessTick() {
  const arr = [...businessNodes.values()]
  if (!arr.length) return
  for (const n of arr) {
    if (n.anomalyTicks > 0) {
      n.anomalyTicks -= 1
      const target = 89 + Math.random() * 5 // drill band: 89–94°C
      n.temp += (target - n.temp) * 0.45
    } else {
      n.temp += (50 - n.temp) * 0.08 + (Math.random() - 0.5) * 1.7 // pull to 50°C baseline
    }
    n.temp = Math.min(97, Math.max(35, n.temp))
    const breaching = n.temp > 85
    if (breaching && !n.breachActive) {
      n.breachActive = true
      commit(RECEIPT_TYPES.THERMAL_BREACH, {
        reason: REASONS.APU_TEMP_EXCEEDED,
        node: n.code,
        temp: Number(n.temp.toFixed(1)),
        threshold: 85,
        action: 'FAIL_CLOSED lock — Class A TOTP override required',
      }, { sim: true })
      io.emit('business:breach', { code: n.code, temp: Number(n.temp.toFixed(1)), reason: 'APU_TEMP' })
    }
    if (!breaching && n.breachActive) {
      n.breachActive = false // thermal recovered — the lock state machine (client/server) still demands the override trail
    }
  }
  io.emit('business:tick', {
    ts: Date.now(),
    sim: true,
    nodes: arr.map((n) => ({ code: n.code, site: n.site, temp: Number(n.temp.toFixed(1)), breaching: n.temp > 85 })),
  })
}

// ── Socket.io (port 3011 — path '/', the gateway-required pattern) ─────────
const wsServer = createServer()
const io = new Server(wsServer, {
  path: '/',
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000,
})

io.on('connection', (socket) => {
  socket.emit('engine:snapshot', snapshot())
})

// ── Pipeline hooks ──────────────────────────────────────────────────────────
const hooks: PipelineRunHooks = {
  commitReceipt: (payload) => commit(payload.type as string, payload),
  broadcast: (event, payload) => io.emit(event, payload),
  syncNext,
}

async function startPipeline(trigger: string) {
  const result = await pipeline.run(hooks, trigger)
  if (result.status !== 'failed' && result.modelVersion > 0) {
    // retrain resets drift (new version, new baseline)
    drift.currentMap = 0.847
    drift.baselineMap = 0.847
    drift.alert = false
    drift.history = []
    io.emit('drift:tick', driftInfo())
  }
  return result
}

// ── Scenario scheduler (SIM estate choreography — auto demo) ───────────────
// Cycle 240s: healthy → pipe leak (30–75s) → sensor fault (100–185s incl.
// ack) → overcurrent/breaker (205–235s) → healthy.
interface ScenarioStep { at: number; action: string; target?: string }
const SCENARIO: ScenarioStep[] = [
  { at: 30, action: 'leak-start' },
  { at: 75, action: 'leak-stop' },
  { at: 100, action: 'fault', target: 'plc_tap_PRESS-L02_thermal' },
  { at: 165, action: 'restore', target: 'plc_tap_PRESS-L02_thermal' },
  { at: 185, action: 'auto-ack', target: 'PRESS-L02' },
  { at: 205, action: 'overcurrent-start' },
  { at: 222, action: 'overcurrent-stop' },
  { at: 235, action: 'breaker-reset', target: 'TEST-S01' },
]
const CYCLE_MS = 240_000
const scenarioStart = Date.now()
const processed = new Set<string>()

function scenarioStep(now: number) {
  const elapsed = (now - scenarioStart) % CYCLE_MS
  const cycleIndex = Math.floor((now - scenarioStart) / CYCLE_MS)
  for (const step of SCENARIO) {
    const key = `${cycleIndex}:${step.at}`
    if (processed.has(key)) continue
    if (elapsed >= step.at * 1000) {
      processed.add(key)
      applySimulate(step.action, step.target ?? '')
      console.log(`[scenario] ${step.action}${step.target ? ` → ${step.target}` : ''} (cycle ${cycleIndex})`)
    }
  }
}

function applySimulate(action: string, target: string): { ok: boolean; message?: string; error?: string } {
  const findSensor = (id: string): SensorRuntime | null => {
    for (const st of estate.sites) for (const a of st.assets) {
      const s = a.sensors.find((sn) => sn.def.id === id)
      if (s) return s
    }
    return null
  }
  switch (action) {
    case 'fault': {
      const s = findSensor(target)
      if (!s) return { ok: false, error: `unknown sensor ${target}` }
      s.faulted = true
      return { ok: true, message: `fault injected on ${target} — SENSOR_ABSENT receipt follows in ≤15s` }
    }
    case 'restore': {
      const s = findSensor(target)
      if (!s) return { ok: false, error: `unknown sensor ${target}` }
      s.faulted = false
      s.lastGoodAt = Date.now() // reading resumed — SENSOR_ABSENT (reverification required)
      return { ok: true, message: `reading resumed on ${target} — operator ack required for LIVE` }
    }
    case 'leak-start': {
      estate.pipeLeakActive = true
      return { ok: true, message: 'DMA leak scenario started — LEAK_ACTIVE receipt follows after 5s threshold' }
    }
    case 'leak-stop': {
      estate.pipeLeakActive = false
      // snap derived-sensor walks back to baseline so the estate visibly recovers
      for (const st of estate.sites) for (const a of st.assets) {
        if (a.def.type === 'PIPE') for (const s of a.sensors) {
          if (s.def.metric === 'flow_out' || s.def.metric === 'acoustic') s.current = s.def.base
        }
      }
      return { ok: true, message: 'DMA leak scenario stopped' }
    }
    case 'overcurrent-start': {
      estate.overcurrentActive = true
      return { ok: true, message: 'overcurrent scenario on TEST-S01 — BREAKER_TRIPPED receipt follows' }
    }
    case 'overcurrent-stop': {
      estate.overcurrentActive = false
      for (const st of estate.sites) for (const a of st.assets) {
        for (const s of a.sensors) {
          if (s.def.metric === 'current') s.current = s.def.base
        }
      }
      return { ok: true, message: 'overcurrent scenario stopped — breaker remains tripped until reset' }
    }
    case 'breaker-reset': {
      const asset = findAsset(target)
      if (!asset) return { ok: false, error: `unknown asset ${target}` }
      asset.breakerTripped = false
      asset.breakerReceiptEmitted = false
      asset.faultReason = null
      commit(RECEIPT_TYPES.BREAKER_RECEIPT, { reason: REASONS.BREAKER_TRIPPED, breaker_state: 'RESET', asset_id: asset.def.id, operator: 'SIM supervisor' })
      return { ok: true, message: `breaker reset on ${target}` }
    }
    case 'auto-ack': {
      const asset = findAsset(target)
      if (!asset) return { ok: false, error: `unknown asset ${target}` }
      asset.acknowledgedRecovery = true
      commit(RECEIPT_TYPES.ABSENCE_RECEIPT, { reason: REASONS.RECOVERY_ACKNOWLEDGED, asset_id: asset.def.id, operator: 'SIM supervisor' })
      return { ok: true, message: `recovery acknowledged (SIM supervisor) on ${target}` }
    }
    case 'drift-burst': {
      drift.currentMap = Math.max(0.5, drift.currentMap - 0.03)
      return { ok: true, message: 'drift burst injected — DRIFT_RECEIPT follows when threshold crossed' }
    }
    default:
      return { ok: false, error: `unknown action ${action}` }
  }
}

function findAsset(id: string): AssetRuntime | null {
  for (const st of estate.sites) {
    const a = st.assets.find((x) => x.def.id === id)
    if (a) return a
  }
  return null
}

// ── The telemetry loop (1s) — fail-closed discipline ────────────────────────
function estateTick() {
  tickCount += 1
  const now = Date.now()
  scenarioStep(now)

  const deriveCtx = { pipeLeakActive: estate.pipeLeakActive, overcurrentActive: estate.overcurrentActive }

  // 1 · read sensors + advance fail-closed state machine
  for (const site of estate.sites) {
    for (const asset of site.assets) {
      for (const sensor of asset.sensors) {
        const prev = sensor.state
        const reading = readSensor(sensor, deriveCtx, now)
        if (reading !== null) {
          sensor.value = reading
          if (sensor.state === 'FAIL_CLOSED') {
            sensor.state = 'SENSOR_ABSENT' // new reading arrived — reverification + operator ack still required
          } else if (sensor.state === 'SENSOR_ABSENT' && sensor.failClosedEmitted) {
            // came through FAIL_CLOSED — LIVE restores only after operator ack + chain reverification
            if (asset.acknowledgedRecovery) {
              const v = verifyChainObject(chain.raw(), chain.identity.publicKey)
              if (v.ok) {
                sensor.state = 'LIVE'
                sensor.failClosedEmitted = false
              }
            }
            // not yet acknowledged → stays SENSOR_ABSENT (no auto-recovery, no fabricated value)
          } else if (sensor.state === 'SENSOR_ABSENT' && !sensor.failClosedEmitted) {
            sensor.state = 'LIVE' // stale-window resumption (<60s): new reading within 60s → LIVE
          } else {
            sensor.state = 'LIVE'
          }
        } else {
          sensor.value = null
          sensor.state = sensorState(sensor, now)
        }

        // receipts on transitions — absence receipts fire only when the sensor is ACTUALLY silent
        if (reading === null && prev !== 'SENSOR_ABSENT' && sensor.state === 'SENSOR_ABSENT') {
          commit(RECEIPT_TYPES.ABSENCE_RECEIPT, {
            reason: REASONS.SENSOR_ABSENT,
            absent_metrics: [sensor.def.id],
            asset_id: asset.def.id,
            site_id: site.def.id,
            last_good_at: sensor.lastGoodAt ? new Date(sensor.lastGoodAt).toISOString() : null,
            last_good_seq: sensor.lastGoodSeq ?? null,
          })
        }
        if (prev !== 'FAIL_CLOSED' && sensor.state === 'FAIL_CLOSED') {
          commit(RECEIPT_TYPES.HEARTBEAT, {
            reason: REASONS.NO_DATA_60S,
            asset_id: asset.def.id,
            absent_metrics: [sensor.def.id],
            last_good_at: sensor.lastGoodAt ? new Date(sensor.lastGoodAt).toISOString() : null,
          })
          asset.acknowledgedRecovery = false // recovery requires explicit operator acknowledgement
          sensor.failClosedEmitted = true
        }
        if (sensor.state === 'LIVE' && prev === 'SENSOR_ABSENT') {
          sensor.lastGoodSeq = chain.seq
        }
      }
    }
  }

  // 2 · leak + breaker detection + asset aggregation
  for (const site of estate.sites) {
    for (const asset of site.assets) {
      const prevAssetState = asset.state
      // LEAK_ACTIVE: flow_in - flow_out > threshold for >5s continuously (PIPE assets)
      if (asset.def.type === 'PIPE') {
        const fin = asset.sensors.find((s) => s.def.metric === 'flow_in')
        const fout = asset.sensors.find((s) => s.def.metric === 'flow_out')
        if (fin?.value != null && fout?.value != null) {
          const diff = fin.value - fout.value
          if (diff > 5.0) {
            if (asset.leakStartedAt == null) asset.leakStartedAt = now
            else if (now - asset.leakStartedAt > 5000 && !asset.leakReceiptEmitted) {
              asset.leakReceiptEmitted = true
              commit(RECEIPT_TYPES.LEAK_RECEIPT, {
                reason: REASONS.LEAK_ACTIVE,
                asset_id: asset.def.id,
                pipe: 'DN300',
                flow_in: fin.value,
                flow_out: fout.value,
                missing: Number(diff.toFixed(2)),
                intensity: Math.min(100, Math.round((diff / fin.value) * 100)),
              })
            }
          } else {
            asset.leakStartedAt = null
            asset.leakReceiptEmitted = false
          }
        } else {
          asset.leakStartedAt = null
        }
      }
      // BREAKER_TRIPPED: overcurrent on assets with a current sensor above limit
      if (asset.def.currentLimit != null && !asset.breakerTripped) {
        const cur = asset.sensors.find((s) => s.def.metric === 'current')
        if (cur?.value != null && cur.value > asset.def.currentLimit) {
          asset.breakerTripped = true
          asset.breakerReceiptEmitted = true
          commit(RECEIPT_TYPES.BREAKER_RECEIPT, {
            reason: REASONS.BREAKER_TRIPPED,
            asset_id: asset.def.id,
            current: cur.value,
            limit: asset.def.currentLimit,
            breaker_state: 'TRIPPED',
          })
        }
      }

      // aggregate asset state (worst sensor state; leak/breaker override)
      const sensorStates = asset.sensors.map((s) => s.state)
      let aggregated: Asset['state'] = 'LIVE'
      if (sensorStates.includes('FAIL_CLOSED')) aggregated = 'FAIL_CLOSED'
      else if (sensorStates.includes('SENSOR_ABSENT')) aggregated = 'SENSOR_ABSENT'
      if (asset.leakReceiptEmitted && asset.leakStartedAt != null) aggregated = 'LEAK_ACTIVE'
      if (asset.breakerTripped) aggregated = 'BREAKER_TRIPPED'

      asset.state = aggregated
      asset.faultReason = aggregated === 'FAIL_CLOSED' ? `${REASONS.NO_DATA_60S} · ${asset.sensors.find((s) => s.state === 'FAIL_CLOSED')?.def.id ?? ''}`
        : aggregated === 'SENSOR_ABSENT' ? `${REASONS.SENSOR_ABSENT} · ${asset.sensors.find((s) => s.state === 'SENSOR_ABSENT')?.def.id ?? ''}`
        : aggregated === 'LEAK_ACTIVE' ? `${REASONS.LEAK_ACTIVE} · DN300 · flow deficit > 5 L/s`
        : aggregated === 'BREAKER_TRIPPED' ? `${REASONS.BREAKER_TRIPPED} · overcurrent`
        : null

      if (prevAssetState !== asset.state) {
        io.emit('asset:state', { assetId: asset.def.id, state: asset.state, faultReason: asset.faultReason })
      }
    }
  }

  // 3 · per-site TELEMETRY batch (staggered cadence, sim-tagged)
  estate.sites.forEach((site, siteIndex) => {
    if (tickCount % Math.round(WINDOWS.TELEMETRY_BATCH_MS / 1000) !== (siteIndex + 1) % Math.round(WINDOWS.TELEMETRY_BATCH_MS / 1000)) return
    const metrics: Record<string, Record<string, number>> = {}
    const absent: string[] = []
    for (const asset of site.assets) {
      for (const sensor of asset.sensors) {
        if (sensor.value != null && sensor.state === 'LIVE') {
          metrics[asset.def.id] = metrics[asset.def.id] ?? {}
          metrics[asset.def.id][sensor.def.metric] = sensor.value
        } else {
          absent.push(sensor.def.id)
        }
      }
    }
    commit(RECEIPT_TYPES.TELEMETRY, {
      source: `plc_tap_${site.def.code}`,
      site_id: site.def.id,
      metrics,
      absent_metrics: absent,
      batch: true,
    })
  })

  // 4 · engine heartbeat every 60s — proves the engine is alive even when LIVE
  if (now - lastHeartbeatAt > WINDOWS.HEARTBEAT_MS) {
    lastHeartbeatAt = now
    commit(RECEIPT_TYPES.HEARTBEAT, { reason: REASONS.LIVENESS, source: 'searm_engine', assets: estate.sites.reduce((n, s) => n + s.assets.length, 0) })
  }

  // 5 · broadcast estate tick
  io.emit('estate:tick', {
    ts: now,
    sites: estate.sites.map((st) => ({
      id: st.def.id,
      assets: st.assets.map((a) => ({
        id: a.def.id,
        state: a.state,
        faultReason: a.faultReason,
        breakerTripped: a.breakerTripped,
        acknowledgedRecovery: a.acknowledgedRecovery,
        sensors: a.sensors.map((sn) => ({ id: sn.def.id, value: sn.value, state: sn.state, lastGoodAt: sn.lastGoodAt ? new Date(sn.lastGoodAt).toISOString() : null })),
      })),
    })),
  })
}

// ── Secondary loops ─────────────────────────────────────────────────────────
setInterval(() => {
  mesh.tickMesh(pipeline.running, false)
  io.emit('agents:tick', mesh.agents)
}, 5000)

setInterval(() => {
  // drift random walk (downward bias)
  drift.currentMap = Math.max(0.55, drift.currentMap - 0.0011 + (Math.random() - 0.5) * 0.0006)
  drift.history.push(Number(driftScore().toFixed(3)))
  if (drift.history.length > 120) drift.history.shift()
  const score = driftScore()
  if (score > drift.threshold && !drift.alert) {
    drift.alert = true
    commit(RECEIPT_TYPES.DRIFT_RECEIPT, {
      reason: REASONS.DRIFT_DETECTED,
      model_id: drift.modelId,
      baseline_mAP50: drift.baselineMap,
      current_mAP50: Number(drift.currentMap.toFixed(3)),
      drift_score: Number(score.toFixed(3)),
      threshold: drift.threshold,
      action: 'retrain recommended — run the six-phase pipeline',
    })
  } else if (score <= drift.threshold && drift.alert) {
    drift.alert = false
  }
  io.emit('drift:tick', driftInfo())
}, 5000)

setInterval(() => {
  events.tick({
    commitReceipt: (payload, metaExtra) => ({ seq: commit(payload.type as string, payload, metaExtra).seq }),
    broadcast: (event, payload) => io.emit(event, payload),
    syncNext,
  }, Date.now())
}, 3200)

setInterval(estateTick, 1000)

// ── Business telemetry loop (2s — APU temps for the Command Center grid) ────
setInterval(businessTick, 2000)

// ── Snapshot ────────────────────────────────────────────────────────────────
function snapshot(): EngineSnapshot {
  const sitesWire = estateSitesSnapshot(estate) as unknown as Site[]
  return {
    bootedAt,
    sim: true,
    estate: sitesWire,
    agents: mesh.agents.map((a) => ({ ...a })),
    pipeline: pipeline.info(),
    events: events.recent(60),
    drift: [driftInfo()],
    chain: chain.meta(),
    windows: { staleMs: WINDOWS.STALE_MS, failClosedMs: WINDOWS.FAIL_CLOSED_MS, heartbeatMs: WINDOWS.HEARTBEAT_MS },
    business: { nodes: [...businessNodes.values()].map((n) => ({ code: n.code, site: n.site, temp: Number(n.temp.toFixed(1)), breaching: n.temp > 85 })) },
  }
}

// ── Boot ────────────────────────────────────────────────────────────────────
commit(RECEIPT_TYPES.HEARTBEAT, { reason: REASONS.LIVENESS, source: 'searm_engine', booted: true, version: 'kariega-engine 1.0.0' })
wsServer.listen(WS_PORT, () => {
  console.log(`KARIEGA ENGINE · MLOps C&C — websocket :${WS_PORT} (path '/') · api :${API_PORT}`)
  console.log(`  chain: ${chain.meta().chainPath} (${chain.entriesCount} entries · head ${chain.head.slice(0, 12)}…)`)
  console.log(`  estate: ${estate.sites.length} sites · ${estate.sites.reduce((n, s) => n + s.assets.length, 0)} assets (SIM)`)
  console.log(`  fail-closed windows: ${WINDOWS.STALE_MS / 1000}s SENSOR_ABSENT · ${WINDOWS.FAIL_CLOSED_MS / 1000}s FAIL_CLOSED`)
  console.log(`  pipeline: ${PIPELINE.PHASES.length} phases · threshold ${PIPELINE.CONFIDENCE_THRESHOLD}`)
})
apiServer.listen(API_PORT)
