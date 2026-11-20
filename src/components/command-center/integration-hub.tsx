'use client'

// ============================================================================
// KARIEGA · Command Center — Integration Hub (Settings > Integrations)
//
// The wiring board for the business edge, grouped by rail:
//   PAYMENTS (Gate 3A / 3B)   — Paystack card rails, Stitch pay-by-bank
//   MESSAGING & ALERTS        — WhatsApp template messaging, Discord ops webhook
//   ACCOUNTING & IDENTITY    — Xero read-only ledger sync, Google OIDC
//
// Doctrine: every integration fires as a state transition — HMAC-verified
// inbound, WORM-receipted, idempotent. Simulated webhooks are honest SIM
// drills (No-Primitives Law); replays are suppressed on event_id so MRR
// never double-counts into Gate 3A / 3B.
//
// RBAC: FOUNDER_CLASS_A configures; TRUST_CLASS_B / OPERATOR get a read-only
// board — actions disabled with a "Class A required" tooltip, payment
// simulation drills hidden entirely.
// ============================================================================

import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlertTriangle,
  CreditCard,
  FileSpreadsheet,
  Hash,
  KeyRound,
  Landmark,
  Box,
  MessageSquare,
  RefreshCw,
  Send,
  Settings2,
  Zap,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useToast } from '@/hooks/use-toast'
import { SimBadge, fmtAgo, shortHash } from '@/components/kariega/shared'
import { ROLE_LABELS } from '@/lib/business/types'
import type {
  IntegrationInfo,
  IntegrationStatus,
  TrustGateId,
  TrustGateInfo,
  TrustGateState,
  UserRole,
} from '@/lib/business/types'
import { cn } from '@/lib/utils'

// ── Contract (the parent command center app imports exactly this) ──────────

export interface IntegrationHubProps {
  integrations: IntegrationInfo[]
  chainHead: string
  role: UserRole // FOUNDER_CLASS_A | TRUST_CLASS_B | OPERATOR
  mrrTotal: number
  gates: TrustGateInfo[]
  busyIds?: string[] // ids currently executing an action (parent renders loading state)
  onToggle: (id: string) => Promise<void> | void
  onSimulatePayment: (provider: 'PAYSTACK' | 'STITCH', amountZar: number) => Promise<{ ok?: boolean; duplicate?: boolean; error?: string } | void>
  onSaveDiscordUrl: (url: string) => Promise<void> | void
  onTestDiscord: () => Promise<{ ok?: boolean; error?: string } | void>
  onConfigureWhatsApp: (templateId: string) => Promise<void> | void
  onSync: (id: string) => Promise<void> | void
}

// ── House button kit (plain console buttons — page.tsx idiom) ────────────────

const KBTN_BASE =
  'inline-flex items-center justify-center gap-1.5 rounded border px-3 py-1.5 font-mono text-[10px] font-semibold tracking-widest uppercase whitespace-nowrap transition-colors'

const KBTN_SKIN: Record<'primary' | 'secondary' | 'destructive', { base: string; hover: string }> = {
  primary: {
    base: 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]',
    hover: 'hover:bg-[#10b981]/20',
  },
  secondary: {
    base: 'border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)]',
    hover: 'hover:bg-[var(--k-panel-hi2)] hover:text-[var(--k-text)]',
  },
  destructive: {
    base: 'border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171]',
    hover: 'hover:bg-[#ef4444]/20',
  },
}

// ── Integration status chip (colored pill with dot) ─────────────────────────

const STATUS_STYLE: Record<IntegrationStatus, string> = {
  CONNECTED: 'bg-[var(--k-green-t)] text-[#34d399] border-[#10b981]/40',
  ACTIVE: 'bg-[var(--k-green-t)] text-[#34d399] border-[#10b981]/40',
  PENDING_TEMPLATE_APPROVAL: 'bg-[var(--k-amber-t)] text-[#fbbf24] border-[#f59e0b]/40',
  DISCONNECTED: 'bg-[var(--k-panel-hi)] text-[var(--k-faint)] border-[var(--k-border-hi)]',
}

const STATUS_DOT: Record<IntegrationStatus, string> = {
  CONNECTED: 'k-dot-live',
  ACTIVE: 'k-dot-live',
  PENDING_TEMPLATE_APPROVAL: 'k-dot-warn',
  DISCONNECTED: 'k-dot-idle',
}

