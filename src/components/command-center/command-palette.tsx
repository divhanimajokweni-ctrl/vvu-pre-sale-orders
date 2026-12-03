'use client'

// ============================================================================
// KARIEGA · Command Palette (Cmd+K / Ctrl+K) — power users never click menus.
//
// Type-ahead access to the whole Constitution surface: view navigation
// (RBAC-gated — a hidden view never appears, not even greyed), role
// shape-shifting (the console re-renders as Class A / Class B / Operator),
// sensory modes (contrast / focus / motion / screen-reader mute), power
// actions (re-run the boot handshake, jump straight to the WORM verifier)
// and node search ("GQE-N02" lands you in the grid). Every navigation is
// keyboard-first; the palette itself is a single Tab-free list.
// ============================================================================

import { useEffect } from 'react'
import {
  Bot,
  Boxes,
  Contrast,
  Cpu,
  Droplets,
  Eye,
  Factory,
  Gauge,
  LayoutGrid,
  Link2,
  LockKeyhole,
  MapPin,
  MessageSquare,
  MousePointerClick,
  Headset,
  Orbit,
  Power,
  QrCode,
  ScrollText,
  Radar,
  Rows3,
  ScanEye,
  Shield,
  ShieldCheck,
  Sparkles,
  Table2,
  Target,
  UserCog,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import { useBusinessState } from '@/lib/business/client'
import { ROLE_VIEWS, useCommandCenter } from '@/store/command-center'
import type { CommandCenterView } from '@/lib/business/types'

const VIEW_META: Record<CommandCenterView, { label: string; icon: typeof Factory; group: 'COMMAND CENTER' | 'OPS MODULES' }> = {
  command: { label: 'Command Center · widgets', icon: Gauge, group: 'COMMAND CENTER' },
  onboarding: { label: 'The Kariega Protocol · onboarding funnel', icon: Sparkles, group: 'COMMAND CENTER' },
  grid: { label: 'Operational Grid · spreadsheet', icon: Table2, group: 'COMMAND CENTER' },
  integrations: { label: 'Integration Hub · settings', icon: MessageSquare, group: 'COMMAND CENTER' },
  ledger: { label: 'WORM Ledger · evidence chain', icon: Link2, group: 'COMMAND CENTER' },
  presale: { label: 'Pre-Sale One-Pager · prices + Kariega V2 proof + QR', icon: QrCode, group: 'COMMAND CENTER' },
  ratecard: { label: 'Rate Card & 90-Day Fleet Lease · VVU-AGMT-2026-V1 · printable', icon: ScrollText, group: 'COMMAND CENTER' },
  ipstrategy: { label: 'IP Protection & Licensing · VVU-IP-2026-V1 · Class A only', icon: ShieldCheck, group: 'COMMAND CENTER' },
  chain: { label: 'Engine Chain · Kariega WORM stream', icon: Link2, group: 'OPS MODULES' },
  outreach: { label: 'Outreach · business development pipeline', icon: Target, group: 'COMMAND CENTER' },
  twin: { label: 'Planetary Digital Twin · Gqeberha observatory', icon: Orbit, group: 'COMMAND CENTER' },
  perry: { label: 'Perry · embodied agent mesh (TTS lip-sync)', icon: Headset, group: 'COMMAND CENTER' },
  vvu: { label: 'VVU Estate · ground-truth evidence console', icon: Radar, group: 'COMMAND CENTER' },
  estate: { label: 'Estate · fail-closed telemetry', icon: Factory, group: 'OPS MODULES' },
  pipeline: { label: 'Pipeline · six-phase YOLO', icon: Cpu, group: 'OPS MODULES' },
  models: { label: 'Models · registry + drift', icon: Boxes, group: 'OPS MODULES' },
  events: { label: 'Sentinel Events · CV stream', icon: Eye, group: 'OPS MODULES' },
  agents: { label: 'Agents · orchestrator mesh', icon: Bot, group: 'OPS MODULES' },
  hydro: { label: 'Hydro-Gateway · leak detection', icon: Droplets, group: 'OPS MODULES' },
}

const ROLE_META = [
  { id: 'FOUNDER_CLASS_A', label: 'Class A · Founder/CEO — full custody', icon: Shield },
  { id: 'TRUST_CLASS_B', label: 'Class B · Trust/ESD — financials read-only', icon: LockKeyhole },
  { id: 'OPERATOR', label: 'Operator · Security/MLOps — financials hidden', icon: UserCog },
] as const

export function CommandPalette() {
  const {
    paletteOpen,
    setPaletteOpen,
    view,
    setView,
    role,
    setRole,
    visualMode,
    setVisualMode,
    motionOff,
    toggleMotion,
    liveFeedMuted,
    toggleLiveFeedMute,
    reBoot,
  } = useCommandCenter()
  const { data: business } = useBusinessState()

  // global hotkey — Cmd+K / Ctrl+K (the only global listener in the console)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(!paletteOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paletteOpen, setPaletteOpen])

  const accessibleViews = ROLE_VIEWS[role]
  const navViews = accessibleViews.filter((v) => v !== view)

  function go(v: CommandCenterView) {
    setView(v)
    setPaletteOpen(false)
  }

  function switchRole(next: typeof role) {
    // RBAC guard: if the current view is forbidden for the new role, fall back
    // to the command center (a hidden view is never left on screen).
    if (!ROLE_VIEWS[next].includes(view)) setView('command')
    setRole(next)
    setPaletteOpen(false)
  }

  const nodes = (business?.nodes ?? []).filter((n) => !n.retired && n.status !== 'RETIRED')

  return (
    <CommandDialog
      open={paletteOpen}
      onOpenChange={setPaletteOpen}
      title="Kariega command palette"
      description="Type a command, view, or node code"
      className="!bg-[var(--k-panel)] !border-[var(--k-border-hi)] !max-w-[560px] sm:!rounded-lg"
    >
      <CommandInput placeholder="Type a command, view, or node code…" className="!text-[12px] !font-mono !placeholder:text-[var(--k-faint)]" />
      <CommandList className="!max-h-[52dvh] custom-scrollbar">
        <CommandEmpty className="!py-6 !text-center">
          <span className="font-mono text-[10.5px] text-[var(--k-faint)]">no matching command — the Constitution offers nothing unlisted</span>
        </CommandEmpty>

        <CommandGroup heading="NAVIGATE" className="[&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:!text-[9px] [&_[cmdk-group-heading]]:!tracking-[0.14em] [&_[cmdk-group-heading]]:!font-mono [&_[cmdk-group-heading]]:!text-[var(--k-faint)] [&_[cmdk-group-heading]]:!bg-transparent">
          {navViews.map((v) => {
            const m = VIEW_META[v]
            const Icon = m.icon
            return (
              <CommandItem key={v} value={`${m.label} ${v}`} onSelect={() => go(v)} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
                <Icon className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden />
                <span className="truncate">{m.label}</span>
                <span className="ml-auto font-mono text-[8.5px] text-[var(--k-faint)] uppercase">{m.group}</span>
              </CommandItem>
            )
          })}
        </CommandGroup>

        {nodes.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="EDGE NODES" className="[&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:!text-[9px] [&_[cmdk-group-heading]]:!tracking-[0.14em] [&_[cmdk-group-heading]]:!font-mono [&_[cmdk-group-heading]]:!text-[var(--k-faint)] [&_[cmdk-group-heading]]:!bg-transparent">
              {nodes.map((n) => (
                <CommandItem key={n.code} value={`${n.code} ${n.name} ${n.site}`} onSelect={() => go('grid')} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
                  <MapPin className="!h-3.5 !w-3.5 !text-[var(--k-cyan)]" aria-hidden />
                  <span>{n.code}</span>
                  <span className="text-[var(--k-muted)] truncate">{n.site}</span>
                  <span className="ml-auto font-mono text-[8.5px] text-[var(--k-faint)]">{n.steadyHours.toFixed(1)}h soak · {n.status}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        <CommandSeparator />
        <CommandGroup heading="ROLE — SHAPE-SHIFT THE CONSOLE (RBAC)" className="[&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:!text-[9px] [&_[cmdk-group-heading]]:!tracking-[0.14em] [&_[cmdk-group-heading]]:!font-mono [&_[cmdk-group-heading]]:!text-[var(--k-faint)] [&_[cmdk-group-heading]]:!bg-transparent">
          {ROLE_META.map((r) => (
            <CommandItem
              key={r.id}
              value={`role ${r.label}`}
              onSelect={() => switchRole(r.id)}
              disabled={r.id === role}
              className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)] data-[disabled=true]:!opacity-60"
            >
              <r.icon className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden />
              <span className="truncate">{r.label}</span>
              {r.id === role && <span className="ml-auto font-mono text-[8.5px] text-[#34d399] uppercase">active</span>}
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="SENSORY MODES (A11Y)" className="[&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:!text-[9px] [&_[cmdk-group-heading]]:!tracking-[0.14em] [&_[cmdk-group-heading]]:!font-mono [&_[cmdk-group-heading]]:!text-[var(--k-faint)] [&_[cmdk-group-heading]]:!bg-transparent">
          <CommandItem value="cyberpunk mode" onSelect={() => { setVisualMode('cyberpunk'); setPaletteOpen(false) }} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
            <Sparkles className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden />
            Cyberpunk mode {visualMode === 'cyberpunk' && <span className="ml-auto text-[8.5px] text-[#34d399] uppercase">active</span>}
          </CommandItem>
          <CommandItem value="high contrast mode" onSelect={() => { setVisualMode('contrast'); setPaletteOpen(false) }} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
            <Contrast className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden />
            High-contrast mode {visualMode === 'contrast' && <span className="ml-auto text-[8.5px] text-[#34d399] uppercase">active</span>}
          </CommandItem>
          <CommandItem value="focus mode" onSelect={() => { setVisualMode('focus'); setPaletteOpen(false) }} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
            <ScanEye className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden />
            Focus mode — dim all but the active widget {visualMode === 'focus' && <span className="ml-auto text-[8.5px] text-[#34d399] uppercase">active</span>}
          </CommandItem>
          <CommandItem value="toggle motion reduction" onSelect={() => { toggleMotion(); setPaletteOpen(false) }} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
            <MousePointerClick className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden />
            {motionOff ? 'Motion: OFF — re-enable pulses & scanlines' : 'Motion reduction — kill pulses, scanlines, ticker'}
          </CommandItem>
          <CommandItem value="mute live feed screen reader" onSelect={() => { toggleLiveFeedMute(); setPaletteOpen(false) }} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
            {liveFeedMuted ? <VolumeX className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden /> : <Volume2 className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden />}
            {liveFeedMuted ? 'Unmute WORM ticker (aria-live)' : 'Mute WORM ticker — screen-reader relief'}
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="POWER" className="[&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:!text-[9px] [&_[cmdk-group-heading]]:!tracking-[0.14em] [&_[cmdk-group-heading]]:!font-mono [&_[cmdk-group-heading]]:!text-[var(--k-faint)] [&_[cmdk-group-heading]]:!bg-transparent">
          <CommandItem value="reboot re-run boot handshake" onSelect={() => { reBoot(); setPaletteOpen(false) }} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
            <Power className="!h-3.5 !w-3.5 !text-[#fbbf24]" aria-hidden />
            Re-run boot handshake — trust is re-earned, never cached
          </CommandItem>
          <CommandItem value="verify worm chain ledger" onSelect={() => go('ledger')} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
            <Rows3 className="!h-3.5 !w-3.5 !text-[#34d399]" aria-hidden />
            Verify the WORM chain — offline, pure math
          </CommandItem>
          {role === 'FOUNDER_CLASS_A' && (
            <CommandItem value="layout grid widgets spreadsheet" onSelect={() => go('grid')} className="!text-[11px] !py-2 !font-mono !text-[var(--k-text)] hover:!bg-[var(--k-panel-hi)]">
              <LayoutGrid className="!h-3.5 !w-3.5 !text-[var(--k-muted)]" aria-hidden />
              Spreadsheet view — bulk ops on the corridor grid
            </CommandItem>
          )}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
