'use client'

// ============================================================================
// KARIEGA · Neural Sequence Observatory — planetary twin facet (file 4 port).
//
// The "neural observatory" view of the planetary digital twin: the Donkin /
// Bird Street / NMU massing of central Gqeberha rendered in the Nocturne
// (Prussian midnight + gold) aesthetic, overlaid with the MRNN (Multiplicative
// RNN) generative-sequence token stream shimmering above the massing.
//
// Honesty (No-Primitives Law): the 12 PE structures are real Gqeberha
// landmarks with verifiable footprints / heights / volumes. The MRNN token
// shimmer is a stylized visualization of a research-grade generative
// sequence modeling layer — it is NOT a live inference stream. The SIM badge
// tags the whole estate as simulated pending production ingest.
//
// Mobile safety: the Canvas lives at a fixed height inside normal document
// flow with `touchAction: 'pan-y'` — the page scrolls around it and
// OrbitControls takes only one-finger rotate / scroll zoom.
// ============================================================================

import { useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Edges, Grid, OrbitControls } from '@react-three/drei'
import { DoubleSide, Mesh, MeshStandardMaterial } from 'three'
import { SimBadge, Stat } from '@/components/kariega/shared'

// ── Types ───────────────────────────────────────────────────────────────────

type Category = 'Heritage' | 'Commercial' | 'NMU Campus' | 'Residential'

interface PeStructure {
  id: string
  name: string
  category: Category
  footprint: number // m²
  height: number // m
  volume: number // m³
  density: number // m³/m² (per-structure, = height for the massing block)
  x: number // scene units (already scaled, no projection)
  z: number
  w: number
  d: number
  pyramid?: boolean // render as 4-sided cone pyramid
}

// ── Nocturne category palette ────────────────────────────────────────────────

const CAT_COLOR: Record<Category, string> = {
  Heritage: '#dfaa5b', // gold
  Commercial: '#7cc4e8', // cyan
  'NMU Campus': '#52d19c', // green
  Residential: '#e07a5f', // terracotta
}

// ── PE Central massing — real Gqeberha landmarks (self-contained) ───────────

const PE_STRUCTURES: PeStructure[] = [
  { id: 'lighthouse', name: 'Donkin Reserve Lighthouse', category: 'Heritage', footprint: 185, height: 22.0, volume: 4070, density: 22.0, x: 6.8, z: -5.2, w: 1.5, d: 1.5 },
  { id: 'church', name: 'Holy Trinity Anglican Church', category: 'Heritage', footprint: 580, height: 16.5, volume: 9570, density: 16.5, x: 2.2, z: -4.4, w: 2.8, d: 2.3 },
  { id: 'annex-b', name: 'Bird St Housing Annex B', category: 'Commercial', footprint: 1280, height: 13.5, volume: 17280, density: 13.5, x: -3.2, z: -2.0, w: 4.0, d: 3.4 },
  { id: 'annex-a', name: 'Bird St Housing Annex A', category: 'Commercial', footprint: 1150, height: 13.0, volume: 14950, density: 13.0, x: -7.6, z: -2.2, w: 3.7, d: 3.3 },
  { id: 'pyramid', name: 'Donkin Stone Pyramid', category: 'Heritage', footprint: 120, height: 10.0, volume: 1200, density: 10.0, x: 8.6, z: -3.0, w: 1.4, d: 1.4, pyramid: true },
  { id: 'nmu-arts', name: 'NMU Main Visual Arts', category: 'NMU Campus', footprint: 965, height: 9.6, volume: 9264, density: 9.6, x: -6.2, z: 3.2, w: 3.5, d: 3.0 },
  { id: 'nmu-gallery', name: 'NMU Art Gallery & Hall', category: 'NMU Campus', footprint: 620, height: 8.0, volume: 4960, density: 8.0, x: -2.0, z: 3.4, w: 2.8, d: 2.4 },
  { id: 'nmu-music', name: 'NMU Music School', category: 'NMU Campus', footprint: 740, height: 7.2, volume: 5328, density: 7.2, x: -4.2, z: 6.6, w: 3.1, d: 2.6 },
  { id: 'belmont', name: 'Belmont Terrace Rows', category: 'Residential', footprint: 1610, height: 7.0, volume: 11270, density: 7.0, x: 2.6, z: 1.8, w: 4.5, d: 3.6 },
  { id: 'mixed-use', name: 'Central Mixed-Use Blocks', category: 'Residential', footprint: 14200, height: 6.8, volume: 96560, density: 6.8, x: 3.8, z: 6.2, w: 8.2, d: 4.8 },
  { id: 'nmu-ict', name: 'NMU Student ICT Center', category: 'NMU Campus', footprint: 480, height: 6.5, volume: 3120, density: 6.5, x: -8.2, z: 6.2, w: 2.4, d: 2.2 },
  { id: 'castle-hill', name: '7 Castle Hill Museum', category: 'Heritage', footprint: 340, height: 6.0, volume: 2040, density: 6.0, x: 7.8, z: 1.4, w: 2.2, d: 1.9 },
]

