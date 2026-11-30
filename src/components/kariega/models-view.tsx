'use client'

// KARIEGA · Models view — multi-tenant model registry + drift monitoring
// (drift detection without cloud backhaul; retrain resets the baseline)

import { useCallback, useEffect, useState } from 'react'
import { Boxes, TrendingDown, RefreshCw, Layers, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { useKariega } from '@/store/kariega'
import { apiGet, apiPost } from '@/lib/kariega/client'
import { PIPELINE } from '@/lib/kariega/vocabulary'
import { SectionTitle, SimBadge, Sparkline, Stat } from './shared'
import { cn } from '@/lib/utils'

interface ModelRow {
  id: string
  modelId: string
  name: string
  version: number
  taskType: string
  framework: string
  params: string
  artifact: string
  metrics: string
  baseline: string
  driftScore: number
  status: string
  sites: string
  chainSeq: number | null
  deployments: { id: string; edgeAgent: string; deployedAt: string; status: string }[]
}

export function ModelsView() {
  const drift = useKariega((s) => s.drift[0])
  const refresh = useKariega((s) => s.init)
  const { toast } = useToast()
  const [models, setModels] = useState<ModelRow[]>([])
  const [loading, setLoading] = useState(true)
  const [retraining, setRetraining] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await apiGet<{ models: ModelRow[] }>('/api/models')
      setModels(r.models)
    } catch (e) {
      toast({ title: 'Registry load failed', description: String(e), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { void load() }, [load])

  const retrain = async () => {
    setRetraining(true)
    try {
      const r = await apiPost<{ ok: boolean; runNumber: number }>('/api/pipeline/run', { trigger: 'drift-retrain' })
      toast({ title: `Run ${r.runNumber} started`, description: 'Retraining from drift alert — new version, baseline reset on completion.' })
      void refresh()
    } catch (e) {
      toast({ title: 'Retrain failed to start', description: String(e), variant: 'destructive' })
    } finally {
      setRetraining(false)
    }
  }

  const driftPct = drift ? Math.min(100, Math.round((drift.driftScore / drift.threshold) * 100)) : 0

  return (
    <div className="space-y-4">
      {/* Drift monitor (live from engine) */}
      <div className={cn(
        'k-panel p-4',
        drift?.alert && 'border-[#e77aa8]/50 shadow-[0_0_24px_rgba(231,122,168,0.12)]',
      )}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <TrendingDown className="h-4 w-4 text-[#e77aa8]" aria-hidden />
            <span className="text-sm font-semibold">Drift Monitor · no cloud backhaul</span>
            <SimBadge />
          </div>
          <Button
            size="sm" disabled={retraining}
            onClick={retrain}
            className="h-8 border-none font-mono text-[9px] tracking-widest"
            style={{ background: 'linear-gradient(135deg, #f59e0b, #b45309)', color: '#000', fontWeight: 700 }}
          >
            <Play className="h-3 w-3 mr-1.5" aria-hidden /> RETRAIN (RUN PIPELINE)
          </Button>
        </div>

        {drift ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-3">
              <Stat label="Model" value={drift.modelId} tone="cyan" />
              <Stat label="Baseline mAP50" value={drift.baselineMap.toFixed(3)} />
              <Stat label="Current mAP50" value={drift.currentMap.toFixed(3)} tone={drift.alert ? 'bad' : 'default'} />
              <Stat label="Drift score" value={drift.driftScore.toFixed(3)} tone={drift.alert ? 'bad' : drift.driftScore > drift.threshold * 0.7 ? 'warn' : 'good'} />
              <Stat label="Threshold" value={drift.threshold.toFixed(2)} />
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1 h-2 rounded-full bg-[var(--k-panel-hi2)] overflow-hidden relative">
                <div
                  className={cn('h-full rounded-full transition-all duration-500', drift.alert ? 'bg-[#ef4444]' : 'bg-[#e77aa8]')}
                  style={{ width: `${Math.max(3, driftPct)}%` }}
                />
                <div className="absolute top-0 bottom-0 w-px bg-[#f59e0b]" style={{ left: '100%' }} aria-hidden />
              </div>
              <Sparkline data={drift.history} width={140} height={26} color="#e77aa8" />
            </div>
            {drift.alert && (
              <div className="mt-3 rounded-md border border-[#e77aa8]/40 bg-[var(--k-rose-t)] px-3 py-2 text-[10px] font-mono text-[#f9a8c9] flex items-center gap-2">
                <span className="k-dot k-dot-bad" aria-hidden /> DRIFT_DETECTED · drift_score {drift.driftScore.toFixed(3)} &gt; threshold {drift.threshold} — DRIFT_RECEIPT committed to the WORM chain · retrain recommended
              </div>
            )}
          </>
        ) : (
          <p className="text-[11px] text-[var(--k-faint)]">Drift telemetry unavailable — engine stream not connected.</p>
        )}
      </div>

      {/* Registry */}
      <div className="k-panel p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <Boxes className="h-4 w-4 text-[var(--k-amber)]" aria-hidden />
            <span className="text-sm font-semibold">Model Registry · multi-tenant</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} className="h-8 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] font-mono text-[9px] tracking-widest">
            <RefreshCw className={cn('h-3 w-3 mr-1.5', loading && 'animate-spin')} aria-hidden /> RELOAD
          </Button>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {loading && models.length === 0 ? (
            <p className="text-[11px] text-[var(--k-faint)]">Loading registry…</p>
          ) : models.map((m) => {
            const metrics = safeParse(m.metrics)
            const statusTone = m.status === 'deployed' ? 'text-[#34d399]' : m.status === 'registered' ? 'text-[#fbbf24]' : 'text-[var(--k-muted)]'
            return (
              <div key={m.id} className="k-panel-hi p-3">
                <div className="flex items-center gap-2 mb-2">
                  <Layers className="h-3.5 w-3.5 text-[var(--k-cyan)] shrink-0" aria-hidden />
                  <span className="text-[12px] font-semibold truncate flex-1">{m.name}</span>
                  <span className="k-value text-[9px] text-[var(--k-faint)] shrink-0">v{m.version}</span>
                  <span className={cn('k-value text-[9px] font-bold uppercase tracking-wider shrink-0', statusTone)}>{m.status}</span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
                  <Row k="model id" v={m.modelId} mono />
                  <Row k="task" v={m.taskType} mono />
                  <Row k="params" v={m.params} mono />
                  <Row k="artifact" v={m.artifact} mono />
                  {Object.entries(metrics).slice(0, 4).map(([k, v]) => (
                    <Row key={k} k={k} v={typeof v === 'number' ? v.toFixed(3).replace(/\.?0+$/, '') : String(v)} mono />
                  ))}
                </div>
                <div className="mt-2 pt-2 border-t border-[var(--k-border)] flex items-center justify-between gap-2 text-[9px]">
                  <span className="text-[var(--k-faint)] truncate">
                    sites: <span className="k-value text-[var(--k-muted)]">{m.sites || '—'}</span>
                  </span>
                  {m.chainSeq != null && <span className="k-value text-[#34d399] shrink-0">receipt seq {m.chainSeq}</span>}
                </div>
                {m.deployments.length > 0 && (
                  <div className="mt-1.5 text-[9px] text-[var(--k-faint)] truncate">
                    deployed: <span className="k-value text-[var(--k-muted)]">{m.deployments.map((d) => d.edgeAgent).slice(0, 2).join(', ')}</span>
                    {m.deployments.length > 2 ? ` +${m.deployments.length - 2}` : ''}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <p className="k-label !normal-case !tracking-normal !text-[10px] mt-3 leading-relaxed text-[var(--k-faint)]">
          Registry versions grow per pipeline run ({PIPELINE.TRAINING.dataset} · {PIPELINE.TRAINING.epochs} epochs · artifact gate: best.pt on disk, best.onnx via live onnxruntime inference). Previous versions stay archived for audit.
        </p>
      </div>
    </div>
  )
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5 min-w-0">
      <span className="k-label !text-[9px] shrink-0">{k}</span>
      <span className={cn('text-[10px] text-[var(--k-text)] truncate', mono && 'k-value')}>{v}</span>
    </div>
  )
}

function safeParse(s: string): Record<string, unknown> {
  try { return JSON.parse(s) } catch { return {} }
}
