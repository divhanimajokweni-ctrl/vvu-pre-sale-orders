// ============================================================================
// KARIEGA · edge ingestion service — the bridge between the wire and the chain
//
// Ports:
//   · 1883 — aedes MQTT broker (SIM + EDGE publishers)
//   · 3013 — socket.io server (path '/'), broadcasts live telemetry + WORM
//            receipts to dashboards (browser connects via the Caddy gateway
//            with ?XTransformPort=3013)
//   · 3014 — health HTTP endpoint (GET /health)
//
// Data flow:
//   ESP32 / SIM publisher
//     → MQTT broker :1883
//     → subscriber (kariega-ingest-<pid>, QoS 1, clean:false for durability)
//       · telemetry → telemetry.jsonl (batched 50/5s) + io.emit('telemetry')
//       · alarm     → bridgeToWorm() → POST :3012/business/append (x-kariega-token)
//                     → io.emit('worm_receipt' | 'worm_bridge_failed')
//
// The ingestion service NEVER writes to chain.jsonl directly — only the engine
// appends to the chain (single-writer invariant). A failed bridge is honest:
// the alarm stays in telemetry.jsonl but is reported as not-on-chain.
// ============================================================================

import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { Server } from 'socket.io'
import mqtt from 'mqtt'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { startBroker } from './lib/broker'
import { bridgeToWorm, getBridgeStats } from './lib/bridge'

const BROKER_URL = 'mqtt://127.0.0.1:1883'
const IO_PORT = 3013
const HEALTH_PORT = 3014
const DB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'db')
const TELEMETRY_FILE = path.join(DB_DIR, 'telemetry.jsonl')

const SUBSCRIPTIONS = ['kariega/+/+/+/telemetry/#', 'kariega/+/+/+/alarm']
const BATCH_MAX = 50
const BATCH_FLUSH_MS = 5000

const startedAt = Date.now()
let telemetryCount = 0
let subscriberConnected = false

// ── telemetry.jsonl batcher (append-only raw time-series store) ──────────────
const batch: string[] = []
let flushTimer: NodeJS.Timeout | null = null

function ensureStore(): void {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true })
  if (!fs.existsSync(TELEMETRY_FILE)) fs.writeFileSync(TELEMETRY_FILE, '')
}

function scheduleFlush(): void {
  if (flushTimer) return
  flushTimer = setTimeout(flushBatch, BATCH_FLUSH_MS)
}

function flushBatch(): void {
  flushTimer = null
  if (batch.length === 0) return
  const blob = batch.join('')
  batch.length = 0
  try {
    fs.appendFileSync(TELEMETRY_FILE, blob)
  } catch (err) {
    console.log(`[batch] flush FAILED: ${err instanceof Error ? err.message : String(err)} (${blob.length} bytes lost from disk write — telemetry still broadcast over socket.io)`)
  }
}

function bufferTelemetryLine(line: string): void {
  ensureStore()
  batch.push(line.endsWith('\n') ? line : line + '\n')
  if (batch.length >= BATCH_MAX) flushBatch()
  else scheduleFlush()
}