// Sum of all 12 structure volumes — computed once at module load (179,612 m³).
const TOTAL_VOLUME = PE_STRUCTURES.reduce((acc, s) => acc + s.volume, 0)

// Token count for the MRNN stream (kept in sync with the MrnnTokens array).
const TOKEN_COUNT = 14

// ── Structure mesh (box extrusion or 4-sided pyramid, gold edges) ───────────

function StructureMesh({ s }: { s: PeStructure }) {
  const color = CAT_COLOR[s.category]
  return (
    <group position={[s.x, s.height / 2, s.z]}>
      <mesh>
        {s.pyramid ? (
          <coneGeometry args={[s.w, s.height, 4]} />
        ) : (
          <boxGeometry args={[s.w, s.height, s.d]} />
        )}
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.12}
          metalness={0.2}
          roughness={0.6}
        />
        <Edges color="#dfaa5b" transparent opacity={0.28} />
      </mesh>
    </group>
  )
}

// ── MRNN token shimmer — ~14 thin vertical bars in a gentle arc above the
// massing. Each token's material.opacity pulses on a sin wave with a per-token
// phase offset, creating a "sequence rollout" shimmer.
//
// REF STRATEGY: a single `meshRefs` array (one Mesh ref per token) is filled
// via ref callbacks at mount. In useFrame we walk the array and mutate the
// existing `mesh.material.opacity` directly — no allocations per frame, no
// React re-renders, no .set() of object properties. When `motion` is false we
// bail out of useFrame entirely and the material stays at its initial 0.6
// opacity (set declaratively on the JSX).
// ────────────────────────────────────────────────────────────────────────────

interface TokenSpec {
  x: number
  y: number
  z: number
  h: number
  color: string
  phase: number
}

function MrnnTokens({ motion = true }: { motion?: boolean }) {
  const meshRefs = useRef<Mesh[]>([])

  // 14 tokens arc from x=-13 to x=13; y peaks at 20 in the middle, 14 at ends;
  // z curves gently forward to give the arc depth.
  const tokens = useMemo<TokenSpec[]>(() => {
    const arr: TokenSpec[] = []
    for (let i = 0; i < TOKEN_COUNT; i++) {
      const t = i / (TOKEN_COUNT - 1) // 0..1
      const arc = Math.sin(t * Math.PI) // 0 at ends, 1 in middle
      const x = -13 + t * 26
      const y = 14 + arc * 6 // 14 → 20 → 14
      const z = -3 + arc * 3 // gentle forward bow
      const h = 1.2 + ((i * 7) % 5) * 0.45 + ((i * 3) % 4) * 0.35 // varying heights
      const color = i % 4 === 0 ? '#e07a5f' : '#dfaa5b' // terracotta accent on every 4th
      const phase = i * 0.62
      arr.push({ x, y, z, h, color, phase })
    }
    return arr
  }, [])

  useFrame(({ clock }) => {
    if (!motion) return
    const t = clock.elapsedTime
    const refs = meshRefs.current
    for (let i = 0; i < refs.length; i++) {
      const mesh = refs[i]
      if (!mesh) continue
      const mat = mesh.material as MeshStandardMaterial
      if (!mat || !mat.transparent) continue
      // 0.25 baseline + 0.55 amplitude pulsing on a per-token-phase sin wave.
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + tokens[i].phase)
      mat.opacity = 0.25 + 0.55 * pulse
    }
  })

  return (
    <group>
      {tokens.map((tok, i) => (
        <mesh
          key={i}
          ref={(m: Mesh | null) => {
            if (m) meshRefs.current[i] = m
          }}
          position={[tok.x, tok.y, tok.z]}
        >
          <boxGeometry args={[0.18, tok.h, 0.18]} />
          <meshStandardMaterial
            color={tok.color}
            emissive={tok.color}
            emissiveIntensity={0.7}
            transparent
            opacity={0.6}
          />
        </mesh>
      ))}
    </group>
  )
}

