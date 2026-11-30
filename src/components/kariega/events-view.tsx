'use client'

// KARIEGA · Events view — the SENTINEL CV surveillance event stream
// The 35% confidence threshold is the calibration policy trading missed
// detections against alarm fatigue. Above → ALARM SENT (+ EVENT_RECEIPT on
// the WORM chain). Below → SNIPPED. Merkle roots make the stream verifiable.

import { useMemo, useState } from 'react'
import { Eye, Radio, GitBranch, Crosshair } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useKariega } from '@/store/kariega'
import { PIPELINE, WINDOWS } from '@/lib/kariega/vocabulary'
import { SectionTitle, SimBadge, Stat, fmtTime, shortHash } from './shared'
import { cn } from '@/lib/utils'

const CLASS_COLORS: Record<string, string> = {
  person: '#22d3ee',
  vehicle: '#f59e0b',
  forklift: '#a78bfa',
  intrusion: '#ef4444',
  defect: '#e77aa8',
}

export function EventsView() {
  const events = useKariega((s) => s.events)
  const [filter, setFilter] = useState<'all' | 'ALARM_SENT' | 'SNIPPED'>('all')

  const filtered = useMemo(() => (filter === 'all' ? events : events.filter((e) => e.outcome === filter)), [events, filter])
  const alarms = events.filter((e) => e.outcome === 'ALARM_SENT').length
  const snipped = events.filter((e) => e.outcome === 'SNIPPED').length
  const alarmRate = events.length ? Math.round((alarms / events.length) * 100) : 0
  const withMerkle = events.filter((e) => e.merkleRoot).slice(0, 1)

  return (
    <div className="space-y-4">
      {/* Stream stats */}
      <div className="k-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <Eye className="h-4 w-4 text-[var(--k-purple)]" aria-hidden />
            <span className="text-sm font-semibold">SENTINEL · CV Surveillance Stream</span>
            <SimBadge />
          </div>
          <div className="flex items-center gap-1.5">
            {(['all', 'ALARM_SENT', 'SNIPPED'] as const).map((f) => (
              <Button
                key={f} variant="outline" size="sm"
                onClick={() => setFilter(f)}
                className={cn(
                  'h-7 px-2.5 font-mono text-[9px] tracking-widest',
                  filter === f
                    ? f === 'ALARM_SENT'
                      ? 'border-[#f59e0b]/60 bg-[var(--k-amber-t)] text-[#fbbf24]'
                      : f === 'SNIPPED'
                        ? 'border-[var(--k-border-hi)] bg-[var(--k-panel-hi2)] text-[var(--k-muted)]'
                        : 'border-[var(--k-cyan)]/50 bg-[var(--k-cyan-t)] text-[var(--k-cyan)]'
                    : 'border-[var(--k-border)] bg-[var(--k-panel)] text-[var(--k-faint)] hover:bg-[var(--k-panel-hi)]',
                )}
              >
                {f === 'all' ? 'ALL' : f === 'ALARM_SENT' ? 'ALARM SENT' : 'SNIPPED'}
              </Button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Stat label="Events (buffer)" value={events.length} />
          <Stat label="ALARM SENT" value={alarms} tone="warn" />
          <Stat label="SNIPPED" value={snipped} />
          <Stat label="Alarm rate" value={`${alarmRate}%`} tone="warn" />
          <Stat label="Threshold" value={PIPELINE.CONFIDENCE_THRESHOLD} tone="warn" />
        </div>
        {withMerkle.length > 0 && withMerkle[0].merkleRoot && (
          <div className="mt-3 rounded-md border border-[#a78bfa]/30 bg-[var(--k-purple-t)] px-3 py-2 text-[10px] font-mono text-[#c4b5fd] flex flex-wrap items-center gap-2">
            <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="shrink-0">event-stream merkle root (batch {WINDOWS.EVENT_BATCH_SIZE}):</span>
            <span className="k-value truncate">{withMerkle[0].merkleRoot}</span>
            {withMerkle[0].receiptSeq != null && <span className="shrink-0 text-[var(--k-muted)]">· receipt seq {withMerkle[0].receiptSeq}</span>}
          </div>
        )}
      </div>

      {/* Event stream */}
      <div className="k-panel p-4">
        <SectionTitle right={<span className="k-label flex items-center gap-1"><Radio className="h-3 w-3" aria-hidden /> live</span>}>Event Stream</SectionTitle>
        <div className="max-h-[520px] overflow-y-auto space-y-1.5 pr-1" role="log" aria-label="CV surveillance events">
          {filtered.length === 0 ? (
            <p className="text-[11px] text-[var(--k-faint)]">No events yet — the SENTINEL stream is warming up.</p>
          ) : filtered.map((e) => {
            const isAlarm = e.outcome === 'ALARM_SENT'
            const pct = Math.min(100, Math.round(e.confidence * 100))
            const thresholdLeft = Math.round(PIPELINE.CONFIDENCE_THRESHOLD * 100)
            const color = CLASS_COLORS[e.className] ?? '#8b92a5'
            return (
              <div
                key={e.id}
                className={cn(
                  'k-slide-in flex items-center gap-2.5 rounded-md border px-2.5 py-1.5',
                  isAlarm ? 'border-[#f59e0b]/30 bg-[var(--k-amber-t)]/60' : 'border-[var(--k-border)] bg-[var(--k-panel-hi)]/60',
                )}
              >
                <span className="k-value text-[9px] text-[var(--k-faint)] shrink-0 w-[52px]">{fmtTime(e.ts)}</span>
                <span className="k-value text-[9px] text-[var(--k-muted)] shrink-0 w-[92px] truncate" title={e.cameraId}>{e.cameraId}</span>
                <span
                  className="k-value text-[9px] font-semibold px-1.5 py-px rounded border shrink-0"
                  style={{ color, borderColor: `${color}55`, background: `${color}14` }}
                >
                  {e.className}
                </span>
                {/* confidence bar with threshold marker */}
                <div className="flex-1 min-w-[80px] flex items-center gap-1.5">
                  <div className="relative h-1.5 flex-1 rounded-full bg-[var(--k-panel-hi2)] overflow-hidden">
                    <div className={cn('h-full rounded-full', isAlarm ? 'bg-[#f59e0b]' : 'bg-[var(--k-faint)]')} style={{ width: `${pct}%` }} />
                    <div className="absolute top-[-2px] bottom-[-2px] w-px bg-[#e2e8f0]/70" style={{ left: `${thresholdLeft}%` }} aria-hidden title="threshold 35%" />
                  </div>
                  <span className={cn('k-value text-[9px] shrink-0 w-[30px] text-right', isAlarm ? 'text-[#fbbf24]' : 'text-[var(--k-faint)]')}>{e.confidence.toFixed(2)}</span>
                </div>
                <span className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold tracking-wider shrink-0',
                  isAlarm ? 'border-[#f59e0b]/50 bg-[var(--k-amber-t)] text-[#fbbf24]' : 'border-[var(--k-border-hi)] bg-[var(--k-panel-hi2)] text-[var(--k-faint)]',
                )}>
                  <Crosshair className="h-2.5 w-2.5" aria-hidden />
                  {isAlarm ? 'ALARM SENT' : 'SNIPPED'}
                </span>
                {e.receiptSeq != null && (
                  <span className="k-value text-[8.5px] text-[#34d399] shrink-0 hidden sm:inline">seq {e.receiptSeq}</span>
                )}
                {e.merkleRoot && (
                  <span className="k-value text-[8.5px] text-[#a78bfa] shrink-0 hidden md:inline" title={e.merkleRoot}>merkle {shortHash(e.merkleRoot, 6)}</span>
                )}
              </div>
            )
          })}
        </div>
        <p className="k-label !normal-case !tracking-normal !text-[10px] mt-3 leading-relaxed text-[var(--k-faint)]">
          The 35% threshold trades missed detections against alarm fatigue. Only ALARM SENT events commit EVENT_RECEIPTs to the WORM chain — snipped events stay in the stream but are not evidence. Every {WINDOWS.EVENT_BATCH_SIZE} events a Merkle root is committed for end-to-end stream integrity.
        </p>
      </div>
    </div>
  )
}
