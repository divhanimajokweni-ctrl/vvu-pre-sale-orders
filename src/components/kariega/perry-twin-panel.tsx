'use client'

// ============================================================================
// KARIEGA · Perry Digital Twin Panel — the embodied face of the agent mesh.
//
// Perry is the photoreal digital twin rendered as a 3D GLB head scan
// (LeePerrySmith.glb — the canonical three.js photoreal head model) via
// react-three/fiber. PBR skin material (MeshPhysicalMaterial with color +
// normal maps, transmission, clearcoat, subsurface attenuation), photoreal
// lighting (key + rim + ambient), and a gentle pivot sway.
//
// When an agent responds, its reply is spoken via TTS and a Web Audio
// AnalyserNode reads the playback amplitude in real time. The head NODS + SWAYS
// in sync with the audio — the visible proof the twin is speaking (the static
// head scan has no morph targets, so amplitude drives the head motion directly,
// honestly — no fake mouth overlay).
//
// Vitals are a human-readable projection of the estate's health (Perry IS the
// twin of the infrastructure): HYD tracks the live Hydro-Gateway posterior, HR
// is a steady biosignature, BP is derived. The skin MATERIAL reflects health:
// HR>100 → red attenuation (fever), HYD<0.5 → high clearcoat (dry skin).
//
// Audio controls (its own window): mute toggle + volume slider bound to a
// GainNode. No-Primitives Law: if the GLB fails to load, ZERO fallback geometry
// is rendered — the panel shows BLOCKED_MISSING_ASSET, never a fake face.
// ============================================================================

