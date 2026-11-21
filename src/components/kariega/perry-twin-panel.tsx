'use client'

// ============================================================================
// KARIEGA · Perry Digital Twin Panel — the embodied face of the agent mesh.
//
// Perry is the photoreal digital twin rendered as a 3D GLB head scan
// (LeePerrySmith.glb — the canonical three.js photoreal head model) via RAW
// three.js (not react-three/fiber — r3f's reconciler chunk OOM-kills the
// 4GB/no-sandbox dev server; raw three.js shares the already-compiled
// `three` module, matching the proven gqeberha-twin pattern).
//
// The face is implemented in perry-face.tsx (PerryFace): PBR skin material
// (MeshPhysicalMaterial with colour + normal maps, transmission, clearcoat,
// subsurface attenuation), photoreal lighting (key + rim + ambient + hemi),
// PROCEDURAL EYES OPENED (sclera + iris + pupil parented into the sockets —
// the static scan has closed eyes and no morph targets, so the eyes are
// authored geometry, tagged PARAMETRIC_FIXTURE), EYE CONTACT (irises track
// the camera + pointer, with saccades), BLINK, EXPRESSIONS (eye state wide /
// squint / dart / soft + skin attenuation), and GESTURES (amplitude-driven
// nod when talking, listening tilt, idle breathing sway, alert forward snap).
//
// When an agent responds, its reply is spoken via TTS and a Web Audio
// AnalyserNode reads the playback amplitude in real time; the amplitude is
// fed to PerryFace via ampRef and drives the talking nod — the visible proof
// the twin is speaking.
//
// Vitals are a human-readable projection of the estate's health (Perry IS
// the twin of the infrastructure): HYD tracks the live Hydro-Gateway
// posterior, HR is a steady biosignature, BP is derived. The skin MATERIAL
// reflects health: HR>100 → red attenuation (fever), HYD<0.5 → high
// clearcoat (dry skin).
//
// Audio controls (its own window): mute toggle + volume slider bound to a
// GainNode. No-Primitives Law: if the GLB fails to load, ZERO fallback
// geometry is rendered — the panel shows BLOCKED_MISSING_ASSET, never a
// fake face.
// ============================================================================

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Volume2, VolumeX, Radio, ScanFace } from 'lucide-react'
import { SimBadge, shortHash } from '@/components/kariega/shared'
import { cn } from '@/lib/utils'

export type PerryState = 'booting' | 'idle' | 'listening' | 'talking' | 'alert'

// Raw three.js PerryFace — client-only (ssr:false) so three never runs on the
// server. Falls back to the boot overlay while loading.
const PerryFace = dynamic(
  () => import('@/components/kariega/perry-face').then((m) => m.PerryFace),
  {
    ssr: false,
    loading: () => null, // the parent renders its own boot overlay
  },
)

interface PerryTwinPanelProps {
  audioUrl?: string | null
  expression?: PerryState
  alert?: boolean
  hydroPosterior?: number | null
  wormHead?: string
  onSpeakingChange?: (speaking: boolean) => void
  height?: number
}

// ── Vitals helpers ───────────────────────────────────────────────────────────
function deriveVitals(hydroPosterior: number | null | undefined, hrBaseline: number) {
  const hyd = hydroPosterior != null ? Math.round(hydroPosterior * 100) / 100 : 0.82
  const sys = 106 + Math.round(hyd * 8)
  const dia = 62 + Math.round(hyd * 6)
  return { hr: Math.round(hrBaseline), hyd, bp: `${sys}/${dia}`, sysHigh: sys > 112 }
}

