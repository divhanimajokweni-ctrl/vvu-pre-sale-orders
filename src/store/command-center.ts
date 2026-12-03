'use client'

// ============================================================================
// KARIEGA · Command Center store — the FSM shell above the estate console.
//
// The Constitution of Kariega lives here as UI state:
//   · bootPhase  BOOTING → CONNECTING → SYNCING → READY (| DEGRADED)
//   · role       FOUNDER_CLASS_A | TRUST_CLASS_B | OPERATOR (RBAC shape-shifting)
//   · visualMode cyberpunk | contrast | focus (sensory-overload protection)
//   · motionOff  kills pulsing dots / scanlines / ticker scroll
//   · liveFeedMuted silences the aria-live WORM ticker for screen-reader users
//   · unlockUntil the Class A TOTP override window (read-only preservation)
// Preferences persist locally; boot state never does (every login re-verifies).
// ============================================================================

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { BootReport, CommandCenterView, SystemMode, UserRole, VisualMode } from '@/lib/business/types'

export type { CommandCenterView }

export interface CommandCenterState {
  // boot finite state machine
  bootPhase: 'IDLE' | 'BOOTING' | 'CONNECTING' | 'SYNCING' | 'READY' | 'DEGRADED'
  bootReport: BootReport | null
  // navigation + console
  view: CommandCenterView
  // RBAC + accessibility preferences (persisted)
  role: UserRole
  visualMode: VisualMode
  motionOff: boolean
  liveFeedMuted: boolean
  // command palette
  paletteOpen: boolean
  // fail-closed override window (ms epoch; null = no active override)
  unlockUntil: number | null
  // operational mode — SIM (fabricated telemetry, demo) | LIVE (real ingest only, No-Primitives Law)
  operationalMode: SystemMode

  setBootPhase: (phase: CommandCenterState['bootPhase']) => void
  setBootReport: (report: BootReport | null) => void
  setView: (view: CommandCenterView) => void
  setRole: (role: UserRole) => void
  setVisualMode: (mode: VisualMode) => void
  toggleMotion: () => void
  toggleLiveFeedMute: () => void
  setPaletteOpen: (open: boolean) => void
  setUnlockUntil: (until: number | null) => void
  setOperationalMode: (mode: SystemMode) => void
  reBoot: () => void
}

const DEFAULT_VIEW: CommandCenterView = 'command'

export const useCommandCenter = create<CommandCenterState>()(
  persist(
    (set) => ({
      bootPhase: 'IDLE',
      bootReport: null,
      view: DEFAULT_VIEW,
      role: 'FOUNDER_CLASS_A',
      visualMode: 'cyberpunk',
      motionOff: false,
      liveFeedMuted: false,
      paletteOpen: false,
      unlockUntil: null,
      operationalMode: 'SIM',

      setBootPhase: (bootPhase) => set({ bootPhase }),
      setBootReport: (bootReport) => set({ bootReport }),
      setView: (view) => set({ view }),
      setRole: (role) => set({ role }),
      setVisualMode: (visualMode) => set({ visualMode }),
      toggleMotion: () => set((s) => ({ motionOff: !s.motionOff })),
      toggleLiveFeedMute: () => set((s) => ({ liveFeedMuted: !s.liveFeedMuted })),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      setUnlockUntil: (unlockUntil) => set({ unlockUntil }),
      setOperationalMode: (operationalMode) => set({ operationalMode }),
      // a fresh login re-runs the whole handshake — trust is re-earned, not cached
      reBoot: () => set({ bootPhase: 'IDLE', bootReport: null, unlockUntil: null }),
    }),
    {
      name: 'kariega-console-prefs',
      partialize: (s) => ({
        role: s.role,
        visualMode: s.visualMode,
        motionOff: s.motionOff,
        liveFeedMuted: s.liveFeedMuted,
        operationalMode: s.operationalMode,
      }),
    },
  ),
)

// ── RBAC helpers (the Constitution's access matrix, one source of truth) ────

export const ROLE_VIEWS: Record<UserRole, CommandCenterView[]> = {
  FOUNDER_CLASS_A: ['command', 'onboarding', 'grid', 'integrations', 'ledger', 'presale', 'ratecard', 'ipstrategy', 'estate', 'pipeline', 'models', 'events', 'agents', 'hydro', 'outreach', 'twin', 'perry', 'vvu'],
  // Class B (Trust/ESD): financials + trust gates read-only; NO live security feeds (events hidden)
  TRUST_CLASS_B: ['command', 'onboarding', 'grid', 'integrations', 'ledger', 'presale', 'ratecard', 'estate', 'pipeline', 'models', 'agents', 'hydro', 'outreach', 'twin', 'perry', 'vvu'],
  // Operator (Security/MLOps): camera feeds + MLOps pipeline; financial + MOI data hidden from DOM
  OPERATOR: ['command', 'grid', 'ledger', 'presale', 'ratecard', 'estate', 'pipeline', 'models', 'events', 'agents', 'hydro', 'twin', 'perry', 'vvu'],
}

export function canAccessView(role: UserRole, view: CommandCenterView): boolean {
  return ROLE_VIEWS[role].includes(view)
}