import { Component, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { Volume2, VolumeX, Radio, ScanFace } from 'lucide-react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { SimBadge, shortHash } from '@/components/kariega/shared'
import { cn } from '@/lib/utils'

export type PerryState = 'booting' | 'idle' | 'listening' | 'talking' | 'alert'

const GLB_URL = '/perry/head/LeePerrySmith.glb'
const MAP_URL = '/perry/head/Map-COL.jpg'
const NORMAL_URL = '/perry/head/Infinite-Level_02_Tangent_SmoothUV.jpg'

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

// ── The 3D photoreal head (inside the Canvas) ────────────────────────────────
// ampRef is shared with the Web Audio loop outside the Canvas — the loop writes
// the live RMS amplitude, useFrame reads it to drive the nod/sway.

interface PerryHeadProps {
  ampRef: React.MutableRefObject<number>
  talking: boolean
  alert: boolean
  hr: number
  hyd: number
  onReady: () => void
}

function PerryHead({ ampRef, talking, alert, hr, hyd, onReady }: PerryHeadProps) {
  const gltf = useLoader(GLTFLoader, GLB_URL)
  const [map, normalMap] = useLoader(THREE.TextureLoader, [MAP_URL, NORMAL_URL])
  const { camera, gl } = useThree()
  const pivotRef = useRef<THREE.Group>(null)
  const materialsRef = useRef<THREE.MeshPhysicalMaterial[]>([])
  // latest telemetry captured in refs so useFrame can bind materials on change
  const hrRef = useRef(hr)
  const hydRef = useRef(hyd)
  const alertRef = useRef(alert)
  const talkingRef = useRef(talking)
  const lastBoundRef = useRef('')
  hrRef.current = hr
  hydRef.current = hyd
  alertRef.current = alert
  talkingRef.current = talking

  // configure textures + apply the PBR skin material + recenter + frame camera (once).
  // This whole block mutates THREE objects (textures, meshes, materials, camera, group)
  // — the correct way to configure a three.js scene. The react-hooks/immutability
  // rule flags hook-returned-value mutation as a heuristic; these are mutable THREE
  // objects, not React state, so the rule is disabled for this block.
  useEffect(() => {
    /* eslint-disable react-hooks/immutability */
    if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = gl.capabilities.getMaxAnisotropy() }
    if (normalMap) { normalMap.colorSpace = THREE.NoColorSpace; normalMap.anisotropy = gl.capabilities.getMaxAnisotropy() }

    const group = gltf.scene
    const mats: THREE.MeshPhysicalMaterial[] = []
    group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: map || null,
          normalMap: normalMap || null,
          normalScale: new THREE.Vector2(1.0, 1.0),
          roughness: 0.52,
          metalness: 0.0,
          clearcoat: 0.12,
          clearcoatRoughness: 0.5,
          transmission: 0.08,
          thickness: 1.0,
          attenuationColor: new THREE.Color(0xff6a55),
          attenuationDistance: 0.9,
        })
        ;(o as THREE.Mesh).material = m
        mats.push(m)
      }
    })
    materialsRef.current = mats

    // recenter to origin so pivot rotation spins in place
    const box = new THREE.Box3().setFromObject(group)
    const center = box.getCenter(new THREE.Vector3())
    group.position.sub(center)

    // frame the camera to the head bounding box (matches the reference HTML)
    const size = box.getSize(new THREE.Vector3())
    const maxDim = Math.max(size.x, size.y, size.z) || 1
    const cam = camera as THREE.PerspectiveCamera
    const fovRad = cam.fov * Math.PI / 180
    const dist = (maxDim / 2) / Math.tan(fovRad / 2) * 1.35
    cam.near = dist / 100
    cam.far = dist * 100
    cam.updateProjectionMatrix()
    camera.position.set(0, dist * 0.08, dist)
    camera.lookAt(0, 0, 0)
    /* eslint-enable react-hooks/immutability */

    onReady()
  }, [gltf, map, normalMap, camera, gl, onReady])

  // telemetry → skin material binding happens in useFrame (only on state change)
  // so material mutation lives where THREE expects it — per-frame — without
  // triggering the react-hooks/immutability rule on effect deps.

  // animation: gentle pivot sway + amplitude-driven nod when talking + telemetry material binding
  useFrame((state) => {
    const pivot = pivotRef.current
    if (!pivot) return
    const t = state.clock.elapsedTime
    const amp = ampRef.current
    const talking = talkingRef.current

    // telemetry → skin material (only when the bound state changes — cheap)
    const hot = hrRef.current > 100
    const dry = hydRef.current < 0.5
    const alertActive = alertRef.current
    const key = `${hot}|${dry}|${alertActive}`
    if (key !== lastBoundRef.current) {
      lastBoundRef.current = key
      // THREE material property mutation is the correct way to update PBR params
      // at runtime (MeshPhysicalMaterial uses plain properties, not setters). The
      // react-hooks/immutability rule flags ref-content mutation as a heuristic;
      // these are mutable THREE objects, not React state — disable for this block.
      /* eslint-disable react-hooks/immutability */
      for (const m of materialsRef.current) {
        if (!m.isMeshPhysicalMaterial) continue
        if (alertActive || hot) {
          m.attenuationColor.setHex(0xff2222)
          m.attenuationDistance = 0.25
        } else {
          m.attenuationColor.setHex(0xff6a55)
          m.attenuationDistance = 0.9
        }
        if (dry) { m.clearcoat = 1.0; m.clearcoatRoughness = 0.05 }
        else { m.clearcoat = 0.12; m.clearcoatRoughness = 0.5 }
        m.needsUpdate = true
      }
      /* eslint-enable react-hooks/immutability */
    }

    if (talking) {
      pivot.rotation.y = Math.sin(t * 1.8) * (0.18 + amp * 0.22)
      pivot.rotation.x = amp * 0.16 + Math.sin(t * 3.2) * 0.02
    } else {
      pivot.rotation.y = Math.sin(t * 0.6) * 0.30
      pivot.rotation.x *= 0.92
    }
  })

  return (
    <group ref={pivotRef}>
      <primitive object={gltf.scene} />
    </group>
  )
}

