'use client'

// ============================================================================
// KARIEGA · Planetary Digital Twin — the unified Gqeberha observatory.
//
// Three source templates (uploaded as reference HTML) unified into one
// production React view, hosted under the single `/` route as a Console
// navigation target ('twin'). Each facet is a lazy-loaded WebGL scene:
//
//   · URBAN MASSING    — 2.5D geo extrusion of the Bird Street / Donkin &
//                         Struandale precincts (real footprints, volumes,
//                         density). Aurora cyan palette.
//   · HYDRO-BASIN      — the Struandale 50-Year Retention Basin (3.51 ha,
//                         83,106 m³) with the Hydro-Gateway live sensor
//                         overlay (acoustic + pressure → Bayesian posterior →
//                         fusion). Ties the twin to the Hydro engine.
//   · NEURAL OBSERVATORY— Donkin corridor massing + MRNN generative-sequence
//                         token shimmer + planetary scale horizons. Nocturne
//                         gold palette.
//
// HONESTY (Constitution Rule 2): every facet carries a SIM badge; the
// overlay text says "2.5D GEO EXTRUSION" (never "survey-grade CAD"); LIVE
// mode missing telemetry renders SENSOR_ABSENT amber, never fabricated.
// The WORM HEAD ticker sits ABOVE the canvas (runner spec) — the twin is
// receipted: every telemetry value it visualizes is anchored in the chain.
//
// MOBILE SAFETY: each scene's canvas lives in a fixed-height container with
// touchAction pan-y; the page scrolls around the canvas, OrbitControls takes
// one-finger rotate. Tabs scroll horizontally on narrow viewports.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Brain, Droplets, Globe2, ScrollText } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { SimBadge, StateChip, fmtAgo, shortHash } from '@/components/kariega/shared'
import { useBusinessState } from '@/lib/business/client'
import { useCommandCenter } from '@/store/command-center'
import { cn } from '@/lib/utils'

// ── Lazy scene imports (ssr:false — WebGL never blocks first paint) ──────────
const UrbanMassingScene = dynamic(() => import('@/components/kariega/twin/urban-massing-scene'), {
  ssr: false,
  loading: () => <SceneSkeleton label="INITIALIZING URBAN MASSING · WEBGL…" />,
})
const HydroBasinScene = dynamic(() => import('@/components/kariega/twin/hydro-basin-scene'), {
  ssr: false,
  loading: () => <SceneSkeleton label="INITIALIZING HYDRO-BASIN · WEBGL…" />,
})
const NeuralObservatoryScene = dynamic(() => import('@/components/kariega/twin/neural-observatory-scene'), {
  ssr: false,
  loading: () => <SceneSkeleton label="INITIALIZING NEURAL OBSERVATORY · WEBGL…" />,
})

type TwinTab = 'massing' | 'hydro' | 'observatory'

interface TabDef {
  id: TwinTab
  label: string
  sub: string
  icon: LucideIcon
}

const TABS: TabDef[] = [
  { id: 'massing', label: 'URBAN MASSING', sub: '2.5D geo extrusion · Aurora', icon: Globe2 },
  { id: 'hydro', label: 'HYDRO-BASIN', sub: 'Struandale 50-Yr · live sensors', icon: Droplets },
  { id: 'observatory', label: 'NEURAL OBSERVATORY', sub: 'MRNN · Donkin corridor', icon: Brain },
]

// ── Hydro live snapshot (server is ground truth for operationalMode) ─────────
interface HydroLive {
  operationalMode: 'SIM' | 'LIVE'
  acousticDb: number | null
  pressureKpa: number | null
  posterior: number | null
  fusedScore: number | null
}

const HYDRO_EMPTY: HydroLive = {
  operationalMode: 'SIM',
  acousticDb: null,
  pressureKpa: null,
  posterior: null,
  fusedScore: null,
}

function SceneSkeleton({ label }: { label: string }) {
  return (
    <div className="k-panel h-[460px] grid place-items-center" aria-busy="true">
      <span className="k-label animate-pulse">{label}</span>
    </div>
  )
}

