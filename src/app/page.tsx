'use client'

// ============================================================================
// KARIEGA · MLOps COMMAND & CONTROL — Enterprise Industry Asset Monitoring
// and Management. The single pane a plant manager, an ML engineer, and a
// compliance auditor all read from.
//
// The app is a state machine, not a page:
//   BOOTING → CONNECTING → SYNCING → READY (| DEGRADED)  — visible handshake
//   then the Console: the Constitution's shell (RBAC, Trust Gates, WORM
//   ticker, Operational Grid, Integration Hub, fail-closed lock).
// Estate is SIM-tagged (demo): every value carries SIM in the value, the
// ledger, and this UI (No-Primitives Law · three-layer tagging).
// ============================================================================

import { QueryProvider } from '@/components/query-provider'
import { BootTerminal } from '@/components/command-center/boot-terminal'
import { Console } from '@/components/command-center/console'
import { useCommandCenter } from '@/store/command-center'

function Shell() {
  const bootPhase = useCommandCenter((s) => s.bootPhase)
  // the boot handshake is a first-class UI state — never a blank flash
  if (bootPhase !== 'READY' && bootPhase !== 'DEGRADED') return <BootTerminal />
  return <Console />
}

export default function Home() {
  return (
    <QueryProvider>
      <Shell />
    </QueryProvider>
  )
}