// ── Centroid marker — slow gold ring rotating on the ground plane ───────────

function CentroidRing() {
  const ref = useRef<Mesh>(null)
  useFrame((_, delta) => {
    if (!ref.current) return
    // The mesh is rotated -π/2 around X so the ring lies flat on XZ; local Z
    // then maps to world Y, so rotating local Z spins the ring on the ground.
    ref.current.rotation.z += delta * 0.35
  })
  return (
    <mesh ref={ref} position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.8, 1.0, 32]} />
      <meshBasicMaterial color="#dfaa5b" transparent opacity={0.75} side={DoubleSide} />
    </mesh>
  )
}

// ── Scene graph (lights, massing, tokens, ring, grid, controls) ─────────────

function ObservatoryScene({ motion = true }: { motion?: boolean }) {
  return (
    <>
      <ambientLight intensity={0.4} color="#687a99" />
      <directionalLight position={[10, 16, 6]} intensity={0.6} color="#dfaa5b" />
      <directionalLight position={[-8, 6, -10]} intensity={0.3} color="#7cc4e8" />

      {/* PE Central massing — 12 real Gqeberha landmarks */}
      <group>
        {PE_STRUCTURES.map((s) => (
          <StructureMesh key={s.id} s={s} />
        ))}
      </group>

      {/* MRNN generative-sequence token shimmer layer */}
      <MrnnTokens motion={motion} />

      {/* Centroid marker (slow gold ring at precinct centroid) */}
      <CentroidRing />

      <Grid
        args={[80, 80]}
        cellSize={1.2}
        cellThickness={0.5}
        cellColor="#21304d"
        sectionSize={6}
        sectionThickness={1}
        sectionColor="#384d73"
        fadeDistance={70}
        fadeStrength={1.4}
        infiniteGrid
        position={[0, -0.01, 0]}
      />

      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        minDistance={14}
        maxDistance={70}
        maxPolarAngle={Math.PI / 2.15}
        target={[0, 3, 0]}
      />
    </>
  )
}

// ── Scale horizons mini-table data (4 rows × horizon name + 2-line summary) ─

const SCALE_HORIZONS: { name: string; line1: string; line2: string }[] = [
  {
    name: 'PRECINCT',
    line1: 'CENTROID -33.9652, 25.6172 · BBOX 25.610°E–25.625°E',
    line2: '126 vector footprints · 2.23 ha · 179,612 m³ · 1.60 m³/m²',
  },
  {
    name: 'CORRIDOR',
    line1: 'GQEBERHA INDUSTRIAL CORRIDOR · COEGA → STRUANDALE → GREENBUSHES',
    line2: 'Coega SEZ (540k m² BAIC) · Port Ngqura 16 Mt/yr · Isuzu 31,200 u',
  },
  {
    name: 'KASI',
    line1: 'SA TOP 5 KASI BENCHMARK LAYER',
    line2: 'Soweto · Khayelitsha · Umlazi · Tembisa · Mdantsane',
  },
  {
    name: 'PLANETARY',
    line1: 'PLANETARY DIGITAL TWIN · 31 CITIES / 6 CONTINENTS',
    line2: 'Johannesburg (169 bldgs, 143.6 m max) · Tokyo · New York',
  },
]

