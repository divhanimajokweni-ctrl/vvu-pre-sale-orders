'use client'

// ============================================================================
// KARIEGA · The Console — the operational shell above the estate.
//
// <AppLayout> per the Constitution's component hierarchy:
//   <GlobalHeader>     FSM state · WORM ticker (aria-live, mutable) · role · ⌘K · a11y
//   <SidebarNavigation>  RBAC-conditional: hidden views are absent from the DOM
//   <MainGrid>         command | onboarding | grid | integrations | ledger | ops…
//   <FailClosedOverlay>  Rule 3 — the full-screen lock, Class A TOTP exit only
//   <CommandPalette>   Cmd+K — the whole surface, keyboard-first
// The data-dense widget view and the brutalist spreadsheet view toggle in
// the header. The footer is pinned (sticky bottom) with the WORM head in a
// polite aria-live region that screen-reader users may mute.
// ============================================================================

import { useEffect, useState } from 'react'
import {
  Accessibility,
  Bot,
  Boxes,
  Command as CommandIcon,
  Cpu,
  Droplets,
  Eye,
  Factory,
  FlaskConical,
  Gauge,
  Headset,
  Link2,
  MessageSquare,
  Orbit,
  Power,
  QrCode,
  ScrollText,
  Radar,
  ShieldCheck,
  Rows3,
  Sparkles,
  Table2,
  Target,
  Thermometer,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { EstateView } from '@/components/kariega/estate-view'
import { PerryAgentChat } from '@/components/kariega/perry-agent-chat'
import { PlanetaryTwinView } from '@/components/kariega/planetary-twin-view'
import EstateShell from '@/components/estate/estate-shell'
import { PipelineView } from '@/components/kariega/pipeline-view'
import { ModelsView } from '@/components/kariega/models-view'
import { EventsView } from '@/components/kariega/events-view'
import { ChainView } from '@/components/kariega/chain-view'
import { AgentsView } from '@/components/kariega/agents-view'
import { HydroView } from '@/components/kariega/hydro-view'
import { OutreachView } from '@/components/kariega/outreach-view'
import { PreSaleView } from '@/components/kariega/presale-view'
import { RateCardView } from '@/components/kariega/rate-card-view'
import { IpProtectionView } from '@/components/kariega/ip-protection-view'
import { SimBadge, shortHash } from '@/components/kariega/shared'
import { CommandCenterView as CommandCenterViewEl } from '@/components/command-center/command-center-view'
import { OnboardingFunnel } from '@/components/command-center/onboarding-funnel'
import { CommandPalette } from '@/components/command-center/command-palette'
import { FailClosedOverlay } from '@/components/command-center/fail-closed-overlay'
import { OperationalGrid } from '@/components/command-center/operational-grid'
import { IntegrationHub } from '@/components/command-center/integration-hub'
import { useBusinessAction, useBusinessState } from '@/lib/business/client'
import { estateCounts, useKariega } from '@/store/kariega'
import { ROLE_VIEWS, useCommandCenter } from '@/store/command-center'
import type { BusinessNode, CommandCenterView, ConsentBasis, SystemMode, TrustGateInfo, UserRole } from '@/lib/business/types'
import { ROLE_LABELS } from '@/lib/business/types'
import { cn } from '@/lib/utils'

// ── Navigation model (RBAC-conditional per the Constitution) ────────────────

interface NavItem { id: CommandCenterView; label: string; icon: LucideIcon; hint: string }

const NAV_COMMAND: NavItem[] = [
  { id: 'command', label: 'Command', icon: Gauge, hint: 'Command Center · widgets · Day-0 CTA blocks' },
  { id: 'onboarding', label: 'Protocol', icon: Sparkles, hint: 'The Kariega Protocol · Trust Gate funnel' },
  { id: 'grid', label: 'Grid', icon: Table2, hint: 'Operational Grid · spreadsheet view' },
  { id: 'integrations', label: 'Rails', icon: MessageSquare, hint: 'Integration Hub · payments/messaging/OAuth' },
  { id: 'ledger', label: 'Ledger', icon: Link2, hint: 'WORM evidence chain + offline verifier' },
  { id: 'presale', label: 'Pre-Sale', icon: QrCode, hint: 'Pre-Sale One-Pager · prices + Kariega V2 proof + QR · VVU Telemetry + VVU Net' },
  { id: 'ratecard', label: 'Rate Card', icon: ScrollText, hint: 'Rate Card & 90-Day Fleet Lease · VVU-AGMT-2026-V1 · printable' },
  { id: 'ipstrategy', label: 'IP Shield', icon: ShieldCheck, hint: 'IP Protection & Licensing Strategy · VVU-IP-2026-V1 · Class A only · pre-filing confidential' },
  { id: 'outreach', label: 'Outreach', icon: Target, hint: 'Business development pipeline · AI-drafted first touches · WORM-logged' },
  { id: 'twin', label: 'Twin', icon: Orbit, hint: 'Planetary Digital Twin · Gqeberha massing · hydro-basin · neural observatory' },
  { id: 'perry', label: 'Perry', icon: Headset, hint: 'Perry digital-twin avatar · embodied agent mesh · TTS lip-sync · WORM-utteranced' },
  { id: 'vvu', label: 'VVU', icon: Radar, hint: 'VVU Estate · ground-truth evidence console · edge ledger · gap reviews · audit receipts · contracts' },
]
const NAV_OPS: NavItem[] = [
  { id: 'estate', label: 'Estate', icon: Factory, hint: 'Industry asset monitoring · fail-closed telemetry' },
  { id: 'pipeline', label: 'Pipeline', icon: Cpu, hint: 'Six-phase YOLO deployment pipeline' },
  { id: 'models', label: 'Models', icon: Boxes, hint: 'Multi-tenant model registry + drift monitor' },
  { id: 'events', label: 'Events', icon: Eye, hint: 'SENTINEL CV stream · ALARM SENT / SNIPPED @ 35%' },
  { id: 'agents', label: 'Agents', icon: Bot, hint: 'Six-agent orchestrator mesh' },
  { id: 'hydro', label: 'Hydro', icon: Droplets, hint: 'Hydro-Gateway · Bayesian leak detection · ESP32-S3-CAM snapshot-on-trigger' },
]

const ROLE_ITEMS: { id: UserRole; short: string }[] = [
  { id: 'FOUNDER_CLASS_A', short: 'CLASS A' },
  { id: 'TRUST_CLASS_B', short: 'CLASS B' },
  { id: 'OPERATOR', short: 'OPERATOR' },
]

export function Console() {
  // ── state ──────────────────────────────────────────────────────────────────
  const cc = useCommandCenter()
  const { view, setView, role, setRole, visualMode, setVisualMode, motionOff, toggleMotion, liveFeedMuted, toggleLiveFeedMute, bootPhase } = cc
  const engine = useKariega()
  const { data: business } = useBusinessState()
  const action = useBusinessAction()
  const { toast } = useToast()
  const [clock, setClock] = useState(() => new Date())

  // engine wire: snapshot + realtime socket (telemetry, chain, events, agents)
  useEffect(() => {
    void engine.init()
    const detach = engine.attachSocket()
    return detach
  }, [])

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // RBAC guard: a role change can orphan the active view — fall back to command
  useEffect(() => {
    if (!ROLE_VIEWS[role].includes(view)) setView('command')
  }, [role, view, setView])

  // fail-closed discipline made visible (estate-level transitions toast)
  useEffect(() => {
    const last = engine.lastEventNotice
    if (!last) return
    if (Date.now() - last.ts > 4000) return
    const detail = last.state === 'LEAK_ACTIVE'
      ? 'flow deficit > 5 L/s sustained 5s — LEAK_RECEIPT committed to the WORM chain.'
      : last.state === 'BREAKER_TRIPPED'
        ? 'Overcurrent — BREAKER_RECEIPT committed. Physical reset by operator required.'
        : 'Evidence lost — authorization revoked. Operator acknowledgement + chain reverification required.'
    toast({ title: `${last.assetId} · ${last.state.replaceAll('_', ' ')}`, description: detail, variant: 'destructive' })
  }, [engine.lastEventNotice])

  const accessible = ROLE_VIEWS[role]
  const navCommand = NAV_COMMAND.filter((v) => accessible.includes(v.id))
  const navOps = NAV_OPS.filter((v) => accessible.includes(v.id))
  const allNav = [...navCommand, ...navOps]

  const counts = estateCounts(engine.sites)
  const systemStatus = business?.systemStatus ?? (bootPhase === 'DEGRADED' ? 'DEGRADED' : 'PROVISIONING')

  // ── the active view ────────────────────────────────────────────────────────
  const body = (() => {
    if (view === 'command') return <CommandCenterViewEl />
    if (view === 'onboarding') return <OnboardingFunnel />
    if (view === 'grid') return <GridSection role={role} nodes={business?.nodes ?? []} chainHead={business?.chain.head ?? ''} gates={business?.gates ?? []} />
    if (view === 'integrations') return <IntegrationsSection role={role} />
    if (view === 'ledger') return <ChainView />
    if (view === 'presale') return <PreSaleView />
    if (view === 'ratecard') return <RateCardView />
    if (view === 'ipstrategy') return <IpProtectionView />
    if (view === 'estate') return <EstateView />
    if (view === 'pipeline') return <PipelineView />
    if (view === 'models') return <ModelsView />
    if (view === 'events') return <EventsView />
    if (view === 'hydro') return <HydroView />
    if (view === 'outreach') return <OutreachView />
    if (view === 'twin') return <PlanetaryTwinView />
    if (view === 'perry') return <PerryAgentChat />
    return <AgentsView />
  })()

  // ── VVU Estate — full-console takeover (its own shell, header, rail, footer) ──
  // The VVU Estate console is a self-contained ground-truth evidence workspace
  // with its own WORM EdgeEvent ledger, gap reviews, audit receipts, and contract
  // validation. It takes over the full viewport; the floating back button returns
  // to the Kariega Command Center.
  if (view === 'vvu') {
    return (
      <div className="relative">
        <EstateShell />
        <button
          onClick={() => setView('command')}
          className="fixed top-2 right-3 z-[60] inline-flex items-center gap-1.5 rounded-md border border-[var(--k-border)] bg-[var(--k-panel)] px-2.5 py-1.5 font-mono text-[9px] font-bold tracking-[0.1em] text-[var(--k-amber)] hover:bg-[var(--k-amber-t)] transition-colors no-print"
          aria-label="back to kariega console"
        >
          ← KARIEGA CONSOLE
        </button>
      </div>
    )
  }

  return (
    <div
      className="kariega h-[100dvh] flex flex-col overflow-hidden"
      data-visual={visualMode}
      data-motion={motionOff ? 'off' : 'on'}
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <a href="#kariega-main" className="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-2 focus:left-2 focus:bg-[var(--k-panel-hi)] focus:px-3 focus:py-2 focus:rounded focus:border focus:border-[var(--k-amber)] focus:text-[var(--k-text)] focus:font-mono focus:text-[10px]">
        SKIP TO MAIN CONSOLE
      </a>

      {/* ── GlobalHeader ──────────────────────────────────────────────────────── */}
      <header className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-4 h-12 border-b border-[var(--k-border)] bg-[var(--k-panel)]/90 backdrop-blur-sm z-20 shrink-0" role="banner">
        <div
          className="grid place-items-center h-7 w-7 rounded-md font-mono text-[12px] font-black text-black k-brand-glow shrink-0"
          style={{ background: 'linear-gradient(135deg, #f59e0b, #b45309)' }}
          aria-hidden
        >
          K3
        </div>
        <div className="min-w-0 hidden xs:block">
          <div className="text-[13px] font-bold leading-none tracking-tight">KARIEGA</div>
          <div className="k-label !text-[8.5px] mt-0.5 truncate">MLOps C&amp;C · Enterprise Asset Monitoring</div>
        </div>
        <div className="h-5 w-px bg-[var(--k-border)] shrink-0 hidden sm:block" aria-hidden />

        {/* FSM + engine + WORM pills */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1 justify-end sm:justify-start">
          <Pill dot={systemStatus === 'STEADY_STATE_LOCKED' ? 'good' : systemStatus === 'FAIL_CLOSED' ? 'bad' : systemStatus === 'DEGRADED' ? 'warn' : 'warn'} label={systemStatus === 'STEADY_STATE_LOCKED' ? 'STEADY·LOCKED' : systemStatus} title={`system status: ${systemStatus}`} className="hidden sm:inline-flex" />
          <Pill dot={engine.connected ? 'good' : 'bad'} label={engine.connected ? 'ENGINE' : 'OFFLINE'} pulse={engine.connected} />
          <span
            className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] px-2 py-0.5 font-mono text-[8.5px] font-bold tracking-widest whitespace-nowrap text-[var(--k-cyan)]"
            title="WORM chain sequence (live)"
            aria-live={liveFeedMuted ? 'off' : 'polite'}
            aria-atomic="true"
          >
            WORM {engine.chainMeta?.seq ?? business?.chain.seq ?? 0}
          </span>
          <SimBadge className="hidden xs:inline-flex" />
          <OperationalModePill role={role} />
        </div>

        {/* WIDGET | GRID toggle (the two natures of the dashboard) */}
        <div className="hidden sm:flex items-center rounded-md border border-[var(--k-border-hi)] overflow-hidden shrink-0" role="group" aria-label="dashboard view mode">
          {(['command', 'grid'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              title={v === 'command' ? 'Widget View — passive monitoring' : 'Spreadsheet View — active management'}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-[9px] font-bold tracking-widest transition-colors',
                view === v ? 'bg-[var(--k-amber-t)] text-[#fbbf24]' : 'text-[var(--k-faint)] hover:text-[var(--k-muted)] hover:bg-[var(--k-panel-hi)]',
              )}
            >
              {v === 'command' ? <Gauge className="h-3 w-3" aria-hidden /> : <Table2 className="h-3 w-3" aria-hidden />}
              {v === 'command' ? 'WIDGETS' : 'GRID'}
            </button>
          ))}
        </div>

        {/* role switcher */}
        <Select value={role} onValueChange={(v) => setRole(v as UserRole)}>
          <SelectTrigger
            aria-label="switch user role (RBAC)"
            className="h-7 w-[92px] sm:w-[104px] rounded-md border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] font-mono text-[9px] font-bold tracking-widest text-[#fbbf24] hover:bg-[var(--k-panel-hi2)] focus-visible:ring-0"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="border-[var(--k-border-hi)] bg-[var(--k-panel-hi)]">
            {ROLE_ITEMS.map((r) => (
              <SelectItem key={r.id} value={r.id} className="font-mono text-[10px] tracking-wide focus:bg-[var(--k-panel-hi2)] focus:text-[var(--k-text)]">
                {r.short} {r.id === role ? '· ACTIVE' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* a11y menu */}
        <DropdownMenu>
          <DropdownMenuTrigger
            className="grid place-items-center h-7 w-7 rounded-md border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:text-[var(--k-text)] hover:bg-[var(--k-panel-hi2)] shrink-0"
            aria-label="accessibility and visual modes"
          >
            <Accessibility className="h-3.5 w-3.5" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[230px] border-[var(--k-border-hi)] bg-[var(--k-panel-hi)]">
            <DropdownMenuLabel className="font-mono text-[9px] tracking-[0.12em] text-[var(--k-faint)]">VISUAL MODE</DropdownMenuLabel>
            {(['cyberpunk', 'contrast', 'focus'] as const).map((m) => (
              <DropdownMenuItem key={m} onSelect={() => setVisualMode(m)} className={cn('gap-2 font-mono text-[10px] tracking-wide focus:bg-[var(--k-panel-hi2)] focus:text-[var(--k-text)]', visualMode === m && 'text-[#fbbf24]')}>
                {visualMode === m ? '●' : '○'} {m === 'cyberpunk' ? 'Cyberpunk (default)' : m === 'contrast' ? 'High contrast' : 'Focus mode'}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator className="bg-[var(--k-border)]" />
            <DropdownMenuItem onSelect={() => toggleMotion()} className="gap-2 font-mono text-[10px] tracking-wide focus:bg-[var(--k-panel-hi2)] focus:text-[var(--k-text)]">
              {motionOff ? '●' : '○'} Motion reduction {motionOff ? 'ON' : 'OFF'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toggleLiveFeedMute()} className="gap-2 font-mono text-[10px] tracking-wide focus:bg-[var(--k-panel-hi2)] focus:text-[var(--k-text)]">
              {liveFeedMuted ? '●' : '○'} {liveFeedMuted ? 'Live feed muted' : 'Mute live feed (SR)'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* ⌘K + re-boot */}
        <button
          onClick={() => cc.setPaletteOpen(true)}
          aria-label="open command palette (Cmd K)"
          title="Command palette — Cmd+K / Ctrl+K"
          className="hidden sm:grid place-items-center h-7 w-7 rounded-md border border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24] hover:bg-[#f59e0b]/25 shrink-0"
        >
          <CommandIcon className="h-3.5 w-3.5" aria-hidden />
        </button>
        <button
          onClick={() => cc.reBoot()}
          aria-label="re-run boot handshake"
          title="Re-run the boot handshake — trust is re-earned"
          className="grid place-items-center h-7 w-7 rounded-md border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-faint)] hover:text-[#fbbf24] hover:bg-[var(--k-panel-hi2)] shrink-0"
        >
          <Power className="h-3.5 w-3.5" aria-hidden />
        </button>
      </header>

      {/* ── Body: rail + main ─────────────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0">
        <nav className="hidden md:flex flex-col gap-0.5 p-2 border-r border-[var(--k-border)] bg-[var(--k-panel)]/50 w-[76px] shrink-0 overflow-y-auto custom-scrollbar" aria-label="console views">
          <RailGroup items={navCommand} view={view} setView={setView} label="COMMAND" />
          <div className="h-px mx-2 my-1 bg-[var(--k-border)]" aria-hidden />
          <RailGroup items={navOps} view={view} setView={setView} label="OPS" />
          <div className="flex-1" />
          <div className="flex flex-col items-center gap-1 py-2 text-center shrink-0">
            <span className="k-value text-[8px] text-[var(--k-faint)] leading-tight">
              {counts.failClosed > 0 ? <Thermometer className="h-3 w-3 text-[#f87171] mx-auto mb-1" aria-label="fail-closed assets present" /> : null}
              <span className="text-[#34d399]">{counts.live}</span>/<span>{counts.total}</span>
              <br />assets live
            </span>
          </div>
        </nav>

        <main id="kariega-main" className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4" role="main" aria-label={`${view} view`}>
          {engine.engineDown && !engine.sites.length && view !== 'ledger' ? (
            <div className="k-panel p-6 text-center space-y-3">
              <WifiOff className="h-6 w-6 text-[#f87171] mx-auto" aria-hidden />
              <div className="text-sm font-semibold">Estate engine unreachable</div>
              <p className="text-[11px] text-[var(--k-muted)] max-w-md mx-auto leading-relaxed">
                The engine mini-service (port 3011/3012) is not responding. The WORM chain on disk remains independently
                verifiable — open the Ledger view and run the verifier, or restart the engine with{' '}
                <span className="k-value text-[var(--k-cyan)]">bun run dev</span> in{' '}
                <span className="k-value text-[var(--k-cyan)]">mini-services/kariega-engine</span>.
              </p>
              <div className="flex justify-center gap-2 pt-1">
                <button onClick={() => setView('ledger')} className="font-mono text-[10px] tracking-widest text-[#34d399] border border-[#10b981]/40 bg-[var(--k-green-t)] rounded px-3 py-1.5">OPEN LEDGER</button>
                <button onClick={() => void engine.init()} className="font-mono text-[10px] tracking-widest text-[var(--k-muted)] border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] rounded px-3 py-1.5">RETRY ENGINE</button>
              </div>
            </div>
          ) : (
            <div className="k-fade-in max-w-[1600px] mx-auto">{body}</div>
          )}
        </main>
      </div>

      {/* ── Fail-closed banner (override window · read-only preservation) ── */}
      {business?.locked.active !== undefined && (
        <FailClosedOverlay business={business} role={role} now={clock.getTime()} />
      )}

      {/* ── Statusbar (sticky footer) ────────────────────────────────────────────────────────────── */}
      <footer className="flex items-center gap-2 px-2.5 sm:px-3 h-7 border-t border-[var(--k-border)] bg-[var(--k-panel)] text-[var(--k-faint)] shrink-0 overflow-hidden" role="contentinfo">
        <span className="k-value text-[8.5px] tracking-wide whitespace-nowrap hidden sm:inline" title="Founding doctrine">ZERO-PRIMITIVES LAW · FAIL-CLOSED</span>
        <span className="hidden sm:inline text-[var(--k-border-hi)]" aria-hidden>|</span>
        <span
          className="k-value text-[8.5px] whitespace-nowrap"
          title={engine.chainMeta?.head ?? business?.chain.head ?? undefined}
          aria-live={liveFeedMuted ? 'off' : 'polite'}
          aria-atomic="true"
        >
          WORM HEAD <span className="text-[var(--k-cyan)]">{shortHash(engine.chainMeta?.head ?? business?.chain.head, 8)}</span>
          <span className="text-[var(--k-faint)]"> · {engine.chainMeta?.entriesCount ?? business?.chain.entriesCount ?? 0} entries</span>
        </span>
        <span className="text-[var(--k-border-hi)] hidden sm:inline" aria-hidden>|</span>
        <span className="k-value text-[8.5px] whitespace-nowrap hidden sm:inline">15s / 60s windows</span>
        <span className="flex-1" />
        <button
          onClick={toggleLiveFeedMute}
          aria-label={liveFeedMuted ? 'unmute live feed for screen readers' : 'mute live feed for screen readers'}
          title={liveFeedMuted ? 'WORM ticker aria-live: OFF (muted)' : 'WORM ticker aria-live: polite — mute for screen-reader relief'}
          className={cn('grid place-items-center h-5 w-5 rounded shrink-0 transition-colors', liveFeedMuted ? 'text-[#f87171] bg-[var(--k-red-t)]' : 'text-[var(--k-faint)] hover:text-[var(--k-muted)]')}
        >
          {liveFeedMuted ? <VolumeX className="h-3 w-3" aria-hidden /> : <Volume2 className="h-3 w-3" aria-hidden />}
        </button>
        <span className="k-value text-[8.5px] text-[#fbbf24] whitespace-nowrap">SIM ESTATE</span>
        <span className="text-[var(--k-border-hi)] hidden sm:inline" aria-hidden>|</span>
        <span className="k-value text-[8.5px] whitespace-nowrap hidden sm:inline" title="Edge agents: kilo edge-trainer mesh">EDGE-OFFLINE-FIRST</span>
        <span className="text-[var(--k-border-hi)] hidden xs:inline" aria-hidden>|</span>
        <span className="k-value text-[8.5px] text-[var(--k-muted)] tabular-nums" suppressHydrationWarning>{clock.toLocaleTimeString('en-ZA', { hour12: false })}</span>
      </footer>

      {/* ── Mobile nav strip (all accessible views, scrollable) ───────────────── */}
      <nav
        className="md:hidden flex gap-1 overflow-x-auto border-t border-[var(--k-border)] bg-[var(--k-panel)] shrink-0 custom-scrollbar"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        aria-label="console views"
      >
        {allNav.map((v) => {
          const Icon = v.icon
          const active = view === v.id
          return (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              aria-current={active ? 'page' : undefined}
              aria-label={v.label}
              className={cn('flex flex-col items-center justify-center gap-0.5 min-h-[50px] min-w-[64px] px-2 shrink-0 relative', active ? 'text-[#fbbf24]' : 'text-[var(--k-faint)]')}
            >
              {active && <span className="absolute top-0 left-2 right-2 h-0.5 bg-[#f59e0b] rounded-full" aria-hidden />}
              <Icon className="h-[18px] w-[18px]" aria-hidden />
              <span className="font-mono text-[7.5px] font-semibold tracking-widest uppercase">{v.label}</span>
            </button>
          )
        })}
      </nav>

      {/* ── Overlays ──────────────────────────────────────────────────────────── */}
      {business?.locked.active !== undefined && (
        <FailClosedOverlay business={business} role={role} now={clock.getTime()} />
      )}
      <CommandPalette />
    </div>
  )
}

// ── Rail group ───────────────────────────────────────────────────────────────

function RailGroup({ items, view, setView, label }: { items: NavItem[]; view: CommandCenterView; setView: (v: CommandCenterView) => void; label: string }) {
  return (
    <>
      <span className="k-label !text-[7.5px] px-1 pt-1 pb-0.5 text-center tracking-[0.18em]">{label}</span>
      {items.map((v) => {
        const Icon = v.icon
        const active = view === v.id
        return (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            title={v.hint}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex flex-col items-center gap-1 py-2.5 rounded-lg border transition-colors min-h-[56px] justify-center',
              active
                ? 'border-[#f59e0b]/50 bg-[var(--k-amber-t)] text-[#fbbf24]'
                : 'border-transparent text-[var(--k-faint)] hover:bg-[var(--k-panel-hi)] hover:text-[var(--k-muted)]',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            <span className="font-mono text-[8.5px] font-semibold tracking-widest uppercase">{v.label}</span>
          </button>
        )
      })}
    </>
  )
}

// ── Operational mode pill (SIM/LIVE toggle, Class A only) ───────────────────

function OperationalModePill({ role }: { role: UserRole }) {
  const operationalMode = useCommandCenter((s) => s.operationalMode)
  const setOperationalMode = useCommandCenter((s) => s.setOperationalMode)
  const { toast } = useToast()
  const isLive = operationalMode === 'LIVE'
  const canToggle = role === 'FOUNDER_CLASS_A'

  const toggle = async () => {
    if (!canToggle) return
    const next: SystemMode = isLive ? 'SIM' : 'LIVE'
    // Persist to the server so every route/module instance flips with us.
    try {
      const res = await fetch('/api/hydro/mode', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: next }),
      })
      if (!res.ok) throw new Error(`mode route ${res.status}`)
    } catch {
      toast({
        title: 'Mode switch failed',
        description: 'The server did not acknowledge the SIM/LIVE switch. Reverting.',
        variant: 'destructive',
      })
      return
    }
    setOperationalMode(next)
    toast({
      title: next === 'LIVE' ? 'SIM → LIVE' : 'LIVE → SIM',
      description:
        next === 'LIVE'
          ? 'Simulated telemetry disabled; sensors read SENSOR_ABSENT until a real ingest arrives.'
          : 'Simulated telemetry re-enabled; random walk + leak injection resume.',
      variant: next === 'LIVE' ? 'default' : 'default',
    })
  }

  const title = canToggle
    ? 'Operational mode — SIM uses simulated telemetry; LIVE ingests real sensor data (Class A toggles)'
    : `Operational mode — Class A only may switch mode (currently ${operationalMode})`
  const ariaLabel = canToggle
    ? `operational mode ${operationalMode} — click to toggle to ${isLive ? 'SIM' : 'LIVE'}`
    : `operational mode ${operationalMode} — Class A only may switch`

  const className = cn(
    'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold tracking-widest whitespace-nowrap',
    isLive
      ? 'border-[#10b981]/50 bg-[var(--k-green-t)] text-[#34d399]'
      : 'border-[#f59e0b]/50 bg-[var(--k-amber-t)] text-[#fbbf24]',
    canToggle && 'hover:opacity-80 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f59e0b]',
  )

  if (!canToggle) {
    return (
      <span className={className} title={title} aria-live="polite" aria-label={ariaLabel}>
        <span className={cn('k-dot', isLive ? 'k-dot-live' : 'k-dot-warn', isLive && 'animate-pulse')} aria-hidden />
        {operationalMode}
      </span>
    )
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={className}
      title={title}
      aria-live="polite"
      aria-label={ariaLabel}
      aria-pressed={isLive}
    >
      <FlaskConical className="h-3 w-3" aria-hidden />
      <span className={cn('k-dot', isLive ? 'k-dot-live' : 'k-dot-warn', isLive && 'animate-pulse')} aria-hidden />
      {operationalMode}
    </button>
  )
}

// ── Status pill ──────────────────────────────────────────────────────────────

function Pill({ dot, label, pulse, className, title }: { dot: 'good' | 'warn' | 'bad'; label: string; pulse?: boolean; className?: string; title?: string }) {
  const dotClass = dot === 'good' ? 'k-dot-live' : dot === 'warn' ? 'k-dot-warn' : 'k-dot-bad'
  const textClass = dot === 'good' ? 'text-[#34d399]' : dot === 'warn' ? 'text-[#fbbf24]' : 'text-[#f87171]'
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 rounded-full border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] px-2 py-0.5 font-mono text-[8.5px] font-bold tracking-widest whitespace-nowrap', textClass, className)}
      title={title}
    >
      <span className={cn('k-dot', dotClass, pulse && 'animate-pulse')} aria-hidden />
      {label}
    </span>
  )
}