function IntegrationStatusChip({ status }: { status: IntegrationStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide whitespace-nowrap',
        STATUS_STYLE[status],
      )}
      aria-label={`integration status: ${status.replaceAll('_', ' ')}`}
    >
      <span className={cn('k-dot', STATUS_DOT[status])} aria-hidden />
      {status.replaceAll('_', ' ')}
    </span>
  )
}

// ── Trust gate chip (header context strip) ───────────────────────────────────

const GATE_TONE: Record<TrustGateState, string> = {
  CERTIFIED: 'bg-[var(--k-green-t)] text-[#34d399] border-[#10b981]/40',
  PENDING: 'bg-[var(--k-amber-t)] text-[#fbbf24] border-[#f59e0b]/40',
  LOCKED: 'bg-[var(--k-panel-hi)] text-[var(--k-faint)] border-[var(--k-border-hi)]',
}

const GATE_DOT: Record<TrustGateState, string> = {
  CERTIFIED: 'k-dot-live',
  PENDING: 'k-dot-warn',
  LOCKED: 'k-dot-idle',
}

const GATE_ORDER: TrustGateId[] = ['3A', '3B', '3C']

function GateChip({ gate, showProgress }: { gate: TrustGateInfo; showProgress?: boolean }) {
  return (
    <span
      title={`${gate.name} · ${gate.requirement}`}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold tracking-widest whitespace-nowrap',
        GATE_TONE[gate.state],
      )}
    >
      <span className={cn('k-dot', GATE_DOT[gate.state])} aria-hidden />
      {gate.id} {gate.state}
      {showProgress ? ` ${Math.round(gate.progress * 100)}%` : ''}
    </span>
  )
}

// ── Action button (busy spinner state + RBAC read-only guard tooltip) ──────

function ActionButton({ variant, busyState, readOnly, onClick, title, children, className }: {
  variant: keyof typeof KBTN_SKIN
  busyState?: boolean
  readOnly?: boolean
  onClick: () => void
  title?: string
  children: ReactNode
  className?: string
}) {
  const inert = busyState === true || readOnly === true
  const skin = KBTN_SKIN[variant]
  const button = (
    <button
      type="button"
      title={title}
      aria-disabled={inert || undefined}
      onClick={inert ? undefined : onClick}
      className={cn(KBTN_BASE, skin.base, !inert && skin.hover, inert && 'cursor-not-allowed opacity-50', className)}
    >
      {children}
    </button>
  )
  if (!readOnly) return button
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent sideOffset={6} className="border border-[var(--k-border-hi)] font-mono text-[9px] font-semibold tracking-widest uppercase">
        Class A required
      </TooltipContent>
    </Tooltip>
  )
}

function BusyIcon() {
  return <RefreshCw className="h-3 w-3 animate-spin" aria-hidden />
}

// ── Provider registry (icon tile + brand tone + category descriptor) ────────

interface ProviderConfig {
  icon: typeof CreditCard
  tile: string
  descriptor: string
}

const PROVIDER_CONFIG: Record<string, ProviderConfig> = {
  paystack: {
    icon: CreditCard,
    tile: 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]',
    descriptor: 'CARD / OZOW RAILS · GATE 3A',
  },
  stitch: {
    icon: Landmark,
    tile: 'border-[#22d3ee]/30 bg-[var(--k-cyan-t)] text-[var(--k-cyan)]',
    descriptor: 'PAY-BY-BANK · B2B RAILS · GATE 3A',
  },
  whatsapp: {
    icon: MessageSquare,
    tile: 'border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24]',
    descriptor: 'TEMPLATE MESSAGING · ALERTS',
  },
  discord: {
    icon: Hash,
    tile: 'border-[#a78bfa]/30 bg-[var(--k-purple-t)] text-[#a78bfa]',
    descriptor: 'OUTBOUND WEBHOOK · ALERTS',
  },
  xero: {
    icon: FileSpreadsheet,
    tile: 'border-[#94a3b8]/25 bg-[#94a3b8]/10 text-[var(--k-slate)]',
    descriptor: 'LEDGER READ · GATE 3B',
  },
  google: {
    icon: KeyRound,
    tile: 'border-[#f59e0b]/30 bg-[var(--k-amber-t)] text-[#fbbf24]',
    descriptor: 'IDENTITY · OPENID (OIDC)',
  },
}

