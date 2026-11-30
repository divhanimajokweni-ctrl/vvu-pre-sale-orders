'use client'

// ============================================================================
// KARIEGA · Hydro-Gateway view — edge-AI water-leak detection (vertical skin)
//
// Architecture (rendered honestly):
//   acoustic + pressure → Bayesian posterior (gateway) → MQTT trigger
//   → ESP32-S3-CAM snapshot burst (3 JPEGs ~2s apart) → ROCm classifier
//   → fused decision: ALERT | LOG_ONLY
// The camera CONFIRMS, never detects. Snapshot-on-trigger, never streaming.
// Fail-closed: absence > 15s ⇒ SENSOR_ABSENT (never interpolated).
// WORM: append-only, hash-chained event ledger.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, AlertTriangle, Camera, Droplets, FlaskConical, Gauge, Radio, RefreshCw, Send, Waves, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { useCommandCenter } from '@/store/command-center'
import type { SystemMode } from '@/lib/business/types'
import { MonoValue, SectionTitle, SimBadge, Sparkline, StateChip, Stat, fmtAgo, fmtTime, shortHash } from './shared'
import type { HydroEventInfo, HydroSnapshot, VisualFrame } from '@/lib/hydro/engine'

// ── Decision chip ────────────────────────────────────────────────────────────

const DECISION_STYLE: Record<string, string> = {
  ALERT: 'bg-[var(--k-red-t)] text-[#f87171] border-[#ef4444]/40',
  LOG_ONLY: 'bg-[var(--k-amber-t)] text-[#fbbf24] border-[#f59e0b]/40',
  PENDING: 'bg-[var(--k-panel-hi)] text-[var(--k-muted)] border-[var(--k-border-hi)]',
}

function DecisionChip({ decision }: { decision: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide whitespace-nowrap', DECISION_STYLE[decision] ?? DECISION_STYLE.PENDING)}>
      {decision}
    </span>
  )
}

// ── Posterior history bar chart (last 60 samples, threshold line) ────────────

function PosteriorBars({ history, threshold }: { history: number[]; threshold: number }) {
  const data = history.slice(-60)
  return (
    <div className="relative h-16 flex items-end gap-[2px] overflow-hidden" role="img" aria-label={`posterior history, ${data.length} samples, threshold ${Math.round(threshold * 100)}%`}>
      <div className="absolute left-0 right-0 border-t border-dashed border-[#f59e0b]/60 z-10" style={{ bottom: `${threshold * 100}%` }} aria-hidden />
      {data.length === 0 && <span className="k-label !text-[9px]">no samples — fail-closed</span>}
      {data.map((v, i) => (
        <div
          key={i}
          className={cn('flex-1 min-w-[2px] rounded-t-sm', v > threshold ? 'bg-[#ef4444]/80' : 'bg-[var(--k-cyan)]/50')}
          style={{ height: `${Math.max(2, v * 100)}%` }}
          aria-hidden
        />
      ))}
    </div>
  )
}

// ── Camera frame tile (stylized placeholder — snapshot, never streaming) ─────

