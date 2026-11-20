'use client'

// ============================================================================
// KARIEGA · Perry Digital Twin Panel — the embodied face of the agent mesh.
//
// Perry is the photoreal digital twin (Lee Perry Smith head scan). When an
// agent responds in the chat, its reply is spoken aloud via TTS and Perry
// lip-syncs: a Web Audio AnalyserNode reads the playback amplitude in real
// time and drives the mouth-region overlay, so the motion is SYNCHRONIZED to
// the actual audio — the visible proof that the twin is speaking, not faked.
//
// Vitals are a human-readable projection of the estate's health (Perry IS the
// twin of the infrastructure): HYD tracks the live Hydro-Gateway posterior
// (a leak raises Perry's hydro stress), HR is a steady biosignature, BP is
// derived. SIM-tagged until production ingest (No-Primitives Law).
//
// Audio controls (its own window): mute toggle + volume slider bound to a
// GainNode. The AudioContext is created lazily on first playback (user-gesture
// safe per browser autoplay policy) and reused across utterances.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX, Radio, ScanFace } from 'lucide-react'
import { SimBadge, shortHash } from '@/components/kariega/shared'
import { cn } from '@/lib/utils'

export type PerryState = 'booting' | 'idle' | 'listening' | 'talking' | 'alert'

interface PerryTwinPanelProps {
  /** When set (a blob URL), the panel loads + plays it, Perry lip-syncs. */
  audioUrl?: string | null
  /** Override the expression state (e.g. 'listening' while awaiting the reply). */
  expression?: PerryState
  /** A live fail-closed/leak event flips Perry to alert (red). */
  alert?: boolean
  /** Live Hydro-Gateway posterior (0-1) — drives the HYD vital + BP. */
  hydroPosterior?: number | null
  /** Latest WORM head hash (the twin-worm ticker). */
  wormHead?: string
  /** Fired when playback ends (the chat returns Perry to idle). */
  onSpeakingChange?: (speaking: boolean) => void
  /** Fixed height of the avatar mount (px). */
  height?: number
}