const PROVIDER_ORDER = ['paystack', 'stitch', 'whatsapp', 'discord', 'xero', 'google']

const CATEGORY_SECTION: { key: IntegrationInfo['category']; title: string }[] = [
  { key: 'PAYMENTS', title: 'PAYMENTS · GATE 3A / 3B' },
  { key: 'MESSAGING_ALERTS', title: 'MESSAGING & ALERTS' },
  { key: 'ACCOUNTING_IDENTITY', title: 'ACCOUNTING & IDENTITY' },
]

// ── WhatsApp comms-bridge live state (probed server-side via the status route) ─

interface CommsBridgeInfo {
  online: boolean
  paired: boolean
  mode: string
  detail: string
  sentCount: number
  chainHead: string
}

function useCommsBridge() {
  const [bridge, setBridge] = useState<CommsBridgeInfo | null>(null)
  const refresh = async () => {
    try {
      const r = await fetch('/api/v1/business/integrations', { cache: 'no-store' })
      const body = (await r.json()) as { commsBridge?: CommsBridgeInfo }
      if (body.commsBridge) setBridge(body.commsBridge)
    } catch {
      setBridge({ online: false, paired: false, mode: 'OFFLINE', detail: 'comms-bridge unreachable on :3021', sentCount: 0, chainHead: '' })
    }
  }
  useEffect(() => {
    fetch('/api/v1/business/integrations', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ commsBridge?: CommsBridgeInfo }>)
      .then((body) => {
        if (body.commsBridge) setBridge(body.commsBridge)
      })
      .catch(() => {
        setBridge({ online: false, paired: false, mode: 'OFFLINE', detail: 'comms-bridge unreachable on :3021', sentCount: 0, chainHead: '' })
      })
  }, [])
  return { bridge, refresh }
}

function WhatsAppBridgeChip({ bridge }: { bridge: CommsBridgeInfo | null }) {
  if (!bridge) {
    return <span className="k-value text-[9px] text-[var(--k-faint)]">probing comms-bridge…</span>
  }
  const label = bridge.online ? (bridge.paired ? 'PAIRED' : 'SANDBOX · UNPAIRED') : 'OFFLINE'
  const tone = !bridge.online
    ? 'bg-[var(--k-red-t)] text-[#f87171] border-[#ef4444]/40'
    : bridge.paired
      ? 'bg-[var(--k-green-t)] text-[#34d399] border-[#10b981]/40'
      : 'bg-[var(--k-amber-t)] text-[#fbbf24] border-[#f59e0b]/40'
  const dot = !bridge.online ? 'k-dot-idle' : bridge.paired ? 'k-dot-live' : 'k-dot-warn'
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide whitespace-nowrap', tone)}
      aria-label={`WhatsApp bridge status: ${label}`}
      title={bridge.detail}
    >
      <span className={cn('k-dot', dot)} aria-hidden />
      {label}
    </span>
  )
}

// ── Handler context passed down to the provider action clusters ─────────────

interface HubCtx {
  readOnly: boolean
  busy: (id: string) => boolean
  commsBridge: CommsBridgeInfo | null
  refreshCommsBridge: () => Promise<void>
  simulate: (provider: 'PAYSTACK' | 'STITCH', amountZar: number) => void
  toggle: (id: string) => void
  sync: (id: string) => void
  onSaveDiscordUrl: (url: string) => Promise<void> | void
  onTestDiscord: () => Promise<{ ok?: boolean; error?: string } | void>
  onConfigureWhatsApp: (templateId: string) => Promise<void> | void
}

// ── Integration Hub ─────────────────────────────────────────────────────────