// ── main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log(`INGESTION SERVICE · socket.io :${IO_PORT} · MQTT subscriber → WORM bridge`)

  // 1. start the aedes broker + SIM publishers (:1883)
  const broker = await startBroker()

  // 2. socket.io server (:3013, path '/') — fan-out to dashboards
  const ioServer = createServer()
  const io = new Server(ioServer, { path: '/', cors: { origin: '*' } })
  await new Promise<void>((resolve) => ioServer.listen(IO_PORT, resolve))
  console.log(`[io] socket.io listening on :${IO_PORT} (path '/')`)
  io.on('connection', (socket) => {
    console.log(`[io] dashboard connected: ${socket.id}`)
    socket.emit('ingestion:hello', { ok: true, uptime: Date.now() - startedAt })
  })

  // 3. MQTT subscriber — QoS 1, clean:false (broker-side session durability)
  const subscriber = mqtt.connect(BROKER_URL, {
    clientId: `kariega-ingest-${process.pid}`,
    clean: false,
    keepalive: 30,
    reconnectPeriod: 2000,
  })

  subscriber.on('connect', () => {
    subscriberConnected = true
    subscriber.subscribe(SUBSCRIPTIONS, { qos: 1 }, (err, granted) => {
      if (err) {
        console.log(`[sub] subscribe FAILED: ${err.message}`)
        return
      }
      const topics = (granted ?? []).map((g) => g.topic)
      console.log(`[sub] connected · clientId=kariega-ingest-${process.pid} · clean=false · QoS 1 · topics=${JSON.stringify(topics)}`)
    })
  })

  subscriber.on('reconnect', () => {
    console.log('[sub] reconnecting to broker…')
  })

  subscriber.on('error', (err) => {
    console.log(`[sub] error: ${err.message}`)
  })

  subscriber.on('offline', () => {
    subscriberConnected = false
    console.log('[sub] offline (broker unreachable — fail-closed, no fabrication)')
  })

  subscriber.on('message', (topic, payload) => {
    const raw = payload.toString('utf8')
    let parsed: Record<string, unknown> = {}
    try { parsed = JSON.parse(raw) } catch {
      console.log(`[sub] non-JSON payload on ${topic} — dropping (No-Primitives: not fabricated)`)
      return
    }

    // alarm → WORM bridge (critical path)
    if (topic.endsWith('/alarm')) {
      const alarm = { topic, ...parsed }
      console.log(`[sub] ALARM on ${topic} · provenance=${parsed.provenance ?? '?'} · bridging to WORM`)
      io.emit('alarm', alarm)
      bridgeToWorm(parsed)
        .then((res) => {
          if (res.ok && typeof res.seq === 'number') {
            io.emit('worm_receipt', { seq: res.seq, alarm })
          } else {
            io.emit('worm_bridge_failed', { error: res.error ?? 'unknown', alarm })
          }
        })
        .catch((err) => {
          const error = err instanceof Error ? err.message : String(err)
          io.emit('worm_bridge_failed', { error, alarm })
          console.log(`[bridge] unexpected throw: ${error}`)
        })
      return
    }

    // telemetry → jsonl batcher + socket.io fan-out
    telemetryCount += 1
    const record = { topic, ...parsed, receivedAt: new Date().toISOString() }
    bufferTelemetryLine(JSON.stringify(record))
    io.emit('telemetry', record)
  })

  // 4. health HTTP server (:3014)
  const healthServer = createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/health' || req.url === '/')) {
      const stats = getBridgeStats()
      const body = {
        ok: true,
        uptime: Date.now() - startedAt,
        broker: 'aedes :1883',
        subscriber: subscriberConnected ? 'connected' : 'disconnected',
        telemetryLines: telemetryCount,
        wormBridgeSeq: stats.lastSeq,
        wormBridgedCount: stats.bridgedCount,
        wormFailedCount: stats.failedCount,
        sim: true,
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
      return
    }
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'not found' }))
  })
  await new Promise<void>((resolve) => healthServer.listen(HEALTH_PORT, resolve))
  console.log(`[health] GET /health on :${HEALTH_PORT}`)

  // 5. graceful shutdown
  let shuttingDown = false
  const shutdown = async (sig: string) => {
    if (shuttingDown) return
    shuttingDown = true
    console.log(`\n[shutdown] ${sig} received — closing ingestion service`)

    flushBatch() // flush any buffered telemetry before exit
    try { subscriber.end(true) } catch { /* ignore */ }
    try { io.close() } catch { /* ignore */ }
    await new Promise<void>((resolve) => healthServer.close(() => resolve()))
    try { await broker.close() } catch (err) { console.log(`[shutdown] broker close: ${err instanceof Error ? err.message : String(err)}`) }

    console.log('[shutdown] complete — exit')
    process.exit(0)
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

main().catch((err) => {
  console.error(`[fatal] ${err instanceof Error ? err.stack : String(err)}`)
  process.exit(1)
})