function FrameTile({ frame, mode }: { frame: VisualFrame; mode: SystemMode }) {
  const isLive = mode === 'LIVE'
  return (
    <div
      className="relative rounded-md border border-[var(--k-border-hi)] overflow-hidden aspect-[4/3] flex flex-col items-center justify-center gap-1"
      style={{ background: 'linear-gradient(145deg, #1a2030 0%, #10141f 60%, #0c0f18 100%)' }}
      title={`frame ${frame.frame} · visual score ${frame.score.toFixed(3)}${frame.rejected ? ' · REJECTED (low quality)' : ''}${isLive ? ' · source: esp32-s3-cam' : ' · source: simulated burst'}`}
    >
      <Camera className={cn('h-5 w-5', frame.rejected ? 'text-[var(--k-faint)]' : 'text-[var(--k-cyan)]/70')} aria-hidden />
      <div className="font-mono text-[9px] text-[var(--k-muted)]">FRAME {frame.frame}</div>
      <div className={cn('k-value text-[11px]', frame.rejected ? 'text-[var(--k-faint)]' : frame.score > 0.5 ? 'text-[#f87171]' : 'text-[var(--k-text)]')}>
        {frame.score.toFixed(2)}
      </div>
      <span className={cn('absolute top-1.5 right-1.5 rounded border px-1 py-px font-mono text-[8px] font-bold tracking-widest',
        frame.rejected ? 'border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24]' : 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]')}>
        {frame.rejected ? 'REJECTED' : 'OK'}
      </span>
      <span className={cn('absolute bottom-1 left-1.5 font-mono text-[8px]', isLive ? 'text-[#34d399]' : 'text-[var(--k-faint)]')} aria-hidden>
        {isLive ? 'JPEG·LIVE' : 'JPEG·SIM'}
      </span>
    </div>
  )
}

// ── The view ─────────────────────────────────────────────────────────────────

type LoadPhase = 'loading' | 'ready' | 'error'

export function HydroView() {
  const { toast } = useToast()
  // Operational mode — read from the store (client-side) for an immediate UI
  // flip when Class A toggles SIM↔LIVE. The polled snapshot also carries
  // `operationalMode` (server ground truth); the store value leads, the polled
  // value lags by up to 2s. Either way the UI presentation is mode-driven.
  const operationalMode = useCommandCenter((s) => s.operationalMode)
  const setOperationalMode = useCommandCenter((s) => s.setOperationalMode)
  const isLive = operationalMode === 'LIVE'
  const [phase, setPhase] = useState<LoadPhase>('loading')
  const [snap, setSnap] = useState<HydroSnapshot | null>(null)
  const [events, setEvents] = useState<HydroEventInfo[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const injectedRef = useRef(false)
  // LIVE ops manual-push form state (test/ops control — on a real deployment
  // the ESP32/hydro-gateway pushes to /api/hydro/ingest directly).
  const [ingestAcoustic, setIngestAcoustic] = useState('74')
  const [ingestPressure, setIngestPressure] = useState('365')

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent && phase === 'loading') setPhase('loading')
    try {
      const [sRes, eRes] = await Promise.all([
        fetch('/api/hydro/state', { cache: 'no-store' }),
        fetch('/api/hydro/events?limit=20', { cache: 'no-store' }),
      ])
      const sJson = await sRes.json()
      const eJson = await eRes.json()
      if (!sJson.ok || !eJson.ok) throw new Error(sJson.error ?? eJson.error ?? 'hydro gateway error')
      setSnap(sJson.data as HydroSnapshot)
      setEvents(eJson.data as HydroEventInfo[])
      // Reconcile the store with the server's authoritative operationalMode —
      // covers reload desync (persisted store vs DB) and mode changes made
      // outside this session. The store leads on user toggle; the server leads
      // on every other path. Never silently fabricate a mismatch.
      const serverMode = (sJson.data as HydroSnapshot).operationalMode
      if (serverMode && serverMode !== operationalMode) {
        setOperationalMode(serverMode)
      }
      setPhase('ready')
    } catch (e) {
      setPhase('error')
      if (!silent) throw e
    }
  }, [phase, operationalMode, setOperationalMode])

  // poll every 2s (simple, no react-query)
  useEffect(() => {
    void fetchAll(true).catch(() => undefined)
    const t = setInterval(() => {
      void fetchAll(true).catch(() => undefined)
    }, 2000)
    return () => clearInterval(t)
  }, [fetchAll])

  // toast when injection crosses the threshold gate (aria-live friendly)
  useEffect(() => {
    if (!snap) return
    if (snap.sensors.leakInjection && !injectedRef.current && snap.posterior != null && snap.posterior > snap.config.posteriorThreshold) {
      toast({ title: 'HYDRO-GATEWAY · posterior above threshold', description: 'Gateway decision armed — trigger a snapshot burst to confirm.', variant: 'destructive' })
    }
    injectedRef.current = snap.sensors.leakInjection
  }, [snap, toast])

  const act = async (key: string, fn: () => Promise<Response>) => {
    setBusy(key)
    try {
      const res = await fn()
      const json = await res.json()
      if (!json.ok) throw new Error(json.error ?? 'hydro gateway error')
      if (key === 'inject') {
        toast({ title: json.data.leakInjection ? 'SIM leak scenario INJECTED' : 'SIM leak scenario cleared', description: json.data.leakInjection ? 'Acoustic climbs toward 68-78 dB · pressure drops 25-45 kPa over ~20s (SIM).' : 'Sensors return to baseline random walk.', variant: json.data.leakInjection ? 'destructive' : 'default' })
      } else if (key === 'ingest') {
        // LIVE ingest push — sensor values stamped from the real push
        const d = json.data
        toast({
          title: d.autoTriggered ? `LIVE ingest · event ${d.event?.decision ?? 'PENDING'}` : 'LIVE ingest received',
          description: d.autoTriggered
            ? `${d.event?.eventId} · posterior ${(d.posterior * 100).toFixed(1)}% · auto-triggered by sensor spike`
            : `posterior ${(d.posterior * 100).toFixed(1)}% · HydroIngestLog row appended${d.autoTriggerReason ? ` · no auto-trigger (${d.autoTriggerReason})` : ''}`,
          variant: d.autoTriggered && d.event?.decision === 'ALERT' ? 'destructive' : 'default',
        })
      } else {
        const d = json.data
        toast({
          title: d.triggered ? `HYDRO event · ${d.event.decision}` : 'Trigger gated',
          description: d.triggered
            ? `${d.event.eventId} · posterior ${(d.event.posterior * 100).toFixed(1)}% · fused ${((d.event.fusedScore ?? 0) * 100).toFixed(1)}% · chain ${shortHash(d.event.chainHash)}`
            : `${d.reason} · posterior ${d.posterior != null ? `${(d.posterior * 100).toFixed(1)}%` : 'n/a'}`,
          variant: d.triggered && d.event.decision === 'ALERT' ? 'destructive' : 'default',
        })
      }
      await fetchAll(true).catch(() => undefined)
    } catch (e) {
      toast({ title: 'Hydro control failed', description: String(e), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  // LIVE ops manual-push: POST a real sensor reading to /api/hydro/ingest.
  // Validates the two number inputs; on success the engine stamps lastGoodAt
  // (resetting the 15s fail-closed window) and appends a HydroIngestLog row.
  const pushIngest = () => {
    const a = Number(ingestAcoustic)
    const p = Number(ingestPressure)
    if (!Number.isFinite(a) || !Number.isFinite(p)) {
      toast({ title: 'Ingest rejected', description: 'acoustic dB and pressure kPa must be finite numbers', variant: 'destructive' })
      return
    }
    void act('ingest', () => fetch('/api/hydro/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ acousticDb: a, pressureKpa: p, source: 'ops-manual-push' }),
    }))
  }

  const latest = events[0] ?? null
  const sensorState = snap?.sensors.state ?? 'SENSOR_ABSENT'
  const posterior = snap?.posterior ?? null
  const threshold = snap?.config.posteriorThreshold ?? 0.62

  return (
    <div className="space-y-4">
      {/* Header + controls */}
      <div className="k-panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Droplets className="h-4 w-4 text-[var(--k-cyan)] shrink-0" aria-hidden />
            <span className="text-sm font-semibold whitespace-nowrap">Hydro-Gateway · Edge Leak Detection</span>
            {isLive ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-[#10b981]/50 bg-[var(--k-green-t)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-widest text-[#34d399]"
                title="LIVE operational mode — real sensor ingest drives the gateway (No-Primitives Law)"
                aria-live="polite"
              >
                <FlaskConical className="h-3 w-3" aria-hidden />
                <span className="k-dot k-dot-live animate-pulse" aria-hidden />
                LIVE · ingest-driven
              </span>
            ) : (
              <SimBadge />
            )}
            <StateChip state={sensorState} size="md" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* SIM-only: leak injection control (hidden in LIVE — LIVE never fabricates) */}
            {!isLive && (
              <Button
                variant="outline" size="sm" disabled={busy !== null}
                onClick={() => act('inject', () => fetch('/api/hydro/inject', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on: !(snap?.sensors.leakInjection ?? false) }) }))}
                className={cn(
                  'h-9 font-mono text-[10px] tracking-wide',
                  snap?.sensors.leakInjection
                    ? 'border-[#ef4444]/60 bg-[#ef4444]/20 text-[#f87171] hover:bg-[#ef4444]/30 hover:text-[#f87171]'
                    : 'border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171] hover:bg-[#ef4444]/25 hover:text-[#f87171]',
                )}
                aria-pressed={snap?.sensors.leakInjection ?? false}
              >
                <Waves className="h-3.5 w-3.5 mr-1.5" aria-hidden />
                {snap?.sensors.leakInjection ? 'LEAK SCENARIO ACTIVE · CLEAR' : 'INJECT LEAK SCENARIO'}
              </Button>
            )}
            {/* MANUAL TRIGGER (renamed from FORCE TRIGGER in LIVE; still useful for ops) */}
            <Button
              variant="outline" size="sm" disabled={busy !== null}
              onClick={() => act('trigger', () => fetch('/api/hydro/trigger', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ force: true }) }))}
              className="h-9 border-[var(--k-amber)]/40 bg-[var(--k-amber-t)] text-[#fbbf24] hover:bg-[#f59e0b]/25 hover:text-[#fbbf24] font-mono text-[10px] tracking-wide"
              title={isLive ? 'Manually arm the gateway and create a PENDING event — the ESP32-S3-CAM then POSTs frames to confirm.' : 'Force a snapshot burst regardless of posterior (SIM)'}
            >
              <Zap className="h-3.5 w-3.5 mr-1.5" aria-hidden /> {isLive ? 'MANUAL TRIGGER' : 'FORCE TRIGGER'}
            </Button>
            {/* LIFE TWIN — open the 3D Gqeberha-Struandale pipeline twin (Fed by the FastAPI+PyTorch infer service on :8000 via the gateway). */}
            <Button
              variant="outline" size="sm"
              onClick={() => window.open('/life-twin.html', '_blank', 'noopener')}
              className="h-9 border-[var(--k-cyan)]/40 bg-[var(--k-cyan-t)] text-[#67e8f9] hover:bg-[#06b6d4]/25 hover:text-[#67e8f9] font-mono text-[10px] tracking-wide"
              title="Open the 3D pipeline digital twin — fed live by the PyTorch infer service (FastAPI :8000)"
            >
              <Activity className="h-3.5 w-3.5 mr-1.5" aria-hidden /> LIFE TWIN · 3D
            </Button>
          </div>
        </div>

        {/* LIVE ops manual-push form — on a real deployment the ESP32/hydro-gateway
            pushes to /api/hydro/ingest directly; this is the ops/test control. */}
        {isLive && (
          <div className="mt-3 pt-3 border-t border-[var(--k-border)] flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1 min-w-[120px]">
              <label htmlFor="ingest-acoustic" className="k-label !text-[9px] !tracking-normal normal-case">acoustic dB</label>
              <Input
                id="ingest-acoustic"
                type="number"
                inputMode="decimal"
                value={ingestAcoustic}
                onChange={(e) => setIngestAcoustic(e.target.value)}
                className="h-8 font-mono text-[11px] bg-[var(--k-panel-hi)] border-[var(--k-border-hi)]"
                aria-label="acoustic dB reading to push"
              />
            </div>
            <div className="flex flex-col gap-1 min-w-[120px]">
              <label htmlFor="ingest-pressure" className="k-label !text-[9px] !tracking-normal normal-case">pressure kPa</label>
              <Input
                id="ingest-pressure"
                type="number"
                inputMode="decimal"
                value={ingestPressure}
                onChange={(e) => setIngestPressure(e.target.value)}
                className="h-8 font-mono text-[11px] bg-[var(--k-panel-hi)] border-[var(--k-border-hi)]"
                aria-label="pressure kPa reading to push"
              />
            </div>
            <Button
              variant="outline" size="sm" disabled={busy !== null}
              onClick={pushIngest}
              className="h-8 border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399] hover:bg-[#10b981]/25 hover:text-[#34d399] font-mono text-[10px] tracking-wide"
              title="POST this reading to /api/hydro/ingest — real sensor push (ops manual-push test control)"
            >
              <Send className="h-3.5 w-3.5 mr-1.5" aria-hidden /> PUSH INGEST
            </Button>
            <span className="k-label !text-[8.5px] !tracking-normal normal-case text-[var(--k-faint)] leading-relaxed">
              ops/test control — real hardware POSTs here directly in production
            </span>
          </div>
        )}
      </div>

      {/* Loading / error states */}
      {phase === 'loading' && (
        <div className="grid gap-4 md:grid-cols-3" aria-busy="true" aria-label="loading hydro gateway state">
          {[0, 1, 2].map((i) => <div key={i} className="k-panel p-4 h-40 animate-pulse" />)}
        </div>
      )}
      {phase === 'error' && (
        <div className="k-panel p-6 text-center" role="alert">
          <AlertTriangle className="h-5 w-5 text-[#fbbf24] mx-auto mb-2" aria-hidden />
          <p className="text-sm font-semibold mb-1">Hydro gateway unreachable</p>
          <p className="k-label !text-[9px] mb-3">fail-closed — no values are interpolated while the gateway is absent</p>
          <Button variant="outline" size="sm" onClick={() => { setPhase('loading'); void fetchAll().catch(() => undefined) }} className="h-9 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] font-mono text-[10px]">
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" aria-hidden /> RETRY
          </Button>
        </div>
      )}

      {phase === 'ready' && snap && (
        <>
          {/* Sensor + posterior row */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Sensor panel */}
            <div className="k-panel p-4">
              <SectionTitle right={isLive ? <span className="inline-flex items-center gap-1 rounded border border-[#10b981]/50 bg-[var(--k-green-t)] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-widest text-[#34d399]">LIVE</span> : <SimBadge />}>Sensors · DMA Inlet</SectionTitle>
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Radio className="h-3.5 w-3.5 text-[var(--k-cyan)] shrink-0" aria-hidden />
                    <span className="k-label !text-[10px]">ACOUSTIC</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Sparkline data={snap.posteriorHistory.map(() => (snap.sensors.acousticDb ?? 42))} absent={sensorState !== 'LIVE'} width={70} />
                    <MonoValue value={snap.sensors.acousticDb} unit="dB" absent={sensorState !== 'LIVE'} />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Gauge className="h-3.5 w-3.5 text-[var(--k-amber)] shrink-0" aria-hidden />
                    <span className="k-label !text-[10px]">PRESSURE</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Sparkline data={snap.posteriorHistory.map(() => (snap.sensors.pressureKpa ?? 410))} absent={sensorState !== 'LIVE'} width={70} color="var(--k-amber)" />
                    <MonoValue value={snap.sensors.pressureKpa} unit="kPa" absent={sensorState !== 'LIVE'} />
                  </div>
                </div>
                <div className="pt-1 border-t border-[var(--k-border)] space-y-1.5">
                  <Stat label={isLive ? 'Last ingest' : 'Last good sample'} value={<span className="font-mono text-xs">{fmtAgo(snap.sensors.lastGoodAt)}</span>} />
                  {isLive ? (
                    <Stat label="Leak injection" value="DISABLED (LIVE)" tone="default" />
                  ) : (
                    <Stat label="Leak injection" value={snap.sensors.leakInjection ? 'ACTIVE (SIM)' : 'OFF'} tone={snap.sensors.leakInjection ? 'bad' : 'default'} />
                  )}
                  <p className="k-label !text-[8.5px] !tracking-normal text-[var(--k-faint)] normal-case leading-relaxed pt-1">
                    {isLive
                      ? 'LIVE: real ingest only · absence > 15s ⇒ SENSOR_ABSENT (never fabricated)'
                      : 'fail-closed: absence > 15s ⇒ SENSOR_ABSENT (never interpolated)'}
                  </p>
                </div>
              </div>
            </div>

            {/* Bayesian posterior panel */}
            <div className="k-panel p-4">
              <SectionTitle right={isLive ? <span className="inline-flex items-center gap-1 rounded border border-[#10b981]/50 bg-[var(--k-green-t)] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-widest text-[#34d399]">LIVE</span> : <SimBadge />}>Bayesian Posterior</SectionTitle>
              <div className="flex items-baseline gap-2 mb-1">
                <span className={cn('k-value text-3xl font-bold', posterior != null && posterior > threshold ? 'text-[#f87171]' : 'text-[var(--k-cyan)]')}>
                  {posterior != null ? `${(posterior * 100).toFixed(1)}%` : '—'}
                </span>
                <span className="k-label">P(leak | acoustic, pressure)</span>
              </div>
              <div className="flex items-center gap-3 mb-3">
                <span className="k-label !text-[9px]">threshold {Math.round(threshold * 100)}%</span>
                <StateChip state={posterior != null && posterior > threshold ? 'LEAK_ACTIVE' : 'LIVE'} />
              </div>
              <PosteriorBars history={snap.posteriorHistory} threshold={threshold} />
              <p className="k-label !text-[8.5px] !tracking-normal text-[var(--k-faint)] normal-case mt-2">
                P(leak|acoustic,pressure) · log-odds fusion · prior 0.02
              </p>
            </div>

            {/* Camera evidence panel */}
            <div className="k-panel p-4">
              <SectionTitle right={isLive ? <span className="inline-flex items-center gap-1 rounded border border-[#10b981]/50 bg-[var(--k-green-t)] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-widest text-[#34d399]">LIVE</span> : <SimBadge />}>Camera Evidence</SectionTitle>
              <p className="k-label !text-[8.5px] !tracking-normal text-[var(--k-muted)] normal-case leading-relaxed mb-3">
                ESP32-S3-CAM · snapshot-on-trigger · 3 JPEGs ~2s apart · camera confirms, never detects
              </p>
              {latest ? (
                latest.visualScores.length > 0 ? (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      {latest.visualScores.map((f) => <FrameTile key={f.frame} frame={f} mode={operationalMode} />)}
                    </div>
                    <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-[var(--k-border)]">
                      <Stat label="Latest event" value={<span className="font-mono text-[10px]">{latest.eventId}</span>} />
                      <Stat
                        label="Fused decision"
                        tone={latest.decision === 'ALERT' ? 'bad' : 'warn'}
                        value={<span className="flex items-center gap-2 text-xs">{latest.fusedScore != null ? `${(latest.fusedScore * 100).toFixed(1)}%` : '—'} <DecisionChip decision={latest.decision} /></span>}
                      />
                    </div>
                  </>
                ) : (
                  // LIVE: event triggered (PENDING) but no real frames yet — the
                  // ESP32-S3-CAM has not POSTed to /api/hydro/camera. Show the
                  // awaiting state with the event id so ops can correlate.
                  <div className="rounded-md border border-dashed border-[#10b981]/40 bg-[var(--k-green-t)]/40 p-4 text-center">
                    <Camera className="h-5 w-5 text-[#34d399] mx-auto mb-1.5 animate-pulse" aria-hidden />
                    <p className="font-mono text-[10px] text-[#34d399] font-bold tracking-wide mb-1">AWAITING CAMERA BURST</p>
                    <p className="k-label !text-[9px] !tracking-normal normal-case text-[var(--k-muted)] leading-relaxed">
                      ESP32-S3-CAM will POST frames to <span className="font-mono text-[var(--k-cyan)]">/api/hydro/camera</span>
                    </p>
                    <p className="font-mono text-[9px] text-[var(--k-faint)] mt-2" title={latest.eventId}>{latest.eventId.slice(0, 22)} · PENDING</p>
                  </div>
                )
              ) : (
                <div className="rounded-md border border-dashed border-[var(--k-border-hi)] p-4 text-center">
                  <Camera className="h-5 w-5 text-[var(--k-faint)] mx-auto mb-1.5" aria-hidden />
                  <p className="k-label !text-[9px] !tracking-normal normal-case">no snapshots yet — camera sleeps until the gateway triggers</p>
                </div>
              )}
            </div>
          </div>

          {/* Event ledger */}
          <div className="k-panel p-4">
            <SectionTitle right={<span className="k-label !text-[8.5px]">WORM · append-only · hash-chained</span>}>Event Ledger</SectionTitle>
            <div className="max-h-96 overflow-y-auto custom-scrollbar -mx-1 px-1" aria-live="polite" aria-label={`hydro event ledger — ${events.length} events`}>
              {events.length === 0 ? (
                <p className="k-label !text-[9px] !tracking-normal normal-case py-6 text-center">ledger empty — inject a leak scenario and force a trigger</p>
              ) : (
                <table className="w-full text-left">
                  <thead>
                    <tr className="k-label !text-[8.5px]">
                      <th className="py-1.5 pr-3 font-normal">EVENT</th>
                      <th className="py-1.5 pr-3 font-normal hidden sm:table-cell">TIME</th>
                      <th className="py-1.5 pr-3 font-normal text-right">POST.</th>
                      <th className="py-1.5 pr-3 font-normal text-right hidden xs:table-cell">VISUAL</th>
                      <th className="py-1.5 pr-3 font-normal text-right">FUSED</th>
                      <th className="py-1.5 pr-3 font-normal">DECISION</th>
                      <th className="py-1.5 font-normal hidden md:table-cell">CHAIN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((ev) => {
                      const med = ev.visualScores.filter((f) => !f.rejected).map((f) => f.score)
                      const visualMedian = med.length ? med.sort((a, b) => a - b)[Math.floor(med.length / 2)] : null
                      return (
                        <tr key={ev.eventId} className="border-t border-[var(--k-border)] font-mono text-[10px] hover:bg-[var(--k-panel-hi)]/60 transition-colors">
                          <td className="py-1.5 pr-3 whitespace-nowrap text-[var(--k-cyan)]" title={ev.eventId}>{ev.eventId.slice(0, 18)}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap text-[var(--k-muted)] hidden sm:table-cell" title={new Date(ev.triggeredAt).toISOString()}>{fmtTime(ev.triggeredAt)}</td>
                          <td className={cn('py-1.5 pr-3 text-right', ev.posterior > ev.threshold ? 'text-[#f87171]' : 'text-[var(--k-text)]')}>{(ev.posterior * 100).toFixed(1)}%</td>
                          <td className="py-1.5 pr-3 text-right text-[var(--k-muted)] hidden xs:table-cell">{visualMedian != null ? visualMedian.toFixed(2) : '—'}</td>
                          <td className={cn('py-1.5 pr-3 text-right', (ev.fusedScore ?? 0) > 0.55 ? 'text-[#f87171]' : 'text-[var(--k-text)]')}>{ev.fusedScore != null ? `${(ev.fusedScore * 100).toFixed(1)}%` : '—'}</td>
                          <td className="py-1.5 pr-3"><DecisionChip decision={ev.decision} /></td>
                          <td className="py-1.5 text-[var(--k-faint)] hidden md:table-cell" title={`source ${ev.sourceHash} · chain ${ev.chainHash}`}>{shortHash(ev.chainHash, 10)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
