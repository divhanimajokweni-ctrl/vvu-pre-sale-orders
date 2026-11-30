'use client'

// KARIEGA · shared console components — chips, sparklines, panels, section titles

import { cn } from '@/lib/utils'
import type { AssetState, PhaseStatus, SensorState } from '@/lib/kariega/types'

// ── State chip (colored pill with dot) ─────────────────────────────────────

const SENSOR_STATE_STYLE: Record<string, string> = {
  LIVE: 'bg-[var(--k-green-t)] text-[#34d399] border-[#10b981]/40',
  SENSOR_ABSENT: 'bg-[var(--k-amber-t)] text-[#fbbf24] border-[#f59e0b]/40',
  FAIL_CLOSED: 'bg-[var(--k-red-t)] text-[#f87171] border-[#ef4444]/40',
  LEAK_ACTIVE: 'bg-[var(--k-red-t)] text-[#f87171] border-[#ef4444]/40',
  BREAKER_TRIPPED: 'bg-[var(--k-red-t)] text-[#f87171] border-[#ef4444]/40',
}

const SENSOR_STATE_DOT: Record<string, string> = {
  LIVE: 'k-dot-live',
  SENSOR_ABSENT: 'k-dot-warn',
  FAIL_CLOSED: 'k-dot-bad',
  LEAK_ACTIVE: 'k-dot-bad',
  BREAKER_TRIPPED: 'k-dot-bad',
}

export function StateChip({ state, size = 'sm', className }: { state: AssetState | SensorState | string; size?: 'sm' | 'md'; className?: string }) {
  const label = state.replaceAll('_', ' ')
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-mono font-semibold tracking-wide whitespace-nowrap',
        SENSOR_STATE_STYLE[state] ?? 'bg-[var(--k-panel-hi)] text-[var(--k-muted)] border-[var(--k-border-hi)]',
        size === 'sm' ? 'px-2 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[10px]',
        className,
      )}
      aria-label={`state: ${label}`}
    >
      <span className={cn('k-dot', SENSOR_STATE_DOT[state] ?? 'k-dot-idle')} aria-hidden />
      {label}
    </span>
  )
}

// ── Phase status chip ───────────────────────────────────────────────────────

const PHASE_STYLE: Record<PhaseStatus | 'idle', string> = {
  started: 'bg-[var(--k-amber-t)] text-[#fbbf24] border-[#f59e0b]/40',
  ok: 'bg-[var(--k-green-t)] text-[#34d399] border-[#10b981]/40',
  degraded: 'bg-[var(--k-amber-t)] text-[#fbbf24] border-[#f59e0b]/50',
  failed: 'bg-[var(--k-red-t)] text-[#f87171] border-[#ef4444]/40',
  idle: 'bg-[var(--k-panel-hi)] text-[var(--k-faint)] border-[var(--k-border)]',
}

export function PhaseChip({ status }: { status: PhaseStatus | 'idle' }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide uppercase', PHASE_STYLE[status])}>
      {(status === 'started') && <span className="k-dot k-dot-warn" aria-hidden />}
      {status === 'ok' && <span className="k-dot k-dot-live" aria-hidden />}
      {(status === 'degraded' || status === 'failed') && <span className="k-dot k-dot-bad" aria-hidden />}
      {status === 'idle' && <span className="k-dot k-dot-idle" aria-hidden />}
      {status}
    </span>
  )
}

// ── Receipt type chip (chain view) ─────────────────────────────────────────

const RECEIPT_COLORS: Record<string, string> = {
  TELEMETRY: '#22d3ee',
  ABSENCE_RECEIPT: '#f59e0b',
  HEARTBEAT: '#8b92a5',
  LEAK_RECEIPT: '#ef4444',
  BREAKER_RECEIPT: '#ef4444',
  EVENT_RECEIPT: '#a78bfa',
  PIPELINE_RECEIPT: '#10b981',
  DEPLOY_RECEIPT: '#10b981',
  MODEL_RECEIPT: '#34d399',
  DRIFT_RECEIPT: '#e77aa8',
  TSA_ANCHOR: '#94a3b8',
}