export function PlanetaryTwinView() {
  const [tab, setTab] = useState<TwinTab>('massing')
  const [hydro, setHydro] = useState<HydroLive>(HYDRO_EMPTY)
  const [hydroAt, setHydroAt] = useState<number | null>(null)
  const setOperationalMode = useCommandCenter((s) => s.setOperationalMode)
  const storeMode = useCommandCenter((s) => s.operationalMode)
  const motionOff = useCommandCenter((s) => s.motionOff)
  const { data: business } = useBusinessState()
  const alive = useRef(true)

  // Poll the Hydro gateway snapshot + the latest event's fusedScore. Reconciles
  // the store's operationalMode with the server's authoritative value (same
  // pattern as hydro-view: server leads, store follows).
  const pollHydro = useCallback(async () => {
    try {
      const [sRes, eRes] = await Promise.all([
        fetch('/api/hydro/state', { cache: 'no-store' }),
        fetch('/api/hydro/events?limit=1', { cache: 'no-store' }),
      ])
      if (!sRes.ok) return
      const sJson = await sRes.json()
      const snap = sJson?.data
      if (!snap) return
      let fusedScore: number | null = null
      if (eRes.ok) {
        const eJson = await eRes.json()
        const ev = eJson?.data?.[0]
        if (ev && typeof ev.fusedScore === 'number') fusedScore = ev.fusedScore
      }
      if (!alive.current) return
      const next: HydroLive = {
        operationalMode: snap.operationalMode === 'LIVE' ? 'LIVE' : 'SIM',
        acousticDb: snap.sensors?.acousticDb ?? null,
        pressureKpa: snap.sensors?.pressureKpa ?? null,
        posterior: typeof snap.posterior === 'number' ? snap.posterior : null,
        fusedScore,
      }
      setHydro(next)
      setHydroAt(Date.now())
      if (next.operationalMode !== storeMode) setOperationalMode(next.operationalMode)
    } catch {
      /* network blip — the twin renders the last good value; fail-open visually,
         never fabricates. The Constitution's fail-closed discipline applies to
         safety-critical sensor absence, handled in the Hydro view's red overlay. */
    }
  }, [setOperationalMode, storeMode])

  useEffect(() => {
    alive.current = true
    // Defer the first poll out of the effect body (react-hooks/set-state-in-effect):
    // the interval drives the steady cadence; the immediate tick primes the readouts
    // without a synchronous setState in the effect.
    const immediate = setTimeout(() => void pollHydro(), 0)
    const id = setInterval(() => void pollHydro(), 3000)
    return () => {
      alive.current = false
      clearTimeout(immediate)
      clearInterval(id)
    }
  }, [pollHydro])

  const chain = business?.chain
  const worm = business?.worm
  const headHash = worm?.head ?? chain?.head ?? ''
  const headSeq = worm?.seq ?? chain?.seq ?? 0
  const entries = worm?.entriesCount ?? chain?.entriesCount ?? 0
  const isLive = hydro.operationalMode === 'LIVE'
  const motion = !motionOff

  return (
    <div className="space-y-3 k-fade-in" aria-label="planetary digital twin">
      {/* ── View header ─────────────────────────────────────────────────────── */}
      <header className="k-panel px-3 py-2.5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="font-mono text-[13px] font-black tracking-[0.08em] text-[var(--k-text)]">
              PLANETARY DIGITAL TWIN · GQEBERHA
            </h1>
            <p className="font-mono text-[9.5px] text-[var(--k-muted)] mt-0.5 leading-snug max-w-[58ch]">
              Unified spatial observatory — Bird Street / Donkin massing, the Struandale 50-Year retention basin,
              and the MRNN generative-sequence synthesis layer. Three facets, one receipted estate.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StateChip state={isLive ? 'LIVE' : 'SIM'} />
            <SimBadge />
          </div>
        </div>
      </header>

      {/* ── WORM HEAD ticker (above the canvas — runner spec) ───────────────────
          The twin is receipted: every telemetry value it visualizes is anchored
          in the WORM chain. The ticker is the visible proof. aria-live polite. */}
      <div
        className="k-panel px-3 py-1.5 flex items-center gap-2 overflow-hidden"
        role="status"
        aria-live="polite"
        aria-label="WORM chain head"
      >
        <ScrollText className="h-3.5 w-3.5 text-[#34d399] shrink-0" aria-hidden />
        <span className="font-mono text-[9px] tracking-[0.12em] text-[var(--k-faint)] shrink-0">WORM HEAD</span>
        <span className="font-mono text-[10px] font-semibold text-[#34d399] truncate">
          {headHash ? shortHash(headHash, 12) : '—'}
        </span>
        <span className="font-mono text-[9px] text-[var(--k-muted)] shrink-0 hidden sm:inline">
          · seq {headSeq} · {entries} entries · {fmtAgo(hydroAt)}
        </span>
        <span className="ml-auto font-mono text-[8.5px] text-[var(--k-faint)] shrink-0 hidden md:inline">
          every value tagged SIM in value · ledger · UI (No-Primitives Law)
        </span>
      </div>

      {/* ── Tab bar (horizontally scrollable on mobile) ──────────────────────── */}
      <nav className="k-panel p-1.5" role="tablist" aria-label="planetary twin facets">
        <div className="flex gap-1 overflow-x-auto no-scrollbar" style={{ scrollbarWidth: 'none' }}>
          {TABS.map((t) => {
            const active = tab === t.id
            const Icon = t.icon
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                aria-controls={`twin-panel-${t.id}`}
                onClick={() => setTab(t.id)}
                className={cn(
                  'group flex items-center gap-2 rounded-md px-3 py-2 whitespace-nowrap transition-colors border',
                  active
                    ? 'bg-[var(--k-amber-t)] border-[#f59e0b]/50 text-[#fbbf24]'
                    : 'bg-transparent border-transparent text-[var(--k-faint)] hover:text-[var(--k-muted)] hover:bg-[var(--k-panel-hi)]',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="flex flex-col items-start leading-tight">
                  <span className="font-mono text-[10px] font-bold tracking-[0.08em]">{t.label}</span>
                  <span className={cn('font-mono text-[8px] tracking-[0.06em]', active ? 'text-[#fbbf24]/70' : 'text-[var(--k-faint)]')}>
                    {t.sub}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </nav>

      {/* ── Active scene (tab fade-in) ───────────────────────────────────────── */}
      <div id={`twin-panel-${tab}`} role="tabpanel" aria-label={`${tab} facet`}>
        {tab === 'massing' && (
          <div key="massing" className="k-fade-in">
            <UrbanMassingScene height={460} />
          </div>
        )}
        {tab === 'hydro' && (
          <div key="hydro" className="k-fade-in">
            <HydroBasinScene
              height={460}
              mode={hydro.operationalMode}
              motion={motion}
              acousticDb={hydro.acousticDb ?? undefined}
              pressureKpa={hydro.pressureKpa ?? undefined}
              posterior={hydro.posterior ?? undefined}
              fusionScore={hydro.fusedScore ?? undefined}
            />
          </div>
        )}
        {tab === 'observatory' && (
          <div key="observatory" className="k-fade-in">
            <NeuralObservatoryScene height={460} motion={motion} />
          </div>
        )}
      </div>

      {/* ── Provenance footer (honesty · the unification statement) ──────────── */}
      <footer className="k-panel px-3 py-2.5">
        <p className="font-mono text-[8.5px] text-[var(--k-muted)] leading-relaxed max-w-[80ch]">
          Three reference templates unified: the Aurora hydro-basin viewer, the SA building-extrusion tool, and the
          Nocturne neural-sequence observatory — ported to React + react-three/fiber as production facets of one
          receipted estate. Geometry is stylized 2.5D extrusion seeded from real Gqeberha landmarks (Donkin Reserve,
          NMU Bird Street Campus, Struandale industrial corridor); it is NOT survey-grade CAD. Telemetry is
          SIM-tagged pending production ingest (Hydro-Gateway LIVE mode). The WORM SHA-256 chain anchors every value.
        </p>
      </footer>
    </div>
  )
}
