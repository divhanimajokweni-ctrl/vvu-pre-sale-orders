'use client'

// KARIEGA · Estate view — enterprise industry asset monitoring
// Fail-closed display rules (Skill 7):
//   LIVE → value + timestamp + green pulse
//   SENSOR_ABSENT → "SENSOR_ABSENT" (never the last good value) + last-good ts
//   FAIL_CLOSED → red overlay, grayscale, operator ack required (never automatic)
//   LEAK_ACTIVE / BREAKER_TRIPPED → red receipt banners on the asset

import { useMemo, useState } from 'react'
import { Activity, Droplets, Zap, RotateCcw, ShieldAlert, Gauge, Factory } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useKariega, estateCounts } from '@/store/kariega'
import { apiPost } from '@/lib/kariega/client'
import type { Asset, Site } from '@/lib/kariega/types'
import { MonoValue, SectionTitle, SimBadge, Sparkline, StateChip, Stat, fmtAgo, fmtTime } from './shared'
import { cn } from '@/lib/utils'

export function EstateView() {
  const sites = useKariega((s) => s.sites)
  const windows = useKariega((s) => s.windows)
  const counts = useMemo(() => estateCounts(sites), [sites])
  const { toast } = useToast()

  const [faultTarget, setFaultTarget] = useState('plc_tap_PRESS-L02_thermal')
  const [busy, setBusy] = useState<string | null>(null)

  const sensorOptions = useMemo(
    () => sites.flatMap((s) => s.assets.flatMap((a) => a.sensors.map((sn) => ({ id: sn.id, label: `${a.id} · ${sn.metric}` })))),
    [sites],
  )

  const act = async (key: string, fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) => {
    setBusy(key)
    try {
      const r = await fn()
      toast({ title: r.ok ? 'SIM estate control' : 'Control failed', description: r.message ?? r.error ?? '', variant: r.ok ? 'default' : 'destructive' })
    } catch (e) {
      toast({ title: 'Control failed', description: String(e), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  const estateTone = counts.failClosed > 0 ? 'bad' : counts.sensorAbsent + counts.leakActive + counts.breakerTripped > 0 ? 'warn' : 'good'

  return (
    <div className="space-y-4">
      {/* Estate summary strip */}
      <div className="k-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <Factory className="h-4 w-4 text-[var(--k-amber)]" aria-hidden />
            <span className="text-sm font-semibold">Estate · Industry Asset Monitoring</span>
            <SimBadge />
          </div>
          <div className="flex items-center gap-2">
            <StateChip state={counts.failClosed > 0 ? 'FAIL_CLOSED' : counts.sensorAbsent + counts.leakActive + counts.breakerTripped > 0 ? 'SENSOR_ABSENT' : 'LIVE'} size="md" />
            <span className="k-label">windows {windows.staleMs / 1000}s / {windows.failClosedMs / 1000}s</span>
          </div>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          <Stat label="Assets" value={counts.total} />
          <Stat label="LIVE" value={counts.live} tone="good" />
          <Stat label="SENSOR_ABSENT" value={counts.sensorAbsent} tone={counts.sensorAbsent ? 'warn' : 'default'} />
          <Stat label="FAIL_CLOSED" value={counts.failClosed} tone={counts.failClosed ? 'bad' : 'default'} />
          <Stat label="LEAK_ACTIVE" value={counts.leakActive} tone={counts.leakActive ? 'bad' : 'default'} />
          <Stat label="BREAKER_TRIPPED" value={counts.breakerTripped} tone={counts.breakerTripped ? 'bad' : 'default'} />
        </div>
      </div>

      {/* SIM estate controls (demo scenario injection — tagged, honest) */}
      <div className="k-panel p-4">
        <SectionTitle right={<SimBadge />}>SIM Estate Controls</SectionTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={faultTarget} onValueChange={setFaultTarget}>
            <SelectTrigger className="h-9 w-[240px] bg-[var(--k-panel-hi)] border-[var(--k-border-hi)] text-[11px] font-mono">
              <SelectValue placeholder="sensor target" />
            </SelectTrigger>
            <SelectContent className="bg-[var(--k-panel-hi)] border-[var(--k-border-hi)] max-h-72">
              {sensorOptions.map((o) => (
                <SelectItem key={o.id} value={o.id} className="text-[11px] font-mono">{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline" size="sm"
            disabled={busy !== null}
            onClick={() => act('fault', () => apiPost('/api/simulate', { action: 'fault', target: faultTarget }))}
            className="h-9 border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24] hover:bg-[#f59e0b]/25 hover:text-[#fbbf24] font-mono text-[10px] tracking-wide"
          >
            <ShieldAlert className="h-3.5 w-3.5 mr-1.5" aria-hidden /> INJECT FAULT
          </Button>
          <Button
            variant="outline" size="sm"
            disabled={busy !== null}
            onClick={() => act('restore', () => apiPost('/api/simulate', { action: 'restore', target: faultTarget }))}
            className="h-9 border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399] hover:bg-[#10b981]/25 hover:text-[#34d399] font-mono text-[10px] tracking-wide"
          >
            RESTORE SENSOR
          </Button>
          <div className="h-5 w-px bg-[var(--k-border)] mx-1 hidden sm:block" aria-hidden />
          <Button
            variant="outline" size="sm"
            disabled={busy !== null}
            onClick={() => act('leak', () => apiPost('/api/simulate', { action: 'leak-start' }))}
            className="h-9 border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171] hover:bg-[#ef4444]/25 hover:text-[#f87171] font-mono text-[10px] tracking-wide"
          >
            <Droplets className="h-3.5 w-3.5 mr-1.5" aria-hidden /> DMA LEAK
          </Button>
          <Button
            variant="outline" size="sm"
            disabled={busy !== null}
            onClick={() => act('leak-stop', () => apiPost('/api/simulate', { action: 'leak-stop' }))}
            className="h-9 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] font-mono text-[10px] tracking-wide"
          >
            STOP LEAK
          </Button>
          <Button
            variant="outline" size="sm"
            disabled={busy !== null}
            onClick={() => act('oc', () => apiPost('/api/simulate', { action: 'overcurrent-start' }))}
            className="h-9 border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171] hover:bg-[#ef4444]/25 hover:text-[#f87171] font-mono text-[10px] tracking-wide"
          >
            <Zap className="h-3.5 w-3.5 mr-1.5" aria-hidden /> OVERCURRENT
          </Button>
          <Button
            variant="outline" size="sm"
            disabled={busy !== null}
            onClick={() => act('drift', () => apiPost('/api/simulate', { action: 'drift-burst' }))}
            className="h-9 border-[#e77aa8]/40 bg-[var(--k-rose-t)] text-[#f9a8c9] hover:bg-[#e77aa8]/25 hover:text-[#f9a8c9] font-mono text-[10px] tracking-wide"
          >
            DRIFT BURST
          </Button>
        </div>
        <p className="k-label !normal-case !tracking-normal !text-[10px] mt-2.5 leading-relaxed text-[var(--k-faint)]">
          Demo estate controls — every injected value stays SIM-tagged in the ledger. Absence receipts are committed exactly as they would be for a real sensor failure.
        </p>
      </div>

      {/* Sites */}
      {sites.map((site) => (
        <SiteCard key={site.id} site={site} />
      ))}
      <div className="sr-only" aria-live="polite">{`Estate state: ${estateTone}`}</div>
    </div>
  )
}

function SiteCard({ site }: { site: Site }) {
  const kindIcon = site.kind === 'municipal' ? Droplets : Factory
  const Icon = kindIcon
  return (
    <section className="k-panel p-4" aria-label={site.name}>
      <div className="flex items-center gap-2.5 mb-3">
        <Icon className="h-4 w-4 text-[var(--k-cyan)]" aria-hidden />
        <span className="text-[13px] font-semibold truncate">{site.name}</span>
        <span className="k-value text-[10px] text-[var(--k-faint)] shrink-0">{site.code}</span>
        <div className="h-px flex-1 bg-[var(--k-border)]" aria-hidden />
        <span className={cn('k-label !text-[9px] shrink-0', site.kind === 'municipal' ? '!text-[#22d3ee]' : '!text-[var(--k-amber)]')}>
          {site.kind === 'municipal' ? 'MUNICIPAL WATER' : 'INDUSTRIAL'}
        </span>
      </div>
      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
        {site.assets.map((asset) => (
          <AssetCard key={asset.id} asset={asset} />
        ))}
      </div>
    </section>
  )
}

function AssetCard({ asset }: { asset: Asset }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)

  const bad = asset.state === 'FAIL_CLOSED'
  const leak = asset.state === 'LEAK_ACTIVE'
  const breaker = asset.state === 'BREAKER_TRIPPED'
  const absent = asset.state === 'SENSOR_ABSENT'

  const ack = async () => {
    setBusy(true)
    try {
      const r = await apiPost<{ ok: boolean; message?: string }>('/api/assets', { action: 'ack', assetId: asset.id })
      toast({ title: 'Recovery acknowledged', description: r.message ?? '' })
    } catch (e) {
      toast({ title: 'Ack failed', description: String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const resetBreaker = async () => {
    setBusy(true)
    try {
      const r = await apiPost<{ ok: boolean; message?: string }>('/api/assets', { action: 'reset-breaker', assetId: asset.id })
      toast({ title: 'Breaker reset', description: r.message ?? '' })
    } catch (e) {
      toast({ title: 'Reset failed', description: String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className={cn(
        'relative k-panel-hi overflow-hidden transition-shadow duration-300',
        bad && 'border-[#ef4444]/50 shadow-[0_0_24px_rgba(239,68,68,0.15)]',
        leak && 'border-[#ef4444]/40',
        breaker && 'border-[#ef4444]/40',
      )}
      role="article"
      aria-label={`Asset ${asset.id}, state ${asset.state}`}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-2">
        <span className="k-value text-[11px] font-bold text-[var(--k-cyan)] shrink-0">{asset.id}</span>
        <span className="text-[11px] text-[var(--k-muted)] truncate flex-1">{asset.name}</span>
        <StateChip state={asset.state} />
      </div>

      {/* Fault banners */}
      {(leak || breaker || absent) && (
        <div className={cn('mx-3 mb-2 rounded-md border px-2.5 py-1.5 flex items-center gap-2 text-[10px] font-mono',
          leak || breaker ? 'border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171]' : 'border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24]',
        )}>
          {leak ? <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden /> : breaker ? <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          <span className="truncate">{asset.faultReason ?? asset.state}</span>
        </div>
      )}

      {/* Sensor rows */}
      <div className="px-3 pb-3 space-y-1.5">
        {asset.sensors.map((sensor) => (
          <div key={sensor.id} className="flex items-center gap-2 min-w-0">
            <span className="k-label !text-[9px] w-[74px] shrink-0 truncate" title={sensor.id}>{sensor.metric.replaceAll('_', ' ')}</span>
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <MonoValue value={sensor.value} unit={sensor.unit} absent={sensor.value == null} />
              {sensor.value != null && <Sparkline data={sensor.history} absent={sensor.value == null} width={72} height={18} />}
            </div>
            <div className="flex flex-col items-end shrink-0">
              {sensor.value == null && sensor.lastGoodAt ? (
                <span className="k-value text-[8.5px] text-[var(--k-faint)]">last good {fmtAgo(sensor.lastGoodAt)}</span>
              ) : null}
              {sensor.value != null ? (
                <span className="k-value text-[8.5px] text-[var(--k-faint)]">{fmtTime(sensor.lastGoodAt)}</span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {/* FAIL_CLOSED operator action — recovery is never automatic */}
      {bad && (
        <div className="border-t border-[#ef4444]/30 bg-[var(--k-red-t)] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-mono font-bold text-[#f87171] tracking-widest flex items-center gap-1.5">
                <span className="k-dot k-dot-bad" aria-hidden /> FAIL-CLOSED · EVIDENCE LOST
              </div>
              <p className="text-[9px] text-[#fda4a4]/80 mt-0.5 leading-snug">Authorization revoked. Operator acknowledgement + chain reverification required.</p>
            </div>
            <Button
              size="sm" disabled={busy}
              onClick={ack}
              className="h-8 shrink-0 bg-[#ef4444] hover:bg-[#dc2626] text-white font-mono text-[9px] tracking-widest border-none"
            >
              <RotateCcw className="h-3 w-3 mr-1" aria-hidden /> ACK RECOVERY
            </Button>
          </div>
        </div>
      )}

      {/* Breaker reset action */}
      {breaker && (
        <div className="border-t border-[#ef4444]/30 bg-[var(--k-red-t)] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[9px] text-[#fda4a4]/80 leading-snug flex items-center gap-1.5">
              <Zap className="h-3 w-3 shrink-0" aria-hidden /> Breaker TRIPPED — physical reset by operator, receipt committed.
            </div>
            <Button
              size="sm" disabled={busy}
              onClick={resetBreaker}
              className="h-8 shrink-0 bg-[#ef4444] hover:bg-[#dc2626] text-white font-mono text-[9px] tracking-widest border-none"
            >
              <RotateCcw className="h-3 w-3 mr-1" aria-hidden /> RESET BREAKER
            </Button>
          </div>
        </div>
      )}

      {/* Leak banner footer */}
      {leak && (
        <div className="border-t border-[#ef4444]/30 bg-[var(--k-red-t)] px-3 py-2 flex items-center gap-1.5 text-[9px] text-[#fda4a4]/80">
          <Gauge className="h-3 w-3 shrink-0" aria-hidden /> flow_in − flow_out &gt; 5 L/s sustained 5s → LEAK_RECEIPT committed to the WORM chain.
        </div>
      )}
    </div>
  )
}
