'use client'

// KARIEGA · console store — estate state fed by the engine realtime stream
// (zustand). The estate is SIM-tagged: the store carries `sim: true` from the
// engine and the UI renders a visible SIM badge (No-Primitives Law).

import { create } from 'zustand'
import type {
  AgentInfo,
  AssetState,
  CVEventInfo,
  ChainEntry,
  ChainMeta,
  DriftInfo,
  EngineSnapshot,
  PipelineInfo,
  Site,
} from '@/lib/kariega/types'
import { apiGet } from '@/lib/kariega/client'
import { getEngineSocket } from '@/lib/kariega/socket'

export type ConsoleView = 'estate' | 'pipeline' | 'models' | 'events' | 'chain' | 'agents'

interface EstateTick {
  ts: number
  sites: {
    id: string
    assets: {
      id: string
      state: AssetState
      faultReason: string | null
      breakerTripped: boolean
      acknowledgedRecovery: boolean
      sensors: { id: string; value: number | null; state: string; lastGoodAt: string | null }[]
    }[]
  }[]
}

export interface KariegaStore {
  booted: boolean
  connected: boolean
  engineDown: boolean
  sim: boolean
  bootedAt: string | null
  windows: { staleMs: number; failClosedMs: number; heartbeatMs: number }
  sites: Site[]
  agents: AgentInfo[]
  pipeline: PipelineInfo | null
  events: CVEventInfo[]
  drift: DriftInfo[]
  chainMeta: ChainMeta | null
  chainFeed: ChainEntry[]
  registry: { models: number; deployments: number; pipelineRuns: number }
  view: ConsoleView
  lastEventNotice: { assetId: string; state: AssetState; ts: number } | null

  setView: (v: ConsoleView) => void
  init: () => Promise<void>
  attachSocket: () => () => void
}

const emptyPipeline: PipelineInfo = {
  runNumber: 0,
  running: false,
  phases: [],
  log: [],
  lastStatus: null,
  artifactChain: [],
  epochs: { current: 0, total: 50 },
  deploymentsSent: 0,
}

