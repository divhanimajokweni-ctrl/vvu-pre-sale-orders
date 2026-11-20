'use client'

// ============================================================================
// KARIEGA · Hydro-Basin Scene — the Struandale 50-Year Retention Basin as the
// hero of a focused WebGL view, tying the spatial twin into the Hydro-Gateway
// engine (live acoustic / pressure / posterior / fusion readout).
//
// HONESTY (Constitution Rule 2): the basin's design stage (2.37 m), capacity
// (83,106 m³), area (3.51 ha / 35,066 m²) and runoff coefficient (0.15) are
// the audited values from src/lib/twin/data.ts (str-basin). The basin RADIUS
// in the scene is scaled down from the faithful footprint (215×163.1 m →
// ~47 scene units at 4 m/unit) to ~18 units so the basin fits the camera
// frustum — the DATA layer keeps the faithful dimensions; this is a rendering
// composition, disclosed by the SimBadge and overlay chips.
//
// The telemetry readout panel (top-left) shows live acoustic dB / pressure
// kPa / posterior / fusion score when provided. If mode === 'LIVE' and a
// value is missing, the panel renders the honest "SENSOR_ABSENT" amber tag
// (No-Primitives Law — never fabricate a reading).
//
// MOBILE SAFETY: fixed-height canvas in normal document flow, touchAction
// pan-y on the wrapper — one-finger drag rotates, the page scrolls around it.
// ============================================================================

import { useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Edges, Grid, OrbitControls } from '@react-three/drei'
import { Group as ThreeGroup, MeshStandardMaterial } from 'three'
import { SimBadge, StateChip, Stat } from '@/components/kariega/shared'
import {
  PRECINCTS,
  SPATIAL_FEATURES,
  M_PER_UNIT,
  projectLatLon,
  type SpatialFeature,
} from '@/lib/twin/data'

// ── Constants ────────────────────────────────────────────────────────────────

const BASIN_RADIUS = 18 // scene units (scaled from faithful ~47 for frustum fit)
const BASIN_DEPTH = 1.2 // exaggerated from faithful 2.37 m / 4 = 0.59 so the pond reads
const BASIN_ROT = 0.18 // faithful rot of str-basin
const INDUSTRIAL_COLOR = '#f08c70'
const BUILDING_RING_R = 26 // industrial buildings sit on a ring just outside the rim
const BUILDING_SIZE_SCALE = 0.2 // faithful footprint ÷ M_PER_UNIT then ×0.2 so context reads small

// ── The 5 surrounding Struandale industrial sheds ────────────────────────────

const STRUANDALE_INDUSTRIAL_IDS = [
  'str-assembly-a',
  'str-logistics',
  'str-foundry',
  'str-coldstorage',
  'str-southfacility',
]

// ── Pulsing sensor marker (ported from spatial-twin-3d NodeMarker pattern) ───

function SensorMarker({
  position,
  color,
  phase,
  base = 0.25,
}: {
  position: [number, number, number]
  color: string
  phase: number
  base?: number
}) {
  const ref = useRef<ThreeGroup>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    const s = 1 + 0.35 * Math.sin(clock.elapsedTime * 2.0 + phase)
    ref.current.scale.setScalar(s)
  })
  return (
    <group ref={ref} position={position}>
      <mesh>
        <sphereGeometry args={[base, 12, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh>
        <sphereGeometry args={[base * 2, 12, 12]} />
        <meshBasicMaterial color={color} transparent opacity={0.16} />
      </mesh>
    </group>
  )
}

// ── Hydro-Bayesian telemetry node (small shed + pulsing green sphere) ────────

function TelemetryNode({ position }: { position: [number, number, number] }) {
  const ref = useRef<ThreeGroup>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    const s = 1 + 0.3 * Math.sin(clock.elapsedTime * 2.4)
    ref.current.scale.setScalar(s)
  })
  return (
    <group position={position}>
      {/* instrument shed */}
      <mesh position={[0, 0.3, 0]} rotation={[0, BASIN_ROT, 0]}>
        <boxGeometry args={[0.9, 0.6, 0.9]} />
        <meshStandardMaterial color="#34d399" emissive="#34d399" emissiveIntensity={0.2} />
        <Edges color="#34d399" />
      </mesh>
      {/* pulsing telemetry beacon */}
      <group ref={ref} position={[0, 1.1, 0]}>
        <mesh>
          <sphereGeometry args={[0.22, 12, 12]} />
          <meshBasicMaterial color="#34d399" />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.44, 12, 12]} />
          <meshBasicMaterial color="#34d399" transparent opacity={0.18} />
        </mesh>
      </group>
    </group>
  )
}

// ── Water basin — animated ripple on emissive intensity (gated by motion) ────

