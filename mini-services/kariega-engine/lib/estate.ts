// ============================================================================
// KARIEGA ENGINE · Estate — the simulated industrial estate (SIM-tagged)
//
// The No-Primitives Law applies even to simulation: every value carries
// `sim: true` in the payload, `meta.sim: true` in the ledger, and the UI shows
// a SIM badge. Nothing here pretends to be LIVE telemetry.
//
// Estate: 4 sites — press & stamping, weld & fabrication, test & conformance,
// municipal water DMA. Fail-closed windows: 15s SENSOR_ABSENT, 60s FAIL_CLOSED.
// ============================================================================

import type { Asset, SensorReading, Site } from '../../../src/lib/kariega/types'
import { WINDOWS } from '../../../src/lib/kariega/vocabulary'

// ── Deterministic PRNG (mulberry32) — reproducible estate walks ────────────
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

// ── Sensor definition ───────────────────────────────────────────────────────
interface SensorDef {
  id: string
  metric: string
  unit: string
  base: number
  jitter: number
  min: number
  max: number
  walk: number
  // derived sensors
  derive?: (ctx: SensorDeriveCtx) => number | null
}

interface SensorDeriveCtx {
  pipeLeakActive: boolean
  overcurrentActive: boolean
}

interface AssetDef {
  id: string
  name: string
  type: string
  sensors: SensorDef[]
  breaker?: boolean
  currentLimit?: number
}

interface SiteDef {
  id: string
  name: string
  code: string
  kind: 'industrial' | 'municipal'
  assets: AssetDef[]
}

const vibration = (asset: string): SensorDef => ({ id: `plc_tap_${asset}_vib`, metric: 'vibration', unit: 'mm/s', base: 1.4, jitter: 0.25, min: 0.4, max: 3.2, walk: 0.08 })
const thermal = (asset: string): SensorDef => ({ id: `plc_tap_${asset}_thermal`, metric: 'thermal', unit: '°C', base: 44, jitter: 1.2, min: 36, max: 58, walk: 0.25 })