export function PerryTwinPanel({
  audioUrl,
  expression,
  alert = false,
  hydroPosterior,
  wormHead,
  onSpeakingChange,
  height = 300,
}: PerryTwinPanelProps) {
  const [blocked, setBlocked] = useState<string | null>(null)
  const [conf] = useState(98.2)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(0.85)
  const [speaking, setSpeaking] = useState(false)
  const [hrBaseline, setHrBaseline] = useState(73)
  const [headReady, setHeadReady] = useState(false)

  // amplitude shared between the Web Audio loop (outside) + PerryFace (inside)
  const ampRef = useRef(0)

  const audioRef = useRef<HTMLAudioElement>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const rafRef = useRef<number | null>(null)
  const srcNodeRef = useRef<MediaElementAudioSourceNode | null>(null)
  const lastUrlRef = useRef<string | null>(null)
  const onSpeakingChangeRef = useRef(onSpeakingChange)
  useEffect(() => { onSpeakingChangeRef.current = onSpeakingChange }, [onSpeakingChange])

  // HR subtle drift (SIM) — ±1.5 every 2.5s, bounded 70-76
  useEffect(() => {
    const id = setInterval(() => {
      setHrBaseline((h) => {
        const next = h + (Math.random() - 0.5) * 1.6
        return Math.max(70, Math.min(76, next))
      })
    }, 2500)
    return () => clearInterval(id)
  }, [])

  // ── Web Audio graph setup (lazy, once) ──────────────────────────────────────
  const ensureGraph = useCallback(async () => {
    const audio = audioRef.current
    if (!audio) return
    if (!audioCtxRef.current) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new Ctor()
      const source = ctx.createMediaElementSource(audio)
      const gain = ctx.createGain()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.75
      source.connect(gain)
      gain.connect(analyser)
      analyser.connect(ctx.destination)
      gain.gain.value = muted ? 0 : volume
      audioCtxRef.current = ctx
      gainRef.current = gain
      analyserRef.current = analyser
      srcNodeRef.current = source
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume()
    }
  }, [muted, volume])

  // ── Amplitude rAF loop: writes RMS to ampRef (read by PerryFace) ────────────
  const bufRef = useRef<Uint8Array | null>(null)
  const startAmpLoop = useCallback(() => {
    const analyser = analyserRef.current
    if (!analyser) return
    if (!bufRef.current) bufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize))
    const buf = bufRef.current
    const tick = () => {
      ;(analyser.getByteTimeDomainData as (a: Uint8Array) => void)(buf)
      let sum = 0
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / buf.length)
      ampRef.current = Math.min(1, rms / 0.3)
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [])

  const stopAmpLoop = useCallback(() => {
    if (rafRef.current != null) { cancelAnimationFrame(rafRef.current); rafRef.current = null }
    ampRef.current = 0
  }, [])

  // ── React to a new audioUrl: load, ensure graph, play, start amplitude loop ──
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (!audioUrl || audioUrl === lastUrlRef.current) return
    lastUrlRef.current = audioUrl
    audio.src = audioUrl
    void (async () => {
      try {
        await ensureGraph()
        await audio.play()
        setSpeaking(true)
        onSpeakingChangeRef.current?.(true)
        startAmpLoop()
      } catch {
        setSpeaking(false)
        onSpeakingChangeRef.current?.(false)
      }
    })()
  }, [audioUrl, ensureGraph, startAmpLoop])

  // ── mute / volume → gain node ───────────────────────────────────────────────
  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = muted ? 0 : volume
  }, [muted, volume])

  // cleanup
  useEffect(() => {
    return () => {
      stopAmpLoop()
      void audioCtxRef.current?.close().catch(() => undefined)
    }
  }, [stopAmpLoop])

  const handleEnded = useCallback(() => {
    setSpeaking(false)
    onSpeakingChangeRef.current?.(false)
    stopAmpLoop()
  }, [stopAmpLoop])

  // ── resolved expression ─────────────────────────────────────────────────────
  const state: PerryState = blocked
    ? 'alert'
    : alert
      ? 'alert'
      : speaking
        ? 'talking'
        : (expression ?? (headReady ? 'idle' : 'booting'))

  const vitals = deriveVitals(hydroPosterior, hrBaseline)

  return (
    <section
      className="k-panel relative overflow-hidden k-fade-in"
      aria-label="perry digital twin"
    >
      {/* header */}
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 border-b border-[var(--k-border)]">
        <div className="flex items-center gap-2">
          <span className={cn('k-dot', state === 'alert' ? 'k-dot-bad' : state === 'talking' ? 'k-dot-live' : 'k-dot-idle')} aria-hidden />
          <span className="k-label">PERRY · DIGITAL TWIN</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wide',
              state === 'alert'
                ? 'border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171]'
                : 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]',
            )}
          >
            CONF {conf.toFixed(1)}%
          </span>
          <SimBadge />
        </div>
      </div>

      {/* avatar mount — the raw-three.js PerryFace */}
      <div className="relative bg-[#070a0f]" style={{ height }}>
        <Suspense fallback={null}>
          {!blocked && (
            <PerryFace
              talking={state === 'talking'}
              alert={state === 'alert'}
              listening={state === 'listening'}
              hr={vitals.hr}
              hyd={vitals.hyd}
              ampRef={ampRef}
              onReady={() => setHeadReady(true)}
              onBlocked={(msg) => setBlocked(msg)}
            />
          )}
        </Suspense>

        {/* talking glow border */}
        <div
          className={cn('pointer-events-none absolute inset-0 transition-opacity duration-300', state === 'talking' ? 'opacity-100' : 'opacity-0')}
          style={{ boxShadow: 'inset 0 0 0 2px rgba(34,211,238,0.55), inset 0 0 60px rgba(34,211,238,0.18)' }}
          aria-hidden
        />
        {state === 'alert' && (
          <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 0 2px rgba(239,68,68,0.6), inset 0 0 70px rgba(239,68,68,0.22)' }} aria-hidden />
        )}

        {/* state badge (bottom-left) */}
        <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-1.5 font-mono text-[8.5px] tracking-[0.12em] text-[#67e8f9]/85 border border-cyan-500/30 bg-[#04121c]/85 px-2 py-1 rounded">
          <Radio className="h-3 w-3" aria-hidden />
          {blocked ? 'BLOCKED · MISSING ASSET' : state === 'talking' ? 'SPEAKING · LIVE MOTION' : state === 'listening' ? 'LISTENING · GAZE LOCK' : state === 'alert' ? 'ALERT · FAIL-CLOSED' : headReady ? 'READY · EYES OPEN' : 'BOOTING HEAD SCAN'}
        </div>

        {/* boot overlay (LOADING HEAD SCAN) — shown until the GLB is ready */}
        {!headReady && !blocked && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#070a0f]/92 text-center" aria-hidden>
            <div>
              <ScanFace className="h-7 w-7 mx-auto text-[#fbbf24] animate-pulse" />
              <div className="font-mono text-[10px] tracking-[0.1em] text-[#fbbf24] font-bold mt-2">LOADING HEAD SCAN</div>
              <div className="font-mono text-[8.5px] text-[var(--k-faint)] mt-1">LeePerrySmith.glb · photoreal · eyes open</div>
            </div>
          </div>
        )}

        {/* BLOCKED overlay (No-Primitives Law — zero fallback geometry) */}
        {blocked && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#1c0808]/94 text-center px-4" aria-label="perry head asset blocked">
            <div>
              <div className="font-mono text-[10px] tracking-[0.1em] text-[#f87171] font-bold">BLOCKED_MISSING_ASSET</div>
              <p className="font-mono text-[8.5px] text-[#ffb1b1] mt-1.5 leading-snug">
                No-Primitives Law — zero fallback geometry rendered.<br />The GLB head scan failed to load.
              </p>
              <p className="font-mono text-[8px] text-[#f87171]/70 mt-2 break-all">{blocked.slice(0, 120)}</p>
            </div>
          </div>
        )}
      </div>

      {/* vitals strip — Perry IS the twin of the infrastructure */}
      <div className="grid grid-cols-3 gap-1 px-3 py-1.5 border-t border-[var(--k-border)] bg-[#0a0d13]">
        <Vital label="HR" value={vitals.hr} unit="bpm" tone={vitals.hr > 74 ? 'warn' : 'good'} />
        <Vital label="HYD" value={vitals.hyd.toFixed(2)} unit="" tone={vitals.hyd > 0.6 ? 'warn' : 'good'} />
        <Vital label="BP" value={vitals.bp} unit="mmHg" tone={vitals.sysHigh ? 'warn' : 'good'} />
      </div>

      {/* audio controls (its own window) + worm anchor */}
      <div className="flex items-center gap-2 px-3 py-2 border-t border-[var(--k-border)]">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className={cn(
            'inline-flex items-center justify-center h-7 w-7 rounded border shrink-0 transition-colors',
            muted
              ? 'border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171]'
              : 'border-[var(--k-border)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:text-[var(--k-text)]',
          )}
          aria-label={muted ? 'unmute perry' : 'mute perry'}
          aria-pressed={muted}
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" aria-hidden /> : <Volume2 className="h-3.5 w-3.5" aria-hidden />}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          onChange={(e) => {
            const v = Number(e.target.value) / 100
            setVolume(v)
            if (muted && v > 0) setMuted(false)
          }}
          className="flex-1 min-w-[80px] accent-cyan-400 cursor-pointer"
          aria-label="perry volume"
        />
        <span className="font-mono text-[8.5px] text-[var(--k-faint)] shrink-0 w-9 text-right">{Math.round((muted ? 0 : volume) * 100)}%</span>
        <div className="hidden sm:flex flex-col items-end shrink-0 ml-1">
          <span className="font-mono text-[8px] text-[var(--k-faint)]">WORM</span>
          <span className="font-mono text-[9px] font-semibold text-[#34d399]">{wormHead ? shortHash(wormHead, 8) : '0x…'}</span>
        </div>
      </div>

      {/* hidden audio element driven by the Web Audio graph */}
      <audio ref={audioRef} onEnded={handleEnded} onPause={handleEnded} preload="auto" className="hidden" aria-hidden />
    </section>
  )
}

// ── Vital pill ───────────────────────────────────────────────────────────────
function Vital({ label, value, unit, tone }: { label: string; value: string | number; unit: string; tone: 'good' | 'warn' }) {
  return (
    <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.06em] uppercase">
      <span className={cn('h-1.5 w-1.5 rounded-full', tone === 'warn' ? 'bg-[#fbbf24] shadow-[0_0_5px_#fbbf24]' : 'bg-[#34d399] shadow-[0_0_5px_#34d399]')} aria-hidden />
      <span className="text-[var(--k-faint)]">{label}</span>
      <b className="text-[var(--k-text)] font-semibold tracking-normal text-[10px]">{value}</b>
      {unit && <span className="text-[var(--k-faint)] normal-case text-[8px]">{unit}</span>}
    </div>
  )
}