export function IntegrationHub(props: IntegrationHubProps) {
  const {
    integrations, chainHead, role, mrrTotal, gates, busyIds,
    onToggle, onSimulatePayment, onSaveDiscordUrl, onTestDiscord, onConfigureWhatsApp, onSync,
  } = props
  const { toast } = useToast()
  const { bridge: commsBridge, refresh: refreshCommsBridge } = useCommsBridge()

  const readOnly = role !== 'FOUNDER_CLASS_A'
  const busy = (id: string) => (busyIds ?? []).includes(id)

  // Payment drills (SIM webhooks) — toast the WORM outcome of the receipt.
  const runSimulate = async (provider: 'PAYSTACK' | 'STITCH', amountZar: number) => {
    try {
      const r = await onSimulatePayment(provider, amountZar)
      if (r && r.ok === false) {
        toast({
          title: 'Payment webhook rejected',
          description: r.error ?? 'HMAC verification failed — no WORM receipt appended.',
          variant: 'destructive',
        })
        return
      }
      if (r && r.duplicate) {
        toast({
          title: 'Idempotent replay suppressed — MRR unchanged',
          description: `${provider} event_id already committed · duplicate suppressed at the boundary, no receipt appended.`,
          variant: 'default',
        })
        return
      }
      toast({
        title: 'PAYMENT_SUCCESS receipt appended — Gate 3A progress updated',
        description: `${provider} charge R${amountZar.toLocaleString('en-ZA')} · HMAC-SHA512 verified inbound · WORM receipt committed to the chain.`,
        variant: 'default',
      })
    } catch (e) {
      toast({ title: 'Payment simulation failed', description: String(e), variant: 'destructive' })
    }
  }

  const runToggle = async (id: string) => {
    try {
      await onToggle(id)
    } catch (e) {
      toast({ title: 'Integration toggle failed', description: String(e), variant: 'destructive' })
    }
  }

  const runSync = async (id: string) => {
    try {
      await onSync(id)
    } catch (e) {
      toast({ title: 'Integration sync failed', description: String(e), variant: 'destructive' })
    }
  }

  const ctx: HubCtx = {
    readOnly,
    busy,
    commsBridge,
    refreshCommsBridge,
    simulate: (provider, amountZar) => {
      void runSimulate(provider, amountZar)
    },
    toggle: (id) => {
      void runToggle(id)
    },
    sync: (id) => {
      void runSync(id)
    },
    onSaveDiscordUrl,
    onTestDiscord,
    onConfigureWhatsApp,
  }

  const sections = useMemo(
    () =>
      CATEGORY_SECTION.map((section) => ({
        ...section,
        items: integrations
          .filter((i) => i.category === section.key)
          .sort((a, b) => providerRank(a.id) - providerRank(b.id)),
      })),
    [integrations],
  )

  return (
    <div className="space-y-4">
      {/* ── Page header + gate context strip ─────────────────────────────── */}
      <header className="k-panel overflow-hidden">
        <div className="p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#f59e0b]/40 bg-[var(--k-amber-t)]" aria-hidden>
              <Settings2 className="h-4 w-4 text-[#fbbf24]" />
            </div>
            <h1 className="k-label !text-[13px] !font-bold !tracking-[0.22em] !text-[var(--k-text)]">INTEGRATION HUB</h1>
            <SimBadge />
            {readOnly && (
              <span
                title="RBAC — configuration restricted to founder Class A"
                className="inline-flex items-center rounded-full border border-[#f59e0b]/40 bg-[var(--k-amber-t)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-widest text-[#fbbf24] whitespace-nowrap"
              >
                READ-ONLY · {ROLE_LABELS[role]}
              </span>
            )}
            <div className="flex-1" />
            <span className="k-value text-[9px] text-[var(--k-faint)] whitespace-nowrap" title={chainHead}>
              WORM HEAD <span className="text-[var(--k-cyan)]">{shortHash(chainHead, 10)}</span>
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--k-muted)]">
            Every integration fires as a state transition — HMAC-verified inbound, WORM-receipted, idempotent.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--k-border)] bg-[var(--k-panel-hi)]/50 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {GATE_ORDER.map((gid) => {
              const g = gates.find((x) => x.id === gid)
              if (!g) return null
              return <GateChip key={g.id} gate={g} showProgress={g.id === '3B'} />
            })}
          </div>
          <span className="k-value text-[9.5px] text-[var(--k-muted)] whitespace-nowrap">
            MRR <span className={mrrTotal >= 50000 ? 'text-[#34d399]' : 'text-[var(--k-text)]'}>R{mrrTotal.toLocaleString('en-ZA')}</span> / R50,000
          </span>
        </div>
      </header>

      {/* ── Sections (payments · messaging · accounting & identity) ──────── */}
      {sections.map((section) => (
        <section key={section.key} aria-label={section.title}>
          <div className="mb-3 flex items-center gap-3">
            <h2 className="k-label !text-[11px] !tracking-[0.12em] whitespace-nowrap">{section.title}</h2>
            <div className="h-px flex-1 bg-[var(--k-border)]" aria-hidden />
          </div>
          {section.items.length === 0 ? (
            <div className="k-panel p-4">
              <span className="k-label !text-[9px] !text-[var(--k-faint)]">NO INTEGRATIONS CONFIGURED</span>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {section.items.map((integration) => (
                <IntegrationCard key={integration.id} integration={integration} ctx={ctx} />
              ))}
              {section.key === 'MESSAGING_ALERTS' && (
                <article className="k-panel p-4 transition-colors hover:border-[var(--k-border-hi)]">
                  <div className="flex items-start gap-3">
                    <div
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#22d3ee]/30 bg-[var(--k-cyan-t)] text-[var(--k-cyan)]"
                      aria-hidden
                    >
                      <Box className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[13px] font-semibold leading-tight text-[var(--k-text)]">Perimeter Twin</span>
                        <span className="k-label !text-[8px] !tracking-[0.1em]">SITE VISUAL TWIN · 3D</span>
                      </div>
                      <p className="k-value mt-1.5 text-[9px] leading-relaxed text-[var(--k-faint)]">
                        3D perimeter artifact · PTZ cameras · local ledger (self-contained)
                      </p>
                      <a
                        href="/perimeter-artifact.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        title="3D perimeter artifact · PTZ cameras · local ledger (self-contained)"
                        className={cn(KBTN_BASE, KBTN_SKIN.secondary.base, KBTN_SKIN.secondary.hover, 'mt-3')}
                      >
                        OPEN PERIMETER TWIN
                      </a>
                      <a
                        href="/surface-twin.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Kariega Mk-III Surface Intelligence Twin — parametric DTM · perception-layer attestation · N_ind participation ratio"
                        className={cn(KBTN_BASE, KBTN_SKIN.secondary.base, KBTN_SKIN.secondary.hover, 'mt-2')}
                      >
                        OPEN SURFACE TWIN (MK-III)
                      </a>
                    </div>
                  </div>
                </article>
              )}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

function providerRank(id: string): number {
  const i = PROVIDER_ORDER.indexOf(id)
  return i === -1 ? PROVIDER_ORDER.length : i
}

// ── Integration card (identity block + provider action cluster) ─────────────

function IntegrationCard({ integration, ctx }: { integration: IntegrationInfo; ctx: HubCtx }) {
  const config = PROVIDER_CONFIG[integration.id]
  const Icon = config?.icon ?? Settings2
  return (
    <article className="k-panel p-4 transition-colors hover:border-[var(--k-border-hi)]">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-4">
        <div className="flex min-w-0 items-start gap-3 lg:w-[46%] lg:shrink-0">
          <div
            className={cn(
              'grid h-9 w-9 shrink-0 place-items-center rounded-lg border',
              config?.tile ?? 'border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)]',
            )}
            aria-hidden
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[13px] font-semibold leading-tight text-[var(--k-text)]">{integration.provider}</span>
              <span className="k-label !text-[8px] !tracking-[0.1em]">{config?.descriptor ?? integration.category.replaceAll('_', ' ')}</span>
            </div>
            <div className="mt-1.5">
              {integration.id === 'whatsapp' ? <WhatsAppBridgeChip bridge={ctx.commsBridge} /> : <IntegrationStatusChip status={integration.status} />}
            </div>
            <div className="k-value mt-1.5 truncate text-[9px] text-[var(--k-faint)]" title={integration.lastResult}>
              {integration.lastResult || 'no receipts yet'}
            </div>
            <div className="k-value mt-1 text-[9px] text-[var(--k-faint)]">last sync · {fmtAgo(integration.lastSyncAt)}</div>
          </div>
        </div>
        <div className="min-w-0 flex-1 lg:border-l lg:border-[var(--k-border)] lg:pl-4">
          <ProviderActions integration={integration} ctx={ctx} />
        </div>
      </div>
    </article>
  )
}

function ProviderActions({ integration, ctx }: { integration: IntegrationInfo; ctx: HubCtx }) {
  switch (integration.id) {
    case 'paystack':
      return <PaystackActions integration={integration} ctx={ctx} />
    case 'stitch':
      return <StitchActions integration={integration} ctx={ctx} />
    case 'whatsapp':
      return <WhatsAppActions integration={integration} ctx={ctx} />
    case 'discord':
      return <DiscordActions ctx={ctx} />
    case 'xero':
      return <XeroActions integration={integration} ctx={ctx} />
    case 'google':
      return <GoogleActions />
    default:
      return <p className="k-value text-[9px] leading-relaxed text-[var(--k-faint)]">read-only feed · no local actions</p>
  }
}

// ── PAYSTACK — card rails, HMAC-signed charge.success drills (SIM) ──────────

function PaystackActions({ integration, ctx }: { integration: IntegrationInfo; ctx: HubCtx }) {
  const { readOnly, busy, simulate, toggle } = ctx
  const b = busy('paystack')
  const connected = integration.status === 'CONNECTED' || integration.status === 'ACTIVE'
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!readOnly && (
          <>
            <ActionButton
              variant="primary"
              busyState={b}
              onClick={() => simulate('PAYSTACK', 5000)}
              title="Fire an HMAC-signed charge.success webhook (SIM drill)"
            >
              {b ? <BusyIcon /> : <Zap className="h-3 w-3" aria-hidden />}
              SIMULATE CHARGE.SUCCESS
            </ActionButton>
            <ActionButton
              variant="secondary"
              busyState={b}
              onClick={() => simulate('PAYSTACK', 12500)}
              title="Fire a R12,500 charge.success (SIM drill)"
            >
              SIMULATE R12,500
            </ActionButton>
          </>
        )}
        <ActionButton variant={connected ? 'destructive' : 'primary'} busyState={b} readOnly={readOnly} onClick={() => toggle('paystack')}>
          {b ? <BusyIcon /> : null}
          {connected ? 'DISCONNECT' : 'CONNECT'}
        </ActionButton>
      </div>
      <p className="k-value text-[9px] leading-relaxed text-[var(--k-faint)]">signed with PAYSTACK_SECRET · HMAC-SHA512 · idempotent on event_id</p>
    </div>
  )
}

// ── STITCH — direct bank-to-bank settlement rails (SIM) ─────────────────────

function StitchActions({ integration, ctx }: { integration: IntegrationInfo; ctx: HubCtx }) {
  const { readOnly, busy, simulate, toggle } = ctx
  const b = busy('stitch')
  const connected = integration.status === 'CONNECTED' || integration.status === 'ACTIVE'
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!readOnly && (
          <ActionButton
            variant="primary"
            busyState={b}
            onClick={() => simulate('STITCH', 12500)}
            title="Fire an HMAC-signed pay-by-bank settlement webhook (SIM drill)"
          >
            {b ? <BusyIcon /> : <Landmark className="h-3 w-3" aria-hidden />}
            SIMULATE PAY-BY-BANK R12,500
          </ActionButton>
        )}
        <ActionButton variant={connected ? 'destructive' : 'primary'} busyState={b} readOnly={readOnly} onClick={() => toggle('stitch')}>
          {b ? <BusyIcon /> : null}
          {connected ? 'DISCONNECT' : 'CONNECT'}
        </ActionButton>
      </div>
      <p className="k-value text-[9px] leading-relaxed text-[var(--k-faint)]">direct bank-to-bank (B2B rails) · HMAC verified</p>
    </div>
  )
}

// ── WHATSAPP — template-gated messaging (configure + submit for approval) ───

const WA_TEMPLATES = [
  { id: 'alert_critical_security', hint: 'FAIL_CLOSED / LEAK / BREAKER / SECURITY verdicts' },
  { id: 'cipc_verification_result', hint: 'CIPC registry verification outcome' },
  { id: 'pilot_invoice_reminder', hint: 'pilot-site invoice reminders (Gate 3B)' },
]

function WhatsAppActions({ integration, ctx }: { integration: IntegrationInfo; ctx: HubCtx }) {
  const { readOnly, busy, onConfigureWhatsApp, commsBridge, refreshCommsBridge } = ctx
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [template, setTemplate] = useState(WA_TEMPLATES[0].id)
  const b = busy('whatsapp')
  const pending = integration.status === 'PENDING_TEMPLATE_APPROVAL'

  const [testing, setTesting] = useState(false)

  const testBridgeSend = async () => {
    setTesting(true)
    try {
      const r = await fetch('/api/v1/business/integrations', { method: 'POST' })
      const body = (await r.json()) as {
        ok?: boolean
        accepted?: boolean
        delivered?: boolean
        reason?: string
        receiptSeq?: number | null
        error?: string
      }
      if (!r.ok || body.ok === false) {
        toast({
          title: 'Bridge test failed',
          description: body.error ?? 'comms-bridge unreachable',
          variant: 'destructive',
        })
      } else {
        toast({
          title: `Bridge send accepted${body.delivered ? ' · delivered' : ' · NOT delivered'}`,
          description: `${body.reason ?? 'UNKNOWN'}${body.receiptSeq != null ? ` · receipt seq #${body.receiptSeq} appended to the chain` : ''} — honest fail-closed posture, no message transmitted until the transport is paired.`,
          variant: 'default',
        })
      }
      await refreshCommsBridge()
    } catch (e) {
      toast({ title: 'Bridge test failed', description: String(e), variant: 'destructive' })
    } finally {
      setTesting(false)
    }
  }

  const submit = async () => {
    try {
      await onConfigureWhatsApp(template)
      setOpen(false)
    } catch (e) {
      toast({ title: 'Template submission failed', description: String(e), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton variant="secondary" busyState={b} readOnly={readOnly} onClick={() => setOpen(true)} title="Select the pre-approved business template">
          <Settings2 className="h-3 w-3" aria-hidden />
          CONFIGURE
        </ActionButton>
        <ActionButton
          variant="primary"
          busyState={testing}
          readOnly={readOnly}
          onClick={() => void testBridgeSend()}
          title="Send a test message through the comms-bridge (receipt-chained, honestly reported)"
        >
          {testing ? <BusyIcon /> : <Send className="h-3 w-3" aria-hidden />}
          BRIDGE TEST SEND
        </ActionButton>
      </div>
      {commsBridge && (
        <p className="k-value text-[9px] leading-relaxed text-[var(--k-muted)]" title={commsBridge.detail}>
          comms-bridge {commsBridge.online ? `online · ${commsBridge.mode}` : 'OFFLINE'} · sends {commsBridge.sentCount} · chain head{' '}
          <span className="text-[var(--k-cyan)]">{commsBridge.chainHead ? shortHash(commsBridge.chainHead, 10) : '—'}</span>
        </p>
      )}
      {commsBridge && <p className="k-value text-[9px] leading-relaxed text-[var(--k-faint)]">{commsBridge.detail}</p>}
      {pending && <p className="k-value text-[9px] leading-relaxed text-[#fbbf24]">Pre-approved template required (alert_critical_security)</p>}
      <p className="k-value text-[9px] leading-relaxed text-[var(--k-faint)]">template-gated sends · consent basis OPT_IN · no free-form messages</p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] gap-3 rounded-[10px] border-[var(--k-border-hi)] bg-[var(--k-panel)] p-5 text-[var(--k-text)] sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="k-label !text-[11px] !font-bold !tracking-[0.12em] !text-[var(--k-text)]">WHATSAPP · TEMPLATE CONFIG</DialogTitle>
            <DialogDescription className="font-mono text-[10px] leading-relaxed text-[var(--k-muted)]">
              Pre-approved business templates only — free-form sends are rejected at the boundary.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="wa-template" className="k-label !text-[9px]">TEMPLATE ID</Label>
            <Select value={template} onValueChange={setTemplate}>
              <SelectTrigger
                id="wa-template"
                className="h-8 w-full border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] font-mono text-[10px] text-[var(--k-text)] focus-visible:ring-1 focus-visible:ring-[#f59e0b]/25"
              >
                <SelectValue placeholder="select template" />
              </SelectTrigger>
              <SelectContent className="border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-text)]">
                {WA_TEMPLATES.map((t) => (
                  <SelectItem key={t.id} value={t.id} className="font-mono text-[10px] text-[var(--k-muted)] focus:bg-[var(--k-panel-hi2)] focus:text-[var(--k-text)]">
                    {t.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="k-value text-[8.5px] leading-relaxed text-[var(--k-faint)]">
              submission appends a WORM receipt · approval is WhatsApp-side (typically within 48h)
            </p>
          </div>
          <DialogFooter className="gap-2">
            <ActionButton variant="secondary" onClick={() => setOpen(false)}>
              CANCEL
            </ActionButton>
            <ActionButton variant="primary" busyState={b} onClick={() => void submit()}>
              {b ? <BusyIcon /> : <Send className="h-3 w-3" aria-hidden />}
              SUBMIT FOR APPROVAL
            </ActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ── DISCORD — ops webhook (save URL + test message, inline verdict) ──────────

function DiscordActions({ ctx }: { ctx: HubCtx }) {
  const { readOnly, busy, onSaveDiscordUrl, onTestDiscord } = ctx
  const [url, setUrl] = useState('')
  const [save, setSave] = useState<{ ok: boolean; error?: string } | null>(null)
  const [test, setTest] = useState<{ ok: boolean; error?: string } | null>(null)
  const b = busy('discord')

  const saveUrl = async () => {
    const trimmed = url.trim()
    if (!trimmed) return
    try {
      await onSaveDiscordUrl(trimmed)
      setSave({ ok: true })
      setTest(null)
    } catch (e) {
      setSave({ ok: false, error: String(e) })
    }
  }

  const testWebhook = async () => {
    let ok = true
    let error: string | undefined
    try {
      const r = await onTestDiscord()
      if (r) {
        ok = r.ok !== false
        error = r.error
      }
    } catch (e) {
      ok = false
      error = String(e)
    }
    setSave(null)
    setTest({ ok, error })
  }

  return (
    <div className="space-y-2">
      <Input
        value={url}
        onChange={(e) => {
          setUrl(e.target.value)
          setSave(null)
          setTest(null)
        }}
        placeholder="https://discord.com/api/webhooks/…"
        disabled={readOnly || b}
        spellCheck={false}
        autoComplete="off"
        aria-label="Discord webhook URL"
        className="h-8 rounded border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] font-mono text-[10px] text-[var(--k-text)] placeholder:text-[var(--k-faint)] focus-visible:border-[#f59e0b]/50 focus-visible:ring-1 focus-visible:ring-[#f59e0b]/25 md:text-[10px]"
      />
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton variant="secondary" busyState={b} readOnly={readOnly} onClick={() => void saveUrl()} title="Persist the webhook URL (encrypted at rest)">
          {b ? <BusyIcon /> : null}
          SAVE URL
        </ActionButton>
        <ActionButton variant="primary" busyState={b} readOnly={readOnly} onClick={() => void testWebhook()} title="POST a test verdict to the ops channel">
          {b ? <BusyIcon /> : <Send className="h-3 w-3" aria-hidden />}
          TEST MESSAGE
        </ActionButton>
      </div>
      {save && !save.ok && (
        <p className="k-value text-[9px] leading-relaxed text-[#f87171]">Save failed — update the URL{save.error ? ` · ${save.error}` : ''}</p>
      )}
      {save?.ok && <p className="k-value text-[9px] leading-relaxed text-[#34d399]">URL saved — webhook armed</p>}
      {test?.ok === true && <p className="k-value text-[9px] leading-relaxed text-[#34d399]">Test dispatched — WORM receipt appended</p>}
      {test?.ok === false && (
        <p className="flex items-center gap-1.5 k-value text-[9px] leading-relaxed text-[#f87171]">
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
          <span className="truncate">Discord webhook failed — update the URL{test.error ? ` · ${test.error}` : ''}</span>
        </p>
      )}
      <p className="k-value text-[9px] leading-relaxed text-[var(--k-faint)]">outbound only · posts alert verdicts with WORM seq to #kariega-ops</p>
    </div>
  )
}

// ── XERO — read-only ledger sync (auto-reconciles Gate 3B MRR) ──────────────

function XeroActions({ integration, ctx }: { integration: IntegrationInfo; ctx: HubCtx }) {
  const { readOnly, busy, sync } = ctx
  const b = busy('xero')
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton variant="primary" busyState={b} readOnly={readOnly} onClick={() => sync('xero')} title="Pull invoices and reconcile Gate 3B MRR">
          <RefreshCw className={cn('h-3 w-3', b && 'animate-spin')} aria-hidden />
          SYNC NOW
        </ActionButton>
      </div>
      <p className="k-value text-[9px] text-[var(--k-muted)]">Last sync: {fmtAgo(integration.lastSyncAt)}</p>
      <p className="k-value text-[9px] leading-relaxed text-[var(--k-faint)]">xero.read invoices · auto-reconciles Gate 3B MRR</p>
    </div>
  )
}

// ── GOOGLE — OIDC identity, enforced for all Class A users (no actions) ─────

function GoogleActions() {
  return (
    <div className="space-y-2">
      <p className="k-value text-[9px] leading-relaxed text-[var(--k-muted)]">Enforced for all Class A users (openid profile email)</p>
      <p className="k-value text-[9px] leading-relaxed text-[var(--k-faint)]">no local configuration · OIDC tokens verified server-side</p>
    </div>
  )
}