export const useKariega = create<KariegaStore>((set, get) => ({
  booted: false,
  connected: false,
  engineDown: false,
  sim: true,
  bootedAt: null,
  windows: { staleMs: 15000, failClosedMs: 60000, heartbeatMs: 60000 },
  sites: [],
  agents: [],
  pipeline: null,
  events: [],
  drift: [],
  chainMeta: null,
  chainFeed: [],
  registry: { models: 0, deployments: 0, pipelineRuns: 0 },
  view: 'estate',
  lastEventNotice: null,

  setView: (v) => set({ view: v }),

  init: async () => {
    try {
      const snap = await apiGet<EngineSnapshot & { registry?: { models: number; deployments: number; pipelineRuns: number } }>('/api/estate')
      set({
        booted: true,
        engineDown: false,
        sim: snap.sim === true,
        bootedAt: snap.bootedAt,
        windows: snap.windows,
        sites: snap.estate ?? [], // fail-closed: a snapshot without an estate renders an empty estate, never a crash
        agents: snap.agents,
        pipeline: snap.pipeline,
        events: snap.events,
        drift: snap.drift,
        chainMeta: snap.chain,
        registry: snap.registry ?? { models: 0, deployments: 0, pipelineRuns: 0 },
      })
    } catch {
      set({ booted: true, engineDown: true })
    }
  },

  attachSocket: () => {
    const socket = getEngineSocket()

    socket.on('connect', () => set({ connected: true, engineDown: false }))
    socket.on('disconnect', () => set({ connected: false }))
    socket.on('connect_error', () => set({ connected: false, engineDown: true }))

    socket.on('engine:snapshot', (snap: EngineSnapshot) => {
      set({
        sim: snap.sim === true,
        bootedAt: snap.bootedAt,
        windows: snap.windows,
        sites: snap.estate ?? [],
        agents: snap.agents,
        pipeline: snap.pipeline,
        events: snap.events,
        drift: snap.drift,
        chainMeta: snap.chain,
      })
    })

    socket.on('estate:tick', (tick: EstateTick) => {
      const sites = get().sites
      if (!sites.length) return
      const next = sites.map((site) => {
        const t = tick.sites.find((x) => x.id === site.id)
        if (!t) return site
        return {
          ...site,
          assets: site.assets.map((asset) => {
            const ta = t.assets.find((x) => x.id === asset.id)
            if (!ta) return asset
            return {
              ...asset,
              state: ta.state,
              faultReason: ta.faultReason,
              breakerTripped: ta.breakerTripped,
              acknowledgedRecovery: ta.acknowledgedRecovery,
              sensors: asset.sensors.map((sensor) => {
                const tsr = ta.sensors.find((x) => x.id === sensor.id)
                if (!tsr) return sensor
                const history = tsr.value != null ? [...sensor.history.slice(-29), tsr.value] : sensor.history
                return { ...sensor, value: tsr.value, state: tsr.state as typeof sensor.state, lastGoodAt: tsr.lastGoodAt, history }
              }),
            }
          }),
        }
      })
      set({ sites: next })
    })

    socket.on('asset:state', (p: { assetId: string; state: AssetState; faultReason: string | null }) => {
      const prev = get().sites.flatMap((s) => s.assets).find((a) => a.id === p.assetId)
      if (prev && prev.state !== p.state && ['FAIL_CLOSED', 'LEAK_ACTIVE', 'BREAKER_TRIPPED'].includes(p.state)) {
        set({ lastEventNotice: { assetId: p.assetId, state: p.state, ts: Date.now() } })
      }
    })

    socket.on('chain:append', (entry: ChainEntry) => {
      set((s) => ({ chainFeed: [entry, ...s.chainFeed].slice(0, 80), chainMeta: s.chainMeta ? { ...s.chainMeta, seq: entry.seq, head: entry.chain_hash, entriesCount: entry.seq + 1 } : s.chainMeta }))
    })

    socket.on('pipeline:log', () => {
      // pipeline info refreshed on phase events + periodic refetch; log lines stream for the terminal via the phase broadcast below
    })
    socket.on('pipeline:phase', () => {
      void get().init()
    })
    socket.on('pipeline:epoch', (p: { run: number; current: number; total: number }) => {
      const pipeline = get().pipeline
      if (pipeline) set({ pipeline: { ...pipeline, epochs: { current: p.current, total: p.total } } })
    })
    socket.on('pipeline:done', () => {
      void get().init()
    })

    socket.on('event:cv', (evt: CVEventInfo) => {
      set((s) => ({ events: [evt, ...s.events].slice(0, 100) }))
    })
    socket.on('events:merkle', (p: { root: string; seq: number }) => {
      set((s) => {
        const events = s.events.map((e, i) => (i === 0 ? { ...e, merkleRoot: p.root, receiptSeq: p.seq } : e))
        return { events }
      })
    })

    socket.on('agents:tick', (agents: AgentInfo[]) => set({ agents }))
    socket.on('drift:tick', (drift: DriftInfo[]) => set({ drift }))

    return () => {
      socket.off('connect')
      socket.off('disconnect')
      socket.off('connect_error')
      socket.off('engine:snapshot')
      socket.off('estate:tick')
      socket.off('asset:state')
      socket.off('chain:append')
      socket.off('pipeline:log')
      socket.off('pipeline:phase')
      socket.off('pipeline:epoch')
      socket.off('pipeline:done')
      socket.off('event:cv')
      socket.off('events:merkle')
      socket.off('agents:tick')
      socket.off('drift:tick')
    }
  },
}))

export function estateCounts(sites: Site[]) {
  // fail-closed: a missing/undefined sites array renders zero counts, never a crash
  const assets = (sites ?? []).flatMap((s) => s.assets ?? [])
  return {
    total: assets.length,
    live: assets.filter((a) => a.state === 'LIVE').length,
    sensorAbsent: assets.filter((a) => a.state === 'SENSOR_ABSENT').length,
    failClosed: assets.filter((a) => a.state === 'FAIL_CLOSED').length,
    leakActive: assets.filter((a) => a.state === 'LEAK_ACTIVE').length,
    breakerTripped: assets.filter((a) => a.state === 'BREAKER_TRIPPED').length,
    sensors: assets.flatMap((a) => a.sensors ?? []),
  }
}
