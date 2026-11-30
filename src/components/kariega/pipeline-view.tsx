'use client'

// KARIEGA · Pipeline view — the six-phase YOLO Surveillance Pipeline
// phase_N.status markers: started / ok / degraded / failed. Artifact gates
// (best.pt on disk → best.onnx via live onnxruntime inference) and guarded
// DEPLOY_MODEL sends to the kilo edge mesh.

import { useEffect, useRef, useState } from 'react'
import { Play, Square, Package, ArrowRight, Terminal, Cpu, Crosshair } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useToast } from '@/hooks/use-toast'
import { useKariega } from '@/store/kariega'
import { apiPost } from '@/lib/kariega/client'
import { PIPELINE } from '@/lib/kariega/vocabulary'
import { PhaseChip, SectionTitle, SimBadge, Stat, fmtTime } from './shared'
import { cn } from '@/lib/utils'

export function PipelineView() {
  const pipeline = useKariega((s) => s.pipeline)
  const refresh = useKariega((s) => s.init)
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)

  // poll for log lines while running (log lines stream fast)
  useEffect(() => {
    if (!pipeline?.running) return
    const t = setInterval(() => void refresh(), 1500)
    return () => clearInterval(t)
  }, [pipeline?.running, refresh])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [pipeline?.log.length])

  const run = async () => {
    setBusy(true)
    try {
      const r = await apiPost<{ ok: boolean; runNumber: number }>('/api/pipeline/run', { trigger: 'operator' })
      toast({ title: `Run ${r.runNumber} started`, description: 'Six-phase YOLO pipeline · dev recovery → env isolation → training → ONNX export → kilo deploy → cleanup' })
      void refresh()
    } catch (e) {
      toast({ title: 'Run failed to start', description: String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const abort = async () => {
    setBusy(true)
    try {
      const r = await apiPost<{ ok: boolean; error?: string }>('/api/pipeline/abort')
      toast({ title: r.ok ? 'Abort requested' : 'Abort rejected', description: r.error ?? 'Staged TERM→KILL · partial-run artifacts labelled', variant: r.ok ? 'default' : 'destructive' })
    } catch (e) {
      toast({ title: 'Abort failed', description: String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const phases = pipeline?.phases ?? []
  const running = pipeline?.running ?? false
  const epochPct = pipeline ? Math.round((pipeline.epochs.current / pipeline.epochs.total) * 100) : 0

  return (
    <div className="space-y-4">
      {/* Run controls + params */}
      <div className="k-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-4 w-4 text-[var(--k-amber)]" aria-hidden />
            <span className="text-sm font-semibold">YOLO Surveillance Pipeline · MLOps v1.0</span>
            <SimBadge />
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm" disabled={busy || running}
              onClick={run}
              className="h-9 font-mono text-[10px] tracking-widest border-none"
              style={{ background: 'linear-gradient(135deg, #f59e0b, #b45309)', color: '#000', fontWeight: 700 }}
            >
              <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden /> RUN PIPELINE
            </Button>
            <Button
              size="sm" variant="outline" disabled={busy || !running}
              onClick={abort}
              className="h-9 border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171] hover:bg-[#ef4444]/25 hover:text-[#f87171] font-mono text-[10px] tracking-widest"
            >
              <Square className="h-3 w-3 mr-1.5" aria-hidden /> ABORT
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <Stat label="Run" value={pipeline?.runNumber ?? 0} tone="cyan" />
          <Stat label="Status" value={<span className="uppercase">{running ? 'RUNNING' : (pipeline?.lastStatus ?? 'idle')}</span>} tone={running ? 'warn' : pipeline?.lastStatus === 'degraded' ? 'warn' : pipeline?.lastStatus === 'failed' ? 'bad' : 'good'} />
          <Stat label="Dataset" value={PIPELINE.TRAINING.dataset} />
          <Stat label="Epochs" value={`${PIPELINE.TRAINING.epochs} @ ${PIPELINE.TRAINING.imgsz}px`} />
          <Stat label="Framework" value="ultralytics 8.3.77" />
          <Stat label="Conf. threshold" value={PIPELINE.CONFIDENCE_THRESHOLD} tone="warn" />
        </div>

        {running && (
          <div className="mt-3">
            <div className="flex items-center justify-between mb-1">
              <span className="k-label">phase_3 · YOLO training · epoch {pipeline?.epochs.current ?? 0}/{PIPELINE.TRAINING.epochs}</span>
              <span className="k-value text-[10px] text-[#fbbf24]">{epochPct}%</span>
            </div>
            <Progress value={epochPct} className="h-1.5 bg-[var(--k-panel-hi2)]" />
          </div>
        )}
      </div>

      {/* Phase flow */}
      <div className="k-panel p-4">
        <SectionTitle right={<span className="k-label">phases/phase_N.status</span>}>Six Phases</SectionTitle>
        <div className="grid gap-2 lg:grid-cols-3 xl:grid-cols-6">
          {PIPELINE.PHASES.map((def, i) => {
            const state = phases[i]
            const status = state?.status ?? 'idle'
            const active = status === 'started'
            return (
              <div
                key={def.key}
                className={cn(
                  'k-panel-hi p-3 relative overflow-hidden',
                  active && 'border-[#f59e0b]/50 shadow-[0_0_18px_rgba(245,158,11,0.15)]',
                  status === 'ok' && 'border-[#10b981]/30',
                  status === 'degraded' && 'border-[#f59e0b]/40',
                  status === 'failed' && 'border-[#ef4444]/50',
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="k-value text-[9px] text-[var(--k-faint)]">{def.key}</span>
                  <PhaseChip status={status} />
                </div>
                <div className="text-[11px] font-semibold leading-tight mb-1">{def.index}. {def.name}</div>
                <p className="text-[9px] text-[var(--k-faint)] leading-snug break-words hyphens-auto">{def.detail}</p>
                {state?.note && <p className="text-[9px] text-[var(--k-muted)] leading-snug mt-1.5 pt-1.5 border-t border-[var(--k-border)] break-words">{state.note}</p>}
                {state?.startedAt && (
                  <span className="k-value text-[8.5px] text-[var(--k-faint)] block mt-1.5">
                    {fmtTime(state.startedAt)}{state.endedAt ? ` → ${fmtTime(state.endedAt)}` : ''}
                  </span>
                )}
              </div>
            )
          })}
        </div>

        {/* Artifact chain */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="k-label flex items-center gap-1"><Package className="h-3 w-3" aria-hidden /> artifact chain</span>
          {(['runs/train/yolov8n-surveillance/weights/best.pt', 'runs/train/yolov8n-surveillance/weights/best.onnx'] as const).map((a, i) => (
            <span key={a} className="flex items-center gap-2">
              {i > 0 && <ArrowRight className="h-3 w-3 text-[var(--k-faint)]" aria-hidden />}
              <span className={cn(
                'k-value text-[9px] px-1.5 py-0.5 rounded border',
                (pipeline?.artifactChain?.length ?? 0) > i
                  ? 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]'
                  : 'border-[var(--k-border)] bg-[var(--k-panel-hi)] text-[var(--k-faint)]',
              )}>
                {a.split('/').pop()}
              </span>
            </span>
          ))}
          <ArrowRight className="h-3 w-3 text-[var(--k-faint)]" aria-hidden />
          <span className={cn(
            'k-value text-[9px] px-1.5 py-0.5 rounded border flex items-center gap-1',
            (pipeline?.deploymentsSent ?? 0) > 0
              ? 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]'
              : 'border-[var(--k-border)] bg-[var(--k-panel-hi)] text-[var(--k-faint)]',
          )}>
            <Crosshair className="h-2.5 w-2.5" aria-hidden /> {PIPELINE.EDGE_AGENTS.length} edge-trainer agents
          </span>
          {(pipeline?.deploymentsSent ?? 0) > 0 && (
            <span className="k-value text-[9px] text-[#34d399]">{pipeline?.deploymentsSent} deployed</span>
          )}
        </div>
      </div>

      {/* Live log terminal */}
      <div className="k-panel p-4">
        <SectionTitle right={<span className="k-label">{PIPELINE.DEPLOY_MESSAGE}</span>}>Run Log</SectionTitle>
        <div
          ref={logRef}
          className="max-h-72 overflow-y-auto rounded-md border border-[var(--k-border)] bg-[var(--k-bg-deep)] p-3 font-mono text-[10px] leading-relaxed"
          role="log"
          aria-label="pipeline run log"
        >
          {(pipeline?.log?.length ?? 0) === 0 ? (
            <div className="text-[var(--k-faint)] flex items-center gap-2">
              <Terminal className="h-3.5 w-3.5" aria-hidden />
              No run log yet — press RUN PIPELINE. Logs are archived per run (never deleted).
            </div>
          ) : (
            pipeline?.log.map((l, i) => (
              <div key={i} className="flex gap-2 whitespace-pre-wrap break-all">
                <span className="text-[var(--k-faint)] shrink-0">{fmtTime(l.ts)}</span>
                <span className={cn(
                  'shrink-0 w-[34px] font-bold',
                  l.level === 'OK' ? 'text-[#34d399]' : l.level === 'WARN' ? 'text-[#fbbf24]' : l.level === 'ERROR' ? 'text-[#f87171]' : 'text-[var(--k-cyan)]',
                )}>{l.level}</span>
                <span className="text-[var(--k-muted)] min-w-0">{l.text}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