function WaterBasin({ motion }: { motion: boolean }) {
  const matRef = useRef<MeshStandardMaterial>(null)
  const meshRef = useRef<ThreeGroup>(null)
  useFrame(({ clock }) => {
    if (!motion) return
    if (matRef.current) {
      matRef.current.emissiveIntensity = 0.22 + 0.12 * Math.sin(clock.elapsedTime * 1.6)
    }
    if (meshRef.current) {
      // subtle vertical bob — reads as surface motion.
      meshRef.current.position.y = BASIN_DEPTH / 2 + 0.04 * Math.sin(clock.elapsedTime * 1.6)
    }
  })
  return (
    <group rotation={[0, BASIN_ROT, 0]}>
      {/* basin floor disc */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[BASIN_RADIUS, 48]} />
        <meshStandardMaterial color="#0a3a52" emissive="#0a3a52" emissiveIntensity={0.1} />
      </mesh>

      {/* water volume */}
      <group ref={meshRef}>
        <mesh position={[0, BASIN_DEPTH / 2, 0]}>
          <cylinderGeometry args={[BASIN_RADIUS, BASIN_RADIUS, BASIN_DEPTH, 48]} />
          <meshStandardMaterial
            ref={matRef}
            color="#19a8d6"
            transparent
            opacity={0.55}
            emissive="#19a8d6"
            emissiveIntensity={0.25}
            metalness={0.3}
            roughness={0.15}
          />
        </mesh>
      </group>

      {/* basin edge ring (basin-edge color #7ce6ff) */}
      <mesh position={[0, BASIN_DEPTH, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[BASIN_RADIUS + 0.4, 0.18, 8, 64]} />
        <meshBasicMaterial color="#7ce6ff" transparent opacity={0.7} />
      </mesh>

      {/* inflow channel — trench from the north (-z) into the basin */}
      <mesh position={[0, 0.25, -BASIN_RADIUS - 4]}>
        <boxGeometry args={[3, 0.5, 10]} />
        <meshStandardMaterial color="#19a8d6" transparent opacity={0.4} emissive="#19a8d6" emissiveIntensity={0.15} />
        <Edges color="#7ce6ff" />
      </mesh>
    </group>
  )
}

// ── Industrial context shed (simple box + glowing edges) ─────────────────────

function IndustrialShed({ feature: f, position }: { feature: SpatialFeature; position: [number, number, number] }) {
  const wU = (f.w / M_PER_UNIT) * BUILDING_SIZE_SCALE
  const dU = (f.d / M_PER_UNIT) * BUILDING_SIZE_SCALE
  const hU = ((f.height / M_PER_UNIT) * 1.5) * BUILDING_SIZE_SCALE
  return (
    <group position={position} rotation={[0, f.rot, 0]}>
      <mesh position={[0, hU / 2, 0]}>
        <boxGeometry args={[wU, hU, dU]} />
        <meshStandardMaterial color={INDUSTRIAL_COLOR} emissive={INDUSTRIAL_COLOR} emissiveIntensity={0.12} />
        <Edges color={INDUSTRIAL_COLOR} />
      </mesh>
    </group>
  )
}

// ── Scene ────────────────────────────────────────────────────────────────────

function HydroScene() {
  // Place the 5 industrial sheds on a ring around the basin at their faithful
  // bearing from the Struandale centroid (distance normalized to BUILDING_RING_R
  // so they sit just outside the basin rim — angular arrangement preserved).
  const industrial = useMemo(() => {
    const struandale = PRECINCTS.find((p) => p.code === 'STRUANDALE')!
    const [cx, cz] = projectLatLon(struandale.centroidLat, struandale.centroidLon)
    return STRUANDALE_INDUSTRIAL_IDS.map((id) => {
      const f = SPATIAL_FEATURES.find((x) => x.id === id)!
      const [fx, fz] = projectLatLon(f.lat, f.lon)
      const ox = fx - cx
      const oz = fz - cz
      const d = Math.hypot(ox, oz) || 1
      return {
        f,
        pos: [(ox / d) * BUILDING_RING_R, 0, (oz / d) * BUILDING_RING_R] as [number, number, number],
      }
    })
  }, [])

  return (
    <>
      <ambientLight intensity={0.45} />
      <directionalLight position={[12, 18, 8]} intensity={0.7} color="#67e8f9" />
      {/* cyan point light over the basin for the water glow */}
      <pointLight position={[0, 6, 0]} intensity={0.5} color="#19a8d6" distance={40} />

      <WaterBasin motion />

      {/* surrounding industrial sheds (context — the basin is the hero) */}
      {industrial.map(({ f, pos }) => (
        <IndustrialShed key={f.id} feature={f} position={pos} />
      ))}

      {/* hydro-bayesian telemetry node — at the basin rim */}
      <TelemetryNode position={[14, 0, 6]} />

      {/* 2 additional basin-rim sensor markers: acoustic (cyan) + pressure (amber) */}
      <SensorMarker position={[0, BASIN_DEPTH + 0.4, -BASIN_RADIUS]} color="#22d3ee" phase={0} />
      <SensorMarker position={[-BASIN_RADIUS, BASIN_DEPTH + 0.4, -4]} color="#fbbf24" phase={1.7} base={0.22} />

      <Grid
        args={[60, 60]}
        cellSize={1.2}
        cellThickness={0.5}
        cellColor="#0e3a4a"
        sectionSize={6}
        sectionThickness={1}
        sectionColor="#155e75"
        fadeDistance={70}
        fadeStrength={1.4}
        infiniteGrid
        position={[0, -0.01, 0]}
      />

      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        minDistance={10}
        maxDistance={60}
        maxPolarAngle={Math.PI / 2.2}
        target={[0, 1, 0]}
      />
    </>
  )
}

// ── Telemetry readout line (honors No-Primitives Law) ────────────────────────

function readoutValue(
  val: number | undefined,
  unit: string,
  mode: 'SIM' | 'LIVE',
): { text: string; cls: string } {
  if (val != null) return { text: unit ? `${val} ${unit}` : `${val}`, cls: 'text-[var(--k-text)]' }
  if (mode === 'LIVE') return { text: 'SENSOR_ABSENT', cls: 'text-[#fbbf24]' }
  return { text: '—', cls: 'text-[var(--k-faint)]' }
}

// ── The exported panel ───────────────────────────────────────────────────────

export interface HydroBasinSceneProps {
  height?: number
  mode?: 'SIM' | 'LIVE'
  motion?: boolean
  acousticDb?: number
  pressureKpa?: number
  posterior?: number
  fusionScore?: number
}

export default function HydroBasinScene({
  height = 420,
  mode = 'SIM',
  motion = true,
  acousticDb,
  pressureKpa,
  posterior,
  fusionScore,
}: HydroBasinSceneProps) {
  const acoustic = readoutValue(acousticDb, 'dB', mode)
  const pressure = readoutValue(pressureKpa, 'kPa', mode)
  const post = readoutValue(posterior != null ? Number(posterior.toFixed(3)) : undefined, '', mode)
  const fusion = readoutValue(fusionScore != null ? Number(fusionScore.toFixed(2)) : undefined, '', mode)

  return (
    <section
      className="k-panel relative overflow-hidden k-fade-in"
      aria-label="planetary twin — hydro basin"
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 border-b border-[var(--k-border)]">
        <div className="k-label">HYDRO-BASIN · STRUANDALE 50-YR</div>
        {mode === 'LIVE' ? <StateChip state="LIVE" /> : <SimBadge />}
      </div>

      <div className="relative" style={{ height, touchAction: 'pan-y' }}>
        <Canvas
          camera={{ position: [22, 18, 22], fov: 42 }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, powerPreference: 'low-power' }}
        >
          <color attach="background" args={['#04090f']} />
          <fog attach="fog" args={['#04090f', 50, 120]} />
          <HydroScene />
        </Canvas>

        {/* live telemetry readout — top-left, ties scene to Hydro-Gateway engine */}
        <div className="absolute top-2 left-2 z-10 pointer-events-none border border-cyan-500/25 bg-[#04121c]/85 rounded px-2 py-1.5 font-mono text-[9px] leading-relaxed">
          <div className="text-[#67e8f9]/85 tracking-[0.14em] mb-0.5">HYDRO TELEMETRY</div>
          <div className="text-[var(--k-faint)]">
            ACOUSTIC <span className={acoustic.cls}>{acoustic.text}</span>
          </div>
          <div className="text-[var(--k-faint)]">
            PRESSURE <span className={pressure.cls}>{pressure.text}</span>
          </div>
          <div className="text-[var(--k-faint)]">
            POSTERIOR <span className={post.cls}>{post.text}</span>
          </div>
          <div className="text-[var(--k-faint)]">
            FUSION <span className={fusion.cls}>{fusion.text}</span>
          </div>
        </div>

        {/* mode chip — bottom-left */}
        <div className="absolute bottom-2 left-2 z-10 font-mono text-[8.5px] tracking-[0.14em] text-[#67e8f9]/85 border border-cyan-500/30 bg-[#04121c]/85 px-2 py-1 rounded pointer-events-none">
          MODE: HYDRO-BASIN · STAGE 2.37 m · 83,106 m³
        </div>

        {/* basin status — bottom-right */}
        <div className="absolute bottom-2 right-2 z-10 font-mono text-[8.5px] tracking-[0.14em] text-[var(--k-faint)] pointer-events-none">
          BASIN: 3.51 ha · ATTENUATION ACTIVE
        </div>
      </div>

      {/* KPI strip */}
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 px-3 py-2 border-t border-[var(--k-border)]">
        <Stat label="DESIGN STAGE" value="2.37 m" tone="cyan" />
        <Stat label="CAPACITY" value="83,106 m³" />
        <Stat label="AREA" value="3.51 ha" />
        <Stat label="RUNOFF C" value="0.15" />
        <Stat label="SENSOR NODES" value={3} />
      </div>
    </section>
  )
}