// ── The Operational Grid section (wired to the WORM-receipted API) ───────────

function GridSection({ role, nodes, chainHead, gates }: { role: UserRole; nodes: BusinessNode[]; chainHead: string; gates: TrustGateInfo[] }) {
  const action = useBusinessAction()
  const { toast } = useToast()

  const consent = async (code: string, basis: ConsentBasis) => {
    const res = await action.run<{ ok?: boolean; error?: string }>(`/api/v1/business/nodes/${code}/consent`, { consentBasis: basis })
    if (!res.ok) toast({ title: 'Consent update failed closed', description: res.error, variant: 'destructive' })
    else toast({ title: `PROFILE_UPDATED · ${code}`, description: `POPIA lawful basis → ${basis}. The previous value remains in chain history.` })
  }

  const retire = async (codes: string[]) => {
    for (const code of codes) {
      const res = await action.run<{ ok?: boolean; error?: string }>(`/api/v1/business/nodes/${code}/retire`)
      if (!res.ok) toast({ title: `Retirement failed · ${code}`, description: res.error, variant: 'destructive' })
    }
    if (codes.length) toast({ title: 'NODE_RETIRED', description: `${codes.length} node(s) archived in place — the WORM record is never deleted.` })
  }

  const restore = async (codes: string[]) => {
    for (const code of codes) {
      const res = await action.run<{ ok?: boolean; error?: string }>(`/api/v1/business/nodes/${code}/status`, { status: 'STEADY_STATE' })
      if (!res.ok) toast({ title: `Restore failed · ${code}`, description: res.error, variant: 'destructive' })
    }
    if (codes.length) toast({ title: 'NODE_STATUS', description: `${codes.length} node(s) restored to STEADY_STATE — soak clock RESET (dropout rule).` })
  }

  const pilotEmail = async (codes: string[]) => {
    const res = await action.run<{ ok?: boolean; sent?: number; error?: string }>('/api/v1/business/pilot-email', { codes })
    if (res.ok) toast({ title: 'PILOT_EMAIL_SENT', description: `${res.sent ?? codes.length} recipient(s) — outreach recorded against each node's consent basis.` })
    else toast({ title: 'Outreach failed closed', description: res.error, variant: 'destructive' })
  }

  const exportCsv = async (codes: string[]) => {
    const res = await action.run<{ ok?: boolean; csv?: string; sha256?: string; rows?: number; error?: string }>('/api/v1/business/export', { codes })
    if (res.ok && res.csv) {
      const blob = new Blob([res.csv], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `kariega-grid-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast({ title: 'EXPORT_RECEIPT', description: `${res.rows} rows exported · content sha256 ${res.sha256?.slice(0, 12)}… — the export itself is evidence.` })
    } else {
      toast({ title: 'Export failed closed', description: res.error, variant: 'destructive' })
    }
  }

  const injectAnomaly = async (code: string) => {
    const res = await action.run<{ ok?: boolean; message?: string; error?: string }>(`/api/v1/business/nodes/${code}/anomaly`)
    if (res.ok) toast({ title: 'SIM THERMAL DRILL', description: `${code} APU temp will cross 85°C — THERMAL_BREACH will commit and the console will lock FAIL_CLOSED (Class A TOTP exit).` })
    else toast({ title: 'Drill failed closed', description: res.error, variant: 'destructive' })
  }

  const provision = async () => {
    const res = await action.run<{ ok?: boolean; node?: { code: string; site: string }; error?: string }>('/api/v1/business/nodes', { simulated: true })
    if (res.ok && res.node) toast({ title: `NODE_PROVISIONED · ${res.node.code}`, description: `${res.node.site} — telemetry registered on the engine wire (SIM).` })
    else toast({ title: 'Provisioning failed closed', description: res.error, variant: 'destructive' })
  }

  return (
    <OperationalGrid
      nodes={nodes}
      chainHead={chainHead}
      role={role}
      gates={gates}
      onConsentChange={consent}
      onRetire={retire}
      onPilotEmail={pilotEmail}
      onExportCsv={exportCsv}
      onInjectAnomaly={injectAnomaly}
      onRestore={restore}
      onProvision={provision}
    />
  )
}

// ── The Integration Hub section (wired) ─────────────────────────────────────

function IntegrationsSection({ role }: { role: UserRole }) {
  const { data: business } = useBusinessState()
  const action = useBusinessAction()
  const { toast } = useToast()
  if (!business) {
    return <div className="k-panel p-6 text-center font-mono text-[10px] text-[var(--k-faint)]" aria-busy="true">LOADING INTEGRATION RAILS…</div>
  }

  const toggle = async (id: string) => {
    const res = await action.run<{ ok?: boolean; status?: string; error?: string }>('/api/v1/business/integrations/toggle', { id })
    if (res.ok) toast({ title: 'INTEGRATION_CONFIGURED', description: `${id} → ${res.status}. Configuration is a receipt.` })
    else toast({ title: 'Toggle failed closed', description: res.error, variant: 'destructive' })
  }

  const simulatePayment: Parameters<typeof IntegrationHub>[0]['onSimulatePayment'] = async (provider, amountZar) => {
    return action.run<{ ok?: boolean; duplicate?: boolean; error?: string }>('/api/v1/business/integrations/simulate-payment', { provider, amountZar, trustGate: '3A', nodeId: 'GQE-N01' })
  }

  const saveDiscordUrl = async (url: string) => {
    const res = await action.run<{ ok?: boolean; error?: string }>('/api/v1/business/integrations/discord', { url })
    if (res.ok) toast({ title: 'INTEGRATION_CONFIGURED', description: 'Discord webhook URL saved (masked on chain) — run TEST MESSAGE.' })
    else toast({ title: 'URL rejected', description: res.error, variant: 'destructive' })
  }

  const testDiscord = async () => {
    return action.run<{ ok?: boolean; error?: string }>('/api/v1/business/integrations/test-discord')
  }

  const configureWhatsApp = async (templateId: string) => {
    const res = await action.run<{ ok?: boolean; error?: string }>('/api/v1/business/integrations/whatsapp', { templateId })
    if (res.ok) toast({ title: 'Template submitted', description: `${templateId} — status honestly remains PENDING_TEMPLATE_APPROVAL (approval is Meta's, not ours).` })
    else toast({ title: 'Submission failed closed', description: res.error, variant: 'destructive' })
  }

  const sync = async (id: string) => {
    const res = await action.run<{ ok?: boolean; error?: string }>('/api/v1/business/integrations/sync', { id })
    if (res.ok) toast({ title: 'INTEGRATION_SYNCED', description: `${id} sync cycle completed — receipt on chain.` })
    else toast({ title: 'Sync failed closed', description: res.error, variant: 'destructive' })
  }

  return (
    <IntegrationHub
      integrations={business.integrations}
      chainHead={business.chain.head}
      role={role}
      mrrTotal={business.profile.mrrTotal}
      gates={business.gates}
      onToggle={toggle}
      onSimulatePayment={simulatePayment}
      onSaveDiscordUrl={saveDiscordUrl}
      onTestDiscord={testDiscord}
      onConfigureWhatsApp={configureWhatsApp}
      onSync={sync}
    />
  )
}