export function ReceiptChip({ type }: { type: string }) {
  const color = RECEIPT_COLORS[type] ?? '#8b92a5'
  return (
    <span
      className="inline-flex items-center rounded border px-1.5 py-px font-mono text-[9px] font-semibold tracking-wide whitespace-nowrap"
      style={{ color, borderColor: `${color}55`, background: `${color}14` }}
    >
      {type}
    </span>
  )
}

// ── Sparkline (inline SVG) ─────────────────────────────────────────────────

export function Sparkline({ data, width = 90, height = 22, color = 'var(--k-cyan)', absent = false }: { data: number[]; width?: number; height?: number; color?: string; absent?: boolean }) {
  if (absent || !data || data.length < 2) {
    return (
      <svg width={width} height={height} aria-hidden className="shrink-0">
        <line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="var(--k-faint)" strokeWidth={1} strokeDasharray="2,3" />
      </svg>
    )
  }
  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * (width - 2) + 1
    const y = height - 2 - ((v - min) / range) * (height - 4)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  return (
    <svg width={width} height={height} aria-hidden className="shrink-0 overflow-visible">
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
      <circle cx={pts[pts.length - 1].split(',')[0]} cy={pts[pts.length - 1].split(',')[1]} r={1.8} fill={color} />
    </svg>
  )
}

// ── Section title ───────────────────────────────────────────────────────────

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 mb-3">
      <h2 className="k-label !text-[11px] !tracking-[0.12em] whitespace-nowrap">{children}</h2>
      <div className="h-px flex-1 bg-[var(--k-border)]" aria-hidden />
      {right}
    </div>
  )
}

// ── Stat block ──────────────────────────────────────────────────────────────

export function Stat({ label, value, tone = 'default', mono = true }: { label: string; value: React.ReactNode; tone?: 'default' | 'good' | 'warn' | 'bad' | 'cyan'; mono?: boolean }) {
  const toneClass = tone === 'good' ? 'text-[#34d399]' : tone === 'warn' ? 'text-[#fbbf24]' : tone === 'bad' ? 'text-[#f87171]' : tone === 'cyan' ? 'text-[var(--k-cyan)]' : 'text-[var(--k-text)]'
  return (
    <div className="min-w-0">
      <div className="k-label truncate">{label}</div>
      <div className={cn('text-sm font-semibold mt-0.5 truncate', mono && 'k-value', toneClass)}>{value}</div>
    </div>
  )
}

// ── Sim badge (No-Primitives Law: three-layer tagging, UI layer) ───────────

export function SimBadge({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded border border-[#f59e0b]/50 bg-[var(--k-amber-t)] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-widest text-[#fbbf24]', className)} title="Simulated estate — every value tagged SIM in value, ledger, and UI (No-Primitives Law)">
      SIM
    </span>
  )
}

// ── Mono value with unit ───────────────────────────────────────────────────

export function MonoValue({ value, unit, absent }: { value: number | null; unit?: string; absent?: boolean }) {
  if (absent || value == null) {
    return <span className="k-value text-[#fbbf24] text-[11px] font-semibold tracking-wide">SENSOR_ABSENT</span>
  }
  return (
    <span className="k-value text-[13px] text-[var(--k-text)]">
      {value}
      {unit ? <span className="text-[var(--k-faint)] text-[10px] ml-1">{unit}</span> : null}
    </span>
  )
}

// ── Time formatting helpers ────────────────────────────────────────────────

export function fmtTime(ts: number | string | null | undefined): string {
  if (ts == null) return '—'
  const d = typeof ts === 'number' ? new Date(ts) : new Date(ts)
  return d.toLocaleTimeString('en-ZA', { hour12: false })
}

export function fmtAgo(ts: number | string | null | undefined, now = Date.now()): string {
  if (ts == null) return '—'
  const t = typeof ts === 'number' ? ts : new Date(ts).getTime()
  const s = Math.max(0, Math.floor((now - t) / 1000))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  return `${Math.floor(s / 3600)}h ago`
}

export function shortHash(h: string | undefined | null, n = 8): string {
  if (!h) return '—'
  return h.slice(0, n) + (h.length > n ? '…' : '')
}