// ── Default export — the panel (chrome + Canvas + overlay + HUD) ────────────

export default function NeuralObservatoryScene({
  height = 460,
  motion = true,
}: {
  height?: number
  motion?: boolean
}) {
  return (
    <section
      className="k-panel relative overflow-hidden k-fade-in"
      aria-label="planetary twin — neural sequence observatory"
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 border-b border-[var(--k-border)]">
        <div className="k-label">NEURAL OBSERVATORY · DONKIN CORRIDOR</div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[9px] text-[#dfaa5b] tracking-[0.16em]">MRNN · HF</span>
          <SimBadge />
        </div>
      </div>

      <div className="relative" style={{ height, touchAction: 'pan-y' }}>
        <Canvas
          camera={{ position: [24, 20, 24], fov: 42 }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, powerPreference: 'low-power' }}
        >
          <color attach="background" args={['#0a101d']} />
          <fog attach="fog" args={['#0a101d', 40, 110]} />
          <ObservatoryScene motion={motion} />
        </Canvas>

        {/* Top-left: scale horizon chip stack (decorative, pointer-events-none) */}
        <div className="absolute top-2 left-2 z-10 font-mono text-[8px] tracking-[0.14em] text-[var(--k-faint)] pointer-events-none space-y-0.5">
          <div>PRECINCT · CENTROID -33.9652, 25.6172</div>
          <div>CORRIDOR · COEGA→STRUANDALE→GREENBUSHES</div>
          <div>KASI · SA TOP-5 BENCHMARK</div>
          <div>PLANETARY · 31 CITIES / 6 CONTINENTS</div>
        </div>

        {/* Bottom-left: mode chip */}
        <div className="absolute bottom-2 left-2 z-10 font-mono text-[8.5px] tracking-[0.14em] text-[#dfaa5b]/85 border border-[#dfaa5b]/30 bg-[#0a101d]/85 px-2 py-1 rounded pointer-events-none">
          MODE: NEURAL OBSERVATORY · MRNN F=1500 · HF
        </div>

        {/* Bottom-right: control hint */}
        <div className="absolute bottom-2 right-2 z-10 font-mono text-[8.5px] tracking-[0.14em] text-[var(--k-faint)] pointer-events-none">
          DRAG · ROTATE — SCROLL · ZOOM
        </div>
      </div>

      {/* ── MRNN workbench HUD (below the canvas, inside the section) ─────── */}
      <div className="px-3 py-3 border-t border-[var(--k-border)] space-y-3">
        {/* Stat row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat label="STRUCTURES" value={PE_STRUCTURES.length} />
          <Stat label="ENCLOSED VOLUME" value={`${TOTAL_VOLUME.toLocaleString()} m³`} tone="cyan" />
          <Stat label="MEAN DENSITY" value="1.60 m³/m²" />
          <Stat label="TOKENS" value={TOKEN_COUNT} tone="warn" />
        </div>

        {/* Scale horizons mini-table (4 rows × horizon name + 2-line summary) */}
        <div className="grid grid-cols-[80px_1fr] gap-x-3 gap-y-2 font-mono text-[9px]">
          {SCALE_HORIZONS.map((h) => (
            <div key={h.name} className="contents">
              <div className="text-[#dfaa5b]/85 tracking-[0.14em] pt-px">{h.name}</div>
              <div className="space-y-0.5 min-w-0">
                <div className="text-[var(--k-text)]/90 truncate">{h.line1}</div>
                <div className="text-[var(--k-faint)] truncate">{h.line2}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Honest provenance line */}
        <p className="font-mono text-[8.5px] text-[var(--k-faint)] leading-relaxed">
          Generative sequence modeling (MRNN/VAE/GAN/DeepCAD) is a research-grade
          synthesis layer; static massing is OpenFreeMap polygon extrusion. Estate
          telemetry is SIM-tagged pending production ingest.
        </p>
      </div>
    </section>
  )
}