export const SITE_DEFS: SiteDef[] = [
  {
    id: 'SITE-STN-01',
    name: 'Struandale North · Press & Stamping',
    code: 'STN-01',
    kind: 'industrial',
    assets: [
      {
        id: 'PRESS-L01', name: 'Press Line 01', type: 'PRESS_LINE',
        sensors: [
          vibration('PRESS-L01'),
          thermal('PRESS-L01'),
          { id: `plc_tap_PRESS-L01_cycle`, metric: 'cycle_count', unit: 'cycles', base: 1840, jitter: 0, min: 0, max: 1e9, walk: 6 },
        ],
      },
      { id: 'PRESS-L02', name: 'Press Line 02', type: 'PRESS_LINE', sensors: [vibration('PRESS-L02'), thermal('PRESS-L02'), { id: `plc_tap_PRESS-L02_cycle`, metric: 'cycle_count', unit: 'cycles', base: 1602, jitter: 0, min: 0, max: 1e9, walk: 5 }] },
      { id: 'PRESS-L03', name: 'Press Line 03', type: 'PRESS_LINE', sensors: [vibration('PRESS-L03'), thermal('PRESS-L03'), { id: `plc_tap_PRESS-L03_cycle`, metric: 'cycle_count', unit: 'cycles', base: 977, jitter: 0, min: 0, max: 1e9, walk: 4 }] },
    ],
  },
  {
    id: 'SITE-STS-02',
    name: 'Struandale South · Weld & Fabrication',
    code: 'STS-02',
    kind: 'industrial',
    assets: [
      {
        id: 'WELD-C01', name: 'Weld Cell 01', type: 'WELD_CELL',
        sensors: [
          { id: 'plc_tap_WELD-C01_arc', metric: 'arc_current', unit: 'A', base: 148, jitter: 6, min: 110, max: 200, walk: 2.5 },
          { id: 'plc_tap_WELD-C01_gas', metric: 'gas_flow', unit: 'L/min', base: 14.2, jitter: 0.5, min: 10, max: 18, walk: 0.15 },
          thermal('WELD-C01'),
        ],
      },
      {
        id: 'WELD-C02', name: 'Weld Cell 02', type: 'WELD_CELL',
        sensors: [
          { id: 'plc_tap_WELD-C02_arc', metric: 'arc_current', unit: 'A', base: 141, jitter: 6, min: 110, max: 200, walk: 2.5 },
          { id: 'plc_tap_WELD-C02_gas', metric: 'gas_flow', unit: 'L/min', base: 13.6, jitter: 0.5, min: 10, max: 18, walk: 0.15 },
        ],
      },
    ],
  },
  {
    id: 'SITE-AL-03',
    name: 'Aloes Corridor · Test & Conformance',
    code: 'AL-03',
    kind: 'industrial',
    assets: [
      {
        id: 'TEST-S01', name: 'Test Stand 01', type: 'TEST_STAND', breaker: true, currentLimit: 16,
        sensors: [
          { id: 'plc_tap_TEST-S01_torque', metric: 'torque', unit: 'N·m', base: 98, jitter: 2.2, min: 80, max: 118, walk: 0.8 },
          { id: 'plc_tap_TEST-S01_current', metric: 'current', unit: 'A', base: 11.5, jitter: 0.8, min: 7, max: 15, walk: 0.3, derive: (ctx) => ctx.overcurrentActive ? 19.4 : null },
          vibration('TEST-S01'),
        ],
      },
      {
        id: 'VLT-D01', name: 'VLT Drive 01', type: 'VLT_DRIVE',
        sensors: [
          { id: 'plc_tap_VLT-D01_current', metric: 'current', unit: 'A', base: 9.2, jitter: 0.6, min: 6, max: 13, walk: 0.25 },
          thermal('VLT-D01'),
        ],
      },
    ],
  },
  {
    id: 'SITE-DMA-04',
    name: 'Mnquma DMA · Water Network Pilot',
    code: 'DMA-04',
    kind: 'municipal',
    assets: [
      {
        id: 'PUMP-N01', name: 'Pump Station N01', type: 'PUMP_STATION', breaker: true, currentLimit: 22,
        sensors: [
          { id: 'plc_tap_PUMP-N01_flowin', metric: 'flow_in', unit: 'L/s', base: 41.3, jitter: 0.7, min: 36, max: 46, walk: 0.2 },
          { id: 'plc_tap_PUMP-N01_pressure', metric: 'pressure', unit: 'bar', base: 3.6, jitter: 0.12, min: 2.8, max: 4.4, walk: 0.04 },
        ],
      },
      {
        id: 'PIPE-N04', name: 'Pipe Segment N04 · DN300', type: 'PIPE',
        sensors: [
          { id: 'plc_tap_PIPE-N04_flowin', metric: 'flow_in', unit: 'L/s', base: 41.3, jitter: 0.7, min: 36, max: 46, walk: 0.2 },
          { id: 'plc_tap_PIPE-N04_flowout', metric: 'flow_out', unit: 'L/s', base: 39.9, jitter: 0.6, min: 34, max: 45, walk: 0.2, derive: (ctx) => ctx.pipeLeakActive ? 33.2 : null },
          { id: 'plc_tap_PIPE-N04_pressure', metric: 'pressure', unit: 'bar', base: 3.4, jitter: 0.1, min: 2.6, max: 4.2, walk: 0.04 },
          { id: 'plc_tap_PIPE-N04_acoustic', metric: 'acoustic', unit: 'Hz', base: 405, jitter: 18, min: 300, max: 520, walk: 6, derive: (ctx) => ctx.pipeLeakActive ? 438 : null },
        ],
      },
    ],
  },
]

// ── Live estate runtime state ───────────────────────────────────────────────

export interface SensorRuntime {
  def: SensorDef
  value: number | null
  state: 'LIVE' | 'SENSOR_ABSENT' | 'FAIL_CLOSED'
  lastGoodAt: number | null
  lastGoodSeq: number | null
  history: number[]
  faulted: boolean // operator/scenario injected silence (SIM)
  rng: () => number
  current: number // walk position
  absenceEmitted: boolean
  failClosedEmitted: boolean
}

export interface AssetRuntime {
  def: AssetDef
  sensors: SensorRuntime[]
  state: 'LIVE' | 'SENSOR_ABSENT' | 'FAIL_CLOSED' | 'LEAK_ACTIVE' | 'BREAKER_TRIPPED'
  faultReason: string | null
  breakerTripped: boolean
  acknowledgedRecovery: boolean
  leakStartedAt: number | null
  leakReceiptEmitted: boolean
  breakerReceiptEmitted: boolean
}

