// ============================================================================
// KARIEGA · edge ingestion — in-process MQTT broker (aedes) + SIM publishers
//
// Owns TCP :1883 (aedes) and the SIM telemetry publishers. Every SIM message
// carries provenance: 'SIM' (No-Primitives Law — the estate is demo-tagged).
// Real EDGE hardware would publish to the same broker on the same topics; the
// only difference is provenance: 'EDGE'. Nothing here ever touches chain.jsonl
// directly — alarms flow out via the bridge to the engine's /business/append.
// ============================================================================

import net from 'node:net'
import { Aedes } from 'aedes'
import mqtt from 'mqtt'

const BROKER_PORT = 1883
const BROKER_URL = `mqtt://127.0.0.1:${BROKER_PORT}`

// Alarm fire-rate: the spec targets ~1-in-40 ticks for a realistic cadence, but
// the estate is SIM/demo and the alarm→WORM bridge must be observable during
// verification. Default 1-in-8 so the bridge fires within ~25s; tune via env.
const ALARM_RATE = Number(process.env.KARIEGA_ALARM_RATE ?? 8)

interface BrokerHandle {
  close(): Promise<void>
}

function isoNow(): string {
  return new Date().toISOString()
}

function rand(min: number, max: number): number {
  return Number((min + Math.random() * (max - min)).toFixed(2))
}

/**
 * Start the aedes MQTT broker on :1883 plus the SIM publishers. Returns a
 * handle whose close() tears everything down in order.
 */
export async function startBroker(): Promise<BrokerHandle> {
  const aedes = await Aedes.createBroker({ id: 'kariega-broker' })
  const server = net.createServer(aedes.handle)

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(BROKER_PORT, () => {
      server.removeListener('error', reject)
      resolve()
    })
  })

  console.log(`INGESTION BROKER · MQTT :${BROKER_PORT} · aedes ready (id=${aedes.id})`)

  aedes.on('client', (client) => {
    // noisy on hot-reload; keep at debug-level by only logging non-SIM clients
    if (client && !String(client.id).startsWith('kariega-sim')) {
      console.log(`[broker] client connected: ${client.id}`)
    }
  })
  aedes.on('clientError', (client, err) => {
    console.log(`[broker] clientError ${client?.id ?? '?'}: ${err.message}`)
  })

  // ── SIM publisher 1: Struandale hydro tank (acoustic + pressure every 3s) ──
  const tank = mqtt.connect(BROKER_URL, { clientId: 'kariega-sim-publisher-tank', clean: true })
  const TANK_ACOUSTIC = 'kariega/struandale/hydro/IMSAF-WTR-TANK-001/telemetry/acoustic_db'
  const TANK_PRESSURE = 'kariega/struandale/hydro/IMSAF-WTR-TANK-001/telemetry/pressure_kpa'
  const TANK_ALARM = 'kariega/struandale/hydro/IMSAF-WTR-TANK-001/alarm'

  await new Promise<void>((resolve) => tank.once('connect', () => resolve()))

  let tick = 0
  const tankTimer = setInterval(() => {
    tick += 1
    const ts = isoNow()
    const acoustic = rand(38, 46)
    const pressure = rand(405, 415)
    tank.publish(TANK_ACOUSTIC, JSON.stringify({ value: acoustic, unit: 'dB', provenance: 'SIM', ts }), { qos: 1 })
    tank.publish(TANK_PRESSURE, JSON.stringify({ value: pressure, unit: 'kPa', provenance: 'SIM', ts }), { qos: 1 })

    // Occasional acoustic-spike alarm → bridges to WORM via index.ts subscriber
    if (tick % ALARM_RATE === 0) {
      const spike = rand(72, 78)
      tank.publish(
        TANK_ALARM,
        JSON.stringify({
          severity: 'WARN',
          reason: 'acoustic spike',
          acoustic_db: spike,
          threshold: 70,
          provenance: 'SIM',
          ts,
        }),
        { qos: 1 },
      )
      console.log(`[sim] ALARM published · acoustic_db=${spike} · provenance=SIM (tick ${tick}, 1-in-${ALARM_RATE})`)
    }
  }, 3000)

  // ── SIM publisher 2: Gqeberha perimeter camera node (confidence every 5s) ──
  const cam = mqtt.connect(BROKER_URL, { clientId: 'kariega-sim-publisher-cam', clean: true })
  const CAM_CONF = 'kariega/gqeberha/perimeter/CAM-05/telemetry/confidence'

  await new Promise<void>((resolve) => cam.once('connect', () => resolve()))

  const camTimer = setInterval(() => {
    const ts = isoNow()
    const conf = rand(0.6, 0.9)
    cam.publish(CAM_CONF, JSON.stringify({ value: conf, provenance: 'SIM', ts }), { qos: 1 })
  }, 5000)

  console.log(`SIM publishers active · provenance=SIM · estate is demo (No-Primitives Law) · alarm rate 1-in-${ALARM_RATE}`)

  return {
    async close(): Promise<void> {
      clearInterval(tankTimer)
      clearInterval(camTimer)
      try { tank.end(true) } catch { /* ignore */ }
      try { cam.end(true) } catch { /* ignore */ }
      await new Promise<void>((resolve) => server.close(() => resolve()))
      try { aedes.close() } catch { /* ignore */ }
      console.log('[broker] closed')
    },
  }
}