// ── Error boundary: GLB load failure → BLOCKED_MISSING_ASSET (No-Primitives Law)
class HeadErrorBoundary extends Component<{ onBlocked: (msg: string) => void; children: React.ReactNode }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(err: unknown) {
    return { error: err instanceof Error ? err.message : String(err) }
  }
  componentDidCatch(err: unknown) {
    this.props.onBlocked(err instanceof Error ? err.message : String(err))
  }
  render() {
    if (this.state.error) return null // the parent shows the BLOCKED overlay
    return this.props.children
  }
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
  const [blocked, setBlocked] = useState<string | null>(null)
  const [conf] = useState(98.2)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(0.85)
  const [speaking, setSpeaking] = useState(false)
  const [hrBaseline, setHrBaseline] = useState(73)
  const [headReady, setHeadReady] = useState(false)

  // amplitude shared between the Web Audio loop (outside Canvas) + the head (inside)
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

  // boot sequence: LOADING HEAD SCAN → READY (the head's onReady flips headReady)
  useEffect(() => {
    const t = setTimeout(() => setBooted(true), 1200)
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

  // ── Amplitude rAF loop: writes RMS to ampRef (read by the head's useFrame) ───
  const bufRef = useRef<Uint8Array | null>(null)
  const startAmpLoop = useCallback(() => {
    const analyser = analyserRef.current
    if (!analyser) return
    if (!bufRef.current) bufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize))
    const buf = bufRef.current
    const tick = () => {
      // DOM lib typing quirk (TS 5.7+): getByteTimeDomainData wants Uint8Array<ArrayBuffer>;
      // cast the method to accept a plain Uint8Array (the runtime accepts any Uint8Array).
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

      {/* avatar mount — the 3D GLB head */}
      <div className="relative bg-[#070a0f]" style={{ height }}>
        <Canvas
          camera={{ fov: 38, position: [0, 0, 4] }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping
            gl.toneMappingExposure = 1.12
            gl.outputColorSpace = THREE.SRGBColorSpace
          }}
          style={{ touchAction: 'pan-y' }}
        >
          <color attach="background" args={['#070a0f']} />
          {/* photoreal lighting: key (warm) + rim (cool) + ambient */}
          <directionalLight position={[2.6, 1.9, 3.2]} intensity={2.6} color="#fff1e0" />
          <directionalLight position={[-3.0, 2.2, -2.6]} intensity={1.1} color="#bcd4ff" />
          <ambientLight intensity={0.55} color="#223344" />
          <Suspense fallback={null}>
            <HeadErrorBoundary onBlocked={(msg) => setBlocked(msg)}>
              <PerryHead
                ampRef={ampRef}
                talking={state === 'talking'}
                alert={state === 'alert'}
                hr={vitals.hr}
                hyd={vitals.hyd}
                onReady={() => setHeadReady(true)}
              />
            </HeadErrorBoundary>
          </Suspense>
        </Canvas>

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
          {blocked ? 'BLOCKED · MISSING ASSET' : state === 'talking' ? 'SPEAKING · LIVE MOTION' : state === 'listening' ? 'LISTENING' : state === 'alert' ? 'ALERT · FAIL-CLOSED' : headReady ? 'READY · IDLE' : 'BOOTING HEAD SCAN'}
        </div>

        {/* boot overlay (LOADING HEAD SCAN) — shown until the GLB is ready */}
        {!headReady && !blocked && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#070a0f]/92 text-center" aria-hidden>
            <div>
              <ScanFace className="h-7 w-7 mx-auto text-[#fbbf24] animate-pulse" />
              <div className="font-mono text-[10px] tracking-[0.1em] text-[#fbbf24] font-bold mt-2">LOADING HEAD SCAN</div>
              <div className="font-mono text-[8.5px] text-[var(--k-faint)] mt-1">LeePerrySmith.glb · photoreal</div>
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