export interface SiteRuntime {
  def: SiteDef
  assets: AssetRuntime[]
}

export interface Estate {
  sites: SiteRuntime[]
  // scenario flags
  pipeLeakActive: boolean
  overcurrentActive: boolean
}

export function seedEstate(): Estate {
  const sites: SiteRuntime[] = SITE_DEFS.map((sd) => ({
    def: sd,
    assets: sd.assets.map((ad) => ({
      def: ad,
      sensors: ad.sensors.map((sd2) => ({
        def: sd2,
        value: sd2.base,
        state: 'LIVE' as const,
        lastGoodAt: Date.now(),
        lastGoodSeq: null,
        history: Array.from({ length: 30 }, () => sd2.base + (Math.random() - 0.5) * sd2.jitter),
        faulted: false,
        rng: mulberry32(hashString(sd2.id)),
        current: sd2.base + (mulberry32(hashString(sd2.id + 'w'))() - 0.5) * sd2.jitter * 2,
        absenceEmitted: false,
        failClosedEmitted: false,
      })),
      state: 'LIVE' as const,
      faultReason: null,
      breakerTripped: false,
      acknowledgedRecovery: true,
      leakStartedAt: null,
      leakReceiptEmitted: false,
      breakerReceiptEmitted: false,
    })),
  }))
  return { sites, pipeLeakActive: false, overcurrentActive: false }
}

/** Advance one sensor reading (bounded random walk). Returns live value or null (silent). */
export function readSensor(s: SensorRuntime, ctx: SensorDeriveCtx, now: number): number | null {
  if (s.faulted) return null
  const def = s.def
  let next: number
  if (def.derive) {
    const forced = def.derive(ctx)
    if (forced !== null) {
      next = forced + (s.rng() - 0.5) * def.jitter
    } else {
      next = s.current + (s.rng() - 0.5) * def.walk * 2
    }
  } else {
    next = s.current + (s.rng() - 0.5) * def.walk * 2
  }
  // cycle_count style monotonic counters
  if (def.metric === 'cycle_count' && def.jitter === 0) {
    next = s.current + def.walk * (0.6 + s.rng() * 0.8)
  }
  next = Math.min(def.max, Math.max(def.min, next))
  if (def.metric !== 'cycle_count') {
    next += (s.rng() - 0.5) * def.jitter * 0.2
    next = Math.min(def.max, Math.max(def.min, next))
  }
  s.current = next
  s.value = Number(next.toFixed(def.metric === 'cycle_count' ? 0 : 2))
  s.lastGoodAt = now
  s.history.push(s.value)
  if (s.history.length > 60) s.history.shift()
  return s.value
}

/** Fail-closed state machine per skill 7 (non-negotiable windows). */
export function sensorState(s: SensorRuntime, now: number): 'LIVE' | 'SENSOR_ABSENT' | 'FAIL_CLOSED' {
  const silence = s.lastGoodAt ? now - s.lastGoodAt : Infinity
  if (silence > WINDOWS.FAIL_CLOSED_MS) return 'FAIL_CLOSED'
  if (silence > WINDOWS.STALE_MS) return 'SENSOR_ABSENT'
  return 'LIVE'
}

/** Snapshot for the wire (frontend payload). */
export function estateSitesSnapshot(estate: Estate) {
  return estate.sites.map((st) => ({
    id: st.def.id,
    name: st.def.name,
    code: st.def.code,
    kind: st.def.kind,
    assets: st.assets.map((a) => ({
      id: a.def.id,
      name: a.def.name,
      type: a.def.type,
      state: a.state,
      faultReason: a.faultReason,
      breakerTripped: a.breakerTripped,
      acknowledgedRecovery: a.acknowledgedRecovery,
      sensors: a.sensors.map((sn) => ({
        id: sn.def.id,
        metric: sn.def.metric,
        unit: sn.def.unit,
        value: sn.value,
        state: sn.state,
        lastGoodAt: sn.lastGoodAt ? new Date(sn.lastGoodAt).toISOString() : null,
        history: sn.history.slice(-30),
      })),
    })),
  }))
}