// ── Vitals helpers ───────────────────────────────────────────────────────────
// HYD = live hydro posterior (the infrastructure's leak state is Perry's
// hydro stress). HR = steady biosignature (~73, SIM). BP derived from HYD.
function deriveVitals(hydroPosterior: number | null, hrBaseline: number) {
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
  const [booted, setBooted] = useState(false)
  const [conf] = useState(98.2)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(0.85)
  const [speaking, setSpeaking] = useState(false)
  // HR baseline drifts subtly (SIM biosignature) — a gentle ±2 walk.
  const [hrBaseline, setHrBaseline] = useState(73)

  const audioRef = useRef<HTMLAudioElement>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const gainRef = useRef<GainNode | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const rafRef = useRef<number | null>(null)
  const mouthRef = useRef<HTMLDivElement>(null)
  const srcNodeRef = useRef<MediaElementAudioSourceNode | null>(null)
  const lastUrlRef = useRef<string | null>(null)
  const onSpeakingChangeRef = useRef(onSpeakingChange)
  useEffect(() => {
    onSpeakingChangeRef.current = onSpeakingChange
  }, [onSpeakingChange])

  // boot sequence: LOADING HEAD SCAN → READY (after ~1.6s)
  useEffect(() => {
    const t = setTimeout(() => setBooted(true), 1600)
    return () => clearTimeout(t)
  }, [])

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

  // ── Lip-sync rAF loop ───────────────────────────────────────────────────────
  // Reads the analyser's time-domain RMS amplitude and scales the mouth overlay
  // height. Zero allocations per frame (reuses the same Uint8Array buffer).
  const bufRef = useRef<Uint8Array | null>(null)
  const startLipSync = useCallback(() => {
    const analyser = analyserRef.current
    const mouth = mouthRef.current
    if (!analyser || !mouth) return
    if (!bufRef.current) bufRef.current = new Uint8Array(analyser.fftSize)
    const buf = bufRef.current
    const tick = () => {
      analyser.getByteTimeDomainData(buf)
      // RMS of centered signal (128 = silence)
      let sum = 0
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / buf.length)
      // map 0..~0.3 rms → 0.18..1.0 mouth scale (talking mouth opens)
      const scale = 0.18 + Math.min(1, rms / 0.3) * 0.82
      mouth.style.transform = `scaleY(${scale.toFixed(3)})`
      mouth.style.opacity = (0.35 + scale * 0.5).toFixed(3)
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [])

  const stopLipSync = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    const mouth = mouthRef.current
    if (mouth) {
      mouth.style.transform = 'scaleY(0.18)'
      mouth.style.opacity = '0.3'
    }
  }, [])

  // ── React to a new audioUrl: load, ensure graph, play, lip-sync ─────────────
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
        startLipSync()
      } catch {
        // autoplay blocked or load failed — fail honest: stay idle
        setSpeaking(false)
        onSpeakingChangeRef.current?.(false)
      }
    })()
  }, [audioUrl, ensureGraph, startLipSync])

  // ── mute / volume → gain node ───────────────────────────────────────────────
  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = muted ? 0 : volume
  }, [muted, volume])

  // cleanup
  useEffect(() => {
    return () => {
      stopLipSync()
      void audioCtxRef.current?.close().catch(() => undefined)
    }
  }, [stopLipSync])

  const handleEnded = useCallback(() => {
    setSpeaking(false)
    onSpeakingChangeRef.current?.(false)
    stopLipSync()
  }, [stopLipSync])

  // ── resolved expression ─────────────────────────────────────────────────────
  const state: PerryState = alert
    ? 'alert'
    : speaking
      ? 'talking'
      : (expression ?? (booted ? 'idle' : 'booting'))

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

      {/* avatar mount */}
      <div className="relative bg-[#070a0f]" style={{ height }}>
        {/* the photoreal head scan (Lee Perry Smith) */}
        <img
          src="/perry/lee-perry.jpg"
          alt="Perry — photoreal digital twin head scan (Lee Perry Smith)"
          className={cn(
            'absolute inset-0 h-full w-full object-cover transition-[filter,transform] duration-300 select-none',
            state === 'alert' ? 'grayscale-[0.3] contrast-110' : '',
          )}
          draggable={false}
        />

        {/* talking glow border */}
        <div
          className={cn(
            'pointer-events-none absolute inset-0 transition-opacity duration-300',
            state === 'talking' ? 'opacity-100' : 'opacity-0',
          )}
          style={{ boxShadow: 'inset 0 0 0 2px rgba(34,211,238,0.55), inset 0 0 60px rgba(34,211,238,0.18)' }}
          aria-hidden
        />
        {state === 'alert' && (
          <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 0 2px rgba(239,68,68,0.6), inset 0 0 70px rgba(239,68,68,0.22)' }} aria-hidden />
        )}

        {/* mouth-region lip-sync overlay — amplitude-driven, the proof Perry speaks */}
        <div className="pointer-events-none absolute left-1/2 top-[68%] -translate-x-1/2" aria-hidden>
          <div
            ref={mouthRef}
            className="rounded-[40%] bg-[#0a0d13]/70"
            style={{ width: '26%', height: '14px', transform: 'scaleY(0.18)', opacity: 0.3, transition: 'none', boxShadow: '0 0 12px rgba(34,211,238,0.25)' }}
          />
        </div>

        {/* state badge (bottom-left) */}
        <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-1.5 font-mono text-[8.5px] tracking-[0.12em] text-[#67e8f9]/85 border border-cyan-500/30 bg-[#04121c]/85 px-2 py-1 rounded">
          <Radio className="h-3 w-3" aria-hidden />
          {state === 'booting' ? 'BOOTING HEAD SCAN' : state === 'talking' ? 'SPEAKING · LIVE LIP-SYNC' : state === 'listening' ? 'LISTENING' : state === 'alert' ? 'ALERT · FAIL-CLOSED' : 'READY · IDLE'}
        </div>

        {/* boot overlay (LOADING HEAD SCAN) */}
        {!booted && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#070a0f]/92 text-center" aria-hidden>
            <div>
              <ScanFace className="h-7 w-7 mx-auto text-[#fbbf24] animate-pulse" />
              <div className="font-mono text-[10px] tracking-[0.1em] text-[#fbbf24] font-bold mt-2">LOADING HEAD SCAN</div>
              <div className="font-mono text-[8.5px] text-[var(--k-faint)] mt-1">LeePerrySmith.glb · photoreal</div>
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
      <audio
        ref={audioRef}
        onEnded={handleEnded}
        onPause={handleEnded}
        preload="auto"
        className="hidden"
        aria-hidden
      />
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

// small helper on the vitals object (kept here to avoid cluttering deriveVitals)
// (BP warn predicate is a plain field on the deriveVitals return — see sysHigh above)
