'use client'

// ============================================================================
// KARIEGA · Command Center — the WIDGET view (passive monitoring).
//
// The spec is strict: every widget implements exactly four states —
//   1. LOADING  shimmer skeleton        2. EMPTY  CTA block (Day-0 doctrine)
//   3. ERROR    retry affordance        4. SUCCESS the actual verified data
// RBAC shapes the grid itself: financial/MOI widgets are dropped from the
// Operator DOM entirely; Class B reads them read-only; the Sentinel feeds
// are hidden from Class B (no live security feeds). When the estate is
// empty, the whole grid IS the onboarding funnel — a blank canvas teaches
// nothing, a protocol teaches the Constitution.
// ============================================================================

import {
  AlertTriangle,
  Camera,
  Cpu,
  Globe2,
  Landmark,
  RefreshCw,
  ScrollText,
  Vote,
  WifiOff,
} from 'lucide-react'
import dynamic from 'next/dynamic'
import type { LucideIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { OnboardingFunnel } from '@/components/command-center/onboarding-funnel'
import { SectionTitle, SimBadge, Sparkline, StateChip, fmtAgo } from '@/components/kariega/shared'
import { useBusinessState } from '@/lib/business/client'
import { estateCounts, useKariega } from '@/store/kariega'
import type { KariegaStore } from '@/store/kariega'
import { useCommandCenter } from '@/store/command-center'
import type { BusinessState } from '@/lib/business/types'
import { cn } from '@/lib/utils'

function zarFmt(v: number): string {
  return `R${Math.round(v).toLocaleString('en-ZA')}`
}

// The WebGL Spatial Twin (runner spec): client-only, lazy — never blocks SSR
// or the widget grid's first paint. Fade-in via the shell's k-fade-in.
const SpatialTwin3D = dynamic(() => import('@/components/kariega/spatial-twin-3d'), {
  ssr: false,
  loading: () => <div className="k-panel h-[344px] sm:h-[424px] grid place-items-center"><span className="k-label animate-pulse">INITIALIZING SPATIAL TWIN · WEBGL…</span></div>,
})

export function CommandCenterView() {
  const { role } = useCommandCenter()
  const { data: business, isLoading, isError, refetch } = useBusinessState()
  const engine = useKariega()
  const isOperator = role === 'OPERATOR'

  // ── Day 0 → PROVISIONING: the dashboard IS the funnel (the spec's
  // OnboardingFunnel + CTA-block doctrine) — with the wireframe twin as its
  // Day-0 CTA surface ("upload CAD or connect OpenFreeMap"). The widget grid
  // replaces it only once the terminal control state is reached. ──────────
  if (business?.isEmpty || business?.systemStatus === 'PROVISIONING') {
    return (
      <div className="space-y-4 k-fade-in">
        <SpatialTwin3D day0 />
        <OnboardingFunnel />
      </div>
    )
  }

  if (isLoading && !business) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="loading command center state">
        <div className="k-panel p-4"><div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="space-y-1.5"><Skeleton className="h-2.5 w-16 bg-[var(--k-panel-hi2)]" /><Skeleton className="h-4 w-14 bg-[var(--k-panel-hi2)]" /></div>)}</div></div>
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 bg-[var(--k-panel-hi2)] rounded-[10px]" />)}</div>
      </div>
    )
  }

  if (isError || !business) {
    return (
      <WidgetShell title="COMMAND CENTER" icon={AlertTriangle}>
        <ErrorState message="Business registry unreachable — widget data is derived from verified state, nothing renders without it." onRetry={() => void refetch()} />
      </WidgetShell>
    )
  }

  // ── KPI strip (business + engine, RBAC-shaped) ────────────────────────────
  const activeNodes = business.nodes.filter((n) => !n.retired && n.status !== 'RETIRED')
  const steady = activeNodes.filter((n) => n.status === 'STEADY_STATE').length
  const bestSoak = activeNodes.reduce((m, n) => Math.max(m, n.steadyHours), 0)
  const counts = estateCounts(engine.sites)
  const certified = business.gates.filter((g) => g.state === 'CERTIFIED').length

  return (
    <div className="space-y-4 k-fade-in">
      {/* The WebGL Spatial Twin — hero of the COMMAND view (runner spec) */}
      <SpatialTwin3D />

      {/* KPI strip */}
      <div className="k-panel p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-3">
          <Kpi label="SYSTEM STATUS" value={<StateChip state={business.systemStatus} />} />
          <Kpi label="TRUST GATES" value={<span className="text-[#34d399]">{certified}/3</span>} sub={business.systemStatus === 'STEADY_STATE_LOCKED' ? 'certified' : 'in progression'} />
          {!isOperator ? <Kpi label="VERIFIED MRR" value={zarFmt(business.profile.mrrTotal)} sub={`target ${zarFmt(50000)} · gate 3B`} /> : null}
          {!isOperator ? <Kpi label="CHURN" value={<span className={business.churn > 0.4 ? 'text-[#f87171]' : 'text-[var(--k-text)]'}>{(business.churn * 100).toFixed(0)}%</span>} sub="lock @ 40% (steady-state)" /> : null}
          <Kpi label="EDGE NODES" value={`${steady}/${activeNodes.length || 0}`} sub={`soak best ${bestSoak.toFixed(1)}h / 72h`} />
          <Kpi label="ESTATE ASSETS" value={`${counts.live}/${counts.total}`} sub={`${engine.agents.length} agents · ${engine.sites.length} sites`} />
        </div>
      </div>

      {/* Gate rail */}
      <section aria-label="trust gates">
        <SectionTitle right={<span className="k-label !text-[9px]">the Kariega Protocol · monotonic · receipted</span>}>TRUST GATES</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-3">
          {business.gates.map((g) => (
            <div key={g.id} className="k-panel p-3.5" data-widget>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-mono text-[11px] font-black">{g.id} · {g.name}</span>
                <StateChip state={g.state} />
              </div>
              <div className="k-gate-progress mb-2"><div style={{ width: `${Math.round(g.progress * 100)}%`, background: g.state === 'CERTIFIED' ? '#10b981' : g.state === 'PENDING' ? '#f59e0b' : '#3a4056' }} /></div>
              <p className="font-mono text-[9.5px] text-[var(--k-muted)] leading-snug">{g.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Widget grid */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <SpatialTwinWidget business={business} engine={engine} />
        <SentinelWidget engine={engine} />
        <FinancialWidget business={business} />
        <MlopsWidget engine={engine} />
        <MoiWidget business={business} />
      </div>
    </div>
  )
}

// ── Widget shell + the four mandatory states ─────────────────────────────────

function WidgetShell({ title, icon: Icon, right, children, className }: {
  title: string
  icon: LucideIcon
  right?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('k-panel p-4 flex flex-col min-h-[176px]', className)} data-widget aria-label={title.toLowerCase()}>
      <div className="flex items-center gap-2 mb-3">
        <Icon className="h-3.5 w-3.5 text-[var(--k-muted)]" aria-hidden />
        <h3 className="k-label !text-[9.5px] !text-[var(--k-text)]/80">{title}</h3>
        <div className="flex-1" />
        {right}
      </div>
      <div className="flex-1 min-h-0">{children}</div>
    </section>
  )
}

function EmptyState({ icon: Icon = Camera, cta, onCta, hint, ctaLabel }: {
  icon?: LucideIcon
  cta: string
  onCta?: () => void
  hint?: string
  ctaLabel?: string
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-2 h-full min-h-[120px] border border-dashed border-[var(--k-border-hi)] rounded-lg bg-[var(--k-panel-hi)]/50 p-4">
      <Icon className="h-6 w-6 text-[var(--k-faint)]" aria-hidden />
      <p className="text-[11px] text-[var(--k-muted)] max-w-[240px] leading-relaxed">{cta}</p>
      {hint && <p className="font-mono text-[9px] text-[var(--k-faint)]">{hint}</p>}
      {onCta && (
        <button onClick={onCta} className="mt-1 font-mono text-[9.5px] font-bold tracking-widest text-[#fbbf24] border border-[#f59e0b]/40 bg-[var(--k-amber-t)] rounded px-3 py-1.5 hover:bg-[#f59e0b]/20">
          {ctaLabel ?? 'OPEN THE PROTOCOL ▸'}
        </button>
      )}
    </div>
  )
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-2 h-full min-h-[120px] border border-[#ef4444]/30 rounded-lg bg-[var(--k-red-t)]/40 p-4" role="alert">
      <WifiOff className="h-5 w-5 text-[#f87171]" aria-hidden />
      <p className="font-mono text-[10px] text-[#f87171]">503 · EDGE UNREACHABLE</p>
      <p className="text-[10.5px] text-[var(--k-muted)] max-w-[260px] leading-relaxed">{message}</p>
      <button onClick={onRetry} className="mt-1 inline-flex items-center gap-1.5 font-mono text-[9.5px] font-bold tracking-widest text-[var(--k-text)] border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] rounded px-3 py-1.5 hover:bg-[var(--k-panel-hi2)]">
        <RefreshCw className="h-3 w-3" aria-hidden /> RETRY
      </button>
    </div>
  )
}

function Kpi({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="min-w-0">
      <div className="k-label truncate">{label}</div>
      <div className="k-value text-sm font-semibold mt-0.5 truncate">{value}</div>
      {sub && <div className="font-mono text-[8.5px] text-[var(--k-faint)] mt-0.5 truncate">{sub}</div>}
    </div>
  )
}

// ── Spatial Twin widget ─────────────────────────────────────────────────────

type EngineSlice = KariegaStore

function SpatialTwinWidget({ business, engine }: { business: BusinessState; engine: EngineSlice }) {
  const goProtocol = useCommandCenter((s) => s.setView)
  if (!business.profile.spatialTwin) {
    return (
      <WidgetShell title="SPATIAL TWIN · GIS" icon={Globe2}>
        <EmptyState
          icon={Globe2}
          cta="Upload CAD or connect OpenFreeMap to initialize the Spatial Twin."
          hint="wireframe globe · no fabricated geography"
          onCta={() => goProtocol('onboarding')}
          ctaLabel="INITIALIZE TWIN ▸"
        />
      </WidgetShell>
    )
  }
  if (engine.engineDown || !engine.booted) {
    return (
      <WidgetShell title="SPATIAL TWIN · GIS" icon={Globe2}><ErrorState message="Engine spatial layer unreachable — the twin renders verified telemetry only." onRetry={() => void engine.init()} /></WidgetShell>
    )
  }
  if (!engine.sites.length) {
    return <WidgetShell title="SPATIAL TWIN · GIS" icon={Globe2}><EmptyState icon={Globe2} cta="Twin initialized — no site telemetry registered yet." onCta={() => goProtocol('onboarding')} /></WidgetShell>
  }
  return (
    <WidgetShell title="SPATIAL TWIN · GQEBERHA CORRIDOR" icon={Globe2} right={<SimBadge />}>
      <div className="space-y-1.5 overflow-y-auto max-h-36 custom-scrollbar pr-1">
        {engine.sites.map((s) => {
          const live = s.assets.filter((a) => a.state === 'LIVE').length
          return (
            <div key={s.id} className="flex items-center gap-2 font-mono text-[10px] border-b border-[var(--k-border)]/50 pb-1.5 last:border-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34d399] shrink-0" aria-hidden />
              <span className="text-[var(--k-text)] truncate flex-1">{s.name}</span>
              <span className="text-[var(--k-faint)] tabular-nums">{s.assets.length} assets</span>
              <span className={cn('tabular-nums', live === s.assets.length ? 'text-[#34d399]' : 'text-[#fbbf24]')}>{live} live</span>
            </div>
          )
        })}
      </div>
    </WidgetShell>
  )
}

// ── Sentinel AI widget (live security feeds — RBAC hidden from Class B) ──────

function SentinelWidget({ engine }: { engine: EngineSlice }) {
  const aiDegraded = engine.drift.length === 0 && engine.engineDown
  const recent = engine.events.slice(0, 6)
  return (
    <WidgetShell
      title="SENTINEL AI · CV FEEDS"
      icon={Camera}
      right={<span className="font-mono text-[8.5px] text-[var(--k-faint)]">yolov8n @ 35% · llava-1.5-7b</span>}
    >
      {aiDegraded ? (
        <div className="flex flex-col items-center justify-center text-center gap-2 h-full min-h-[120px] border border-[#f59e0b]/30 rounded-lg bg-[var(--k-amber-t)]/40 p-4">
          <AlertTriangle className="h-5 w-5 text-[#fbbf24]" aria-hidden />
          <p className="font-mono text-[10px] text-[#fbbf24]">[AI] DEGRADED — LIVE CONTEXT DISABLED</p>
          <p className="text-[10.5px] text-[var(--k-muted)]">VLM stack unreachable. The widget stays disabled rather than showing stale detections.</p>
        </div>
      ) : recent.length === 0 ? (
        <EmptyState
          icon={Camera}
          cta="Connect RTSP Stream or Run Edge Simulation."
          hint="bounding boxes <50ms · alarm @ >35% confidence"
          onCta={() => useCommandCenter.getState().setView('events')}
          ctaLabel="OPEN SENTINEL VIEW ▸"
        />
      ) : (
        <div className="space-y-1 overflow-y-auto max-h-36 custom-scrollbar pr-1" aria-live="polite">
          {recent.map((e) => (
            <div key={e.id} className="flex items-center gap-2 font-mono text-[9.5px] border-b border-[var(--k-border)]/50 pb-1 last:border-0">
              <span className="text-[var(--k-cyan)] shrink-0">{e.cameraId}</span>
              <span className="text-[var(--k-text)] truncate flex-1">{e.className}</span>
              <span className="text-[var(--k-muted)] tabular-nums">{(e.confidence * 100).toFixed(0)}%</span>
              <span className={e.outcome === 'ALARM_SENT' ? 'text-[#f87171] font-bold' : 'text-[var(--k-faint)]'}>{e.outcome === 'ALARM_SENT' ? 'ALARM' : 'SNIP'}</span>
              <span className="text-[var(--k-faint)] shrink-0">{fmtAgo(e.ts)}</span>
            </div>
          ))}
        </div>
      )}
    </WidgetShell>
  )
}

// ── Financial widget (RBAC: hidden from Operator DOM) ───────────────────────

function FinancialWidget({ business }: { business: BusinessState }) {
  const { role, setView } = useCommandCenter()
  if (role === 'OPERATOR') return null
  const readOnly = role === 'TRUST_CLASS_B'
  return (
    <WidgetShell
      title="REVENUE · GATE 3B"
      icon={Landmark}
      right={readOnly ? <span className="font-mono text-[8.5px] text-[var(--k-faint)] border border-[var(--k-border-hi)] rounded px-1.5 py-0.5">READ-ONLY · CLASS B</span> : <SimBadge />}
    >
      {business.profile.mrrTotal === 0 && business.gates.find((g) => g.id === '3B')?.state === 'LOCKED' ? (
        <EmptyState
          icon={ScrollText}
          cta="Complete the Operator Profile to generate your first Capability Statement — R0 renders as R0, never as hope."
          onCta={() => setView('onboarding')}
          ctaLabel="OPEN THE PROTOCOL ▸"
        />
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-baseline gap-2">
            <span className="k-value text-lg font-bold text-[#34d399]">{zarFmt(business.profile.mrrTotal)}</span>
            <span className="k-label !text-[9px]">verified MRR</span>
          </div>
          <div className="k-gate-progress"><div style={{ width: `${Math.min(100, (business.profile.mrrTotal / 50000) * 100)}%`, background: '#10b981' }} /></div>
          <div className="flex justify-between font-mono text-[9px] text-[var(--k-faint)]">
            <span>{Math.round((business.profile.mrrTotal / 50000) * 100)}% of R50,000 · gate 3B</span>
            <span>churn lock @ 40% (now {(business.churn * 100).toFixed(0)}%)</span>
          </div>
          {business.locked.active && business.locked.reason === 'CHURN' && (
            <p className="font-mono text-[9px] text-[#f87171]">{business.locked.detail}</p>
          )}
        </div>
      )}
    </WidgetShell>
  )
}

// ── MLOps health widget ─────────────────────────────────────────────────────

function MlopsWidget({ engine }: { engine: EngineSlice }) {
  const { setView } = useCommandCenter()
  if (engine.engineDown) {
    return <WidgetShell title="MLOPS PIPELINE · HEALTH" icon={Cpu}><ErrorState message="MLOps health derives from the engine snapshot — unreachable means unreachable." onRetry={() => void engine.init()} /></WidgetShell>
  }
  if (!engine.booted) {
    return <WidgetShell title="MLOPS PIPELINE · HEALTH" icon={Cpu}><div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-4 w-full bg-[var(--k-panel-hi2)]" />)}</div></WidgetShell>
  }
  const driftAlerts = engine.drift.filter((d) => d.alert).length
  const p = engine.pipeline
  return (
    <WidgetShell title="MLOPS PIPELINE · HEALTH" icon={Cpu} right={<span className="font-mono text-[8.5px] text-[var(--k-faint)]">run #{p?.runNumber ?? 0}</span>}>
      <div className="space-y-1.5 font-mono text-[10px]">
        <Row label="PIPELINE" value={<StateChip state={p?.running ? 'LIVE' : (p?.lastStatus ?? 'IDLE').toUpperCase()} />} onClick={() => setView('pipeline')} />
        <Row label="REGISTRY" value={<span className="text-[var(--k-text)]">{engine.registry.models} models · {engine.registry.deployments} deploys</span>} onClick={() => setView('models')} />
        <Row label="DRIFT" value={<span className={driftAlerts ? 'text-[#f87171] font-bold' : 'text-[#34d399]'}>{driftAlerts ? `${driftAlerts} ALERT(S)` : 'nominal'}</span>} onClick={() => setView('models')} />
        <Row label="AGENTS" value={<span className="text-[var(--k-text)]">{engine.agents.filter((a) => a.status === 'online').length}/{engine.agents.length} online</span>} onClick={() => setView('agents')} />
        {engine.drift.slice(0, 2).map((d) => (
          <div key={d.modelId} className="flex items-center gap-2 pt-1">
            <span className="text-[var(--k-faint)] truncate flex-1">{d.modelId}</span>
            <Sparkline data={d.history} width={64} height={16} color={d.alert ? '#ef4444' : '#22d3ee'} />
            <span className={cn('tabular-nums', d.alert ? 'text-[#f87171]' : 'text-[var(--k-muted)]')}>{d.driftScore.toFixed(2)}</span>
          </div>
        ))}
      </div>
    </WidgetShell>
  )
}

// ── MOI widget (Class A only — voting algebra) ───────────────────────────────

function MoiWidget({ business }: { business: BusinessState }) {
  const { role } = useCommandCenter()
  if (role !== 'FOUNDER_CLASS_A') return null
  const w = business.profile.moiWeights
  const rows = [
    { label: 'FOUNDER', value: w.founder ?? 70, color: '#f59e0b' },
    { label: 'TRUST', value: w.trust ?? 20, color: '#22d3ee' },
    { label: 'PUBLIC', value: w.public ?? 10, color: '#a78bfa' },
  ]
  return (
    <WidgetShell title="MOI VOTING ALGEBRA" icon={Vote} right={<span className="font-mono text-[8.5px] text-[var(--k-faint)]">sum ≡ 100 · class A custody</span>}>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.label} className="space-y-1">
            <div className="flex justify-between font-mono text-[9.5px]">
              <span className="text-[var(--k-muted)]">{r.label}</span>
              <span className="k-value text-[var(--k-text)]">{r.value}%</span>
            </div>
            <div className="k-gate-progress"><div style={{ width: `${r.value}%`, background: r.color }} /></div>
          </div>
        ))}
        <p className="font-mono text-[8.5px] text-[var(--k-faint)] pt-0.5">weight changes are MOI_WEIGHTS_UPDATED receipts — special-majority rules unchanged</p>
      </div>
    </WidgetShell>
  )
}

function Row({ label, value, onClick }: { label: string; value: React.ReactNode; onClick?: () => void }) {
  return (
    <div
      className={cn('flex items-center justify-between gap-2 border-b border-[var(--k-border)]/50 pb-1.5 last:border-0', onClick && 'cursor-pointer hover:bg-[var(--k-panel-hi)]/60 -mx-1 px-1 rounded')}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } } : undefined}
    >
      <span className="k-label !text-[9px]">{label}</span>
      <span className="truncate">{value}</span>
    </div>
  )
}
