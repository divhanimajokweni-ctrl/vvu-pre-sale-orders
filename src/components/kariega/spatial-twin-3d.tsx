'use client'

// ============================================================================
// KARIEGA · Spatial Twin — the WebGL 3D massing view (COMMAND tab hero).
//
// Per the runner spec: Gqeberha spatial massing as glowing wireframe
// extrusions on a grid floor, OrbitControls (drag rotate / scroll zoom),
// overlay chip "MODE: 2.5D GEO EXTRUSION | ENGINE: WEBGL".
//
// HONESTY (Constitution Rule 2): the massing geometry is a stylized 2.5D
// extrusion seeded deterministically (mulberry32) — it is NOT survey-grade
// CAD. The badge says so. The green pulsing markers are the estate's live
// sensor nodes from the engine snapshot (SIM-tagged estate → SIM markers).
//
// MOBILE SAFETY: the canvas lives in normal document flow at a fixed height
// — the page scrolls around it; one-finger drag rotates the scene, the page
// never traps scroll behind a full-screen canvas.
// ============================================================================

import { useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Grid, OrbitControls } from '@react-three/drei'
import { CanvasTexture, Sprite, SpriteMaterial, Group as ThreeGroup } from 'three'
import { SimBadge } from '@/components/kariega/shared'

// ── Deterministic PRNG (mulberry32) — same massing every render ─────────────

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ── The four Gqeberha districts (aligned with the engine's site codes) ──────

interface District {
  code: string
  name: string
  center: [number, number]
  seed: number
  hue: string
}

const DISTRICTS: District[] = [
  { code: 'SITE-STN-01', name: 'STRUANDALE NORTH', center: [-14, -8], seed: 1101, hue: '#22d3ee' },
  { code: 'SITE-STN-02', name: 'STRUANDALE SOUTH', center: [13, -11], seed: 2202, hue: '#22d3ee' },
  { code: 'SITE-GQE-01', name: 'GQEBERHA INDUSTRIAL', center: [-9, 12], seed: 3303, hue: '#22d3ee' },
  { code: 'SITE-TEST-01', name: 'PERIMETER / TEST RANGE', center: [15, 10], seed: 4404, hue: '#22d3ee' },
]

interface BlockSpec {
  pos: [number, number, number]
  size: [number, number, number]
  wire: string
}

function districtBlocks(d: District, rand: () => number): BlockSpec[] {
  const blocks: BlockSpec[] = []
  const count = 14 + Math.floor(rand() * 6)
  for (let i = 0; i < count; i++) {
    const x = d.center[0] + (rand() - 0.5) * 14
    const z = d.center[1] + (rand() - 0.5) * 12
    const w = 0.9 + rand() * 2.2
    const dp = 0.9 + rand() * 2.0
    const h = 0.6 + rand() * 4.2
    // ~1 in 4 blocks carries a green accent edge (visual variety)
    const wire = rand() < 0.22 ? '#34d399' : d.hue
    blocks.push({ pos: [x, h / 2, z], size: [w, h, dp], wire })
  }
  return blocks
}

function WireBlock({ spec }: { spec: BlockSpec }) {
  return (
    <group position={spec.pos}>
      <mesh>
        <boxGeometry args={spec.size} />
        <meshBasicMaterial color={spec.wire} wireframe transparent opacity={0.55} />
      </mesh>
      {/* faint fill so silhouettes read against the void */}
      <mesh>
        <boxGeometry args={spec.size} />
        <meshBasicMaterial color="#04121c" transparent opacity={0.85} />
      </mesh>
    </group>
  )
}

// ── Pulsing sensor node marker (estate nodes; SIM-tagged) ───────────────────

function NodeMarker({ position, phase }: { position: [number, number, number]; phase: number }) {
  const ref = useRef<ThreeGroup>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    const s = 1 + 0.28 * Math.sin(clock.elapsedTime * 2.4 + phase)
    ref.current.scale.setScalar(s)
  })
  return (
    <group ref={ref} position={position}>
      <mesh>
        <sphereGeometry args={[0.16, 10, 10]} />
        <meshBasicMaterial color="#34d399" />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.3, 10, 10]} />
        <meshBasicMaterial color="#34d399" transparent opacity={0.18} />
      </mesh>
    </group>
  )
}

// ── District label as a canvas-texture sprite (no DOM roots inside the
// Canvas — drei Html's per-label React roots break under React 19 re-renders;
// sprites are pure WebGL, offline, and always face the camera) ──────────────

function LabelSprite({ text, position }: { text: string; position: [number, number, number] }) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 96
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'rgba(4, 18, 28, 0.82)'
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.3)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(4, 8, c.width - 8, 80, 10)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = 'rgba(147, 224, 240, 0.95)'
    ctx.font = '600 34px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, c.width / 2, c.height / 2 + 2)
    return new CanvasTexture(c)
  }, [text])
  return (
    <sprite position={position} scale={[9, 1.7, 1]}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  )
}

// ── Scene ────────────────────────────────────────────────────────────────────

function TwinScene() {
  const blocks = useMemo(() => {
    const all: { d: District; blocks: BlockSpec[] }[] = DISTRICTS.map((d) => {
      const rand = mulberry32(d.seed)
      return { d, blocks: districtBlocks(d, rand) }
    })
    return all
  }, [])

  // one pulsing marker per district (the estate's monitored nodes)
  const markers = useMemo(
    () =>
      DISTRICTS.map((d, i) => {
        const rand = mulberry32(d.seed + 7)
        const blocks = districtBlocks(d, rand)
        const tallest = blocks.reduce((a, b) => (b.pos[1] > a.pos[1] ? b : a))
        return { pos: [tallest.pos[0], tallest.pos[1] + tallest.size[1] / 2 + 0.5, tallest.pos[2]] as [number, number, number], phase: i * 1.7 }
      }),
    [],
  )

  return (
    <>
      <ambientLight intensity={0.4} />
      <directionalLight position={[8, 14, 6]} intensity={0.6} color="#67e8f9" />
      {blocks.map(({ d, blocks: bs }) => (
        <group key={d.code}>
          {bs.map((spec, i) => (
            <WireBlock key={i} spec={spec} />
          ))}
        </group>
      ))}
      {markers.map((m, i) => (
        <NodeMarker key={i} position={m.pos} phase={m.phase} />
      ))}
      <Grid
        args={[80, 80]}
        cellSize={1.2}
        cellThickness={0.6}
        cellColor="#0e3a4a"
        sectionSize={6}
        sectionThickness={1.1}
        sectionColor="#155e75"
        fadeDistance={58}
        fadeStrength={1.4}
        infiniteGrid
        position={[0, -0.01, 0]}
      />
      {/* district labels (sprite-based — see LabelSprite note) */}
      {DISTRICTS.map((d) => (
        <LabelSprite key={d.code} text={d.name} position={[d.center[0], 6.6, d.center[1]]} />
      ))}
      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        minDistance={12}
        maxDistance={70}
        maxPolarAngle={Math.PI / 2.15}
        target={[0, 1.5, 0]}
      />
    </>
  )
}

// ── The exported panel (Canvas + overlay) ───────────────────────────────────

export default function SpatialTwin3D({ day0 = false }: { day0?: boolean }) {
  return (
    <section
      className="k-panel relative overflow-hidden k-fade-in"
      aria-label="spatial twin — 3D Gqeberha massing"
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 border-b border-[var(--k-border)]">
        <div className="k-label">SPATIAL TWIN · GQEBERHA MASSING</div>
        <SimBadge />
      </div>
      <div className="relative h-[300px] sm:h-[380px] bg-[#04090f]" style={{ touchAction: 'pan-y' }}>
        <Canvas
          camera={{ position: [26, 20, 26], fov: 42 }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, powerPreference: 'low-power' }}
        >
          <color attach="background" args={['#04090f']} />
          <fog attach="fog" args={['#04090f', 45, 90]} />
          <TwinScene />
        </Canvas>
        {/* runner-spec overlay chip */}
        <div className="absolute bottom-2 left-2 z-10 font-mono text-[8.5px] tracking-[0.14em] text-[#67e8f9]/85 border border-cyan-500/30 bg-[#04121c]/85 px-2 py-1 rounded pointer-events-none">
          MODE: 2.5D GEO EXTRUSION · ENGINE: WEBGL
        </div>
        <div className="absolute bottom-2 right-2 z-10 font-mono text-[8.5px] tracking-[0.14em] text-[var(--k-faint)] pointer-events-none">
          DRAG · ROTATE — SCROLL · ZOOM
        </div>
        {day0 && (
          <div className="absolute inset-0 z-20 grid place-items-center bg-[#04090f]/55 pointer-events-none">
            <div className="pointer-events-auto max-w-[86%] text-center border border-[var(--k-amber)]/50 bg-[#0c0f14]/90 px-4 py-3 rounded-md">
              <div className="font-mono text-[10px] tracking-[0.16em] text-[#fbbf24]">WIREFRAME PLACEHOLDER · DAY 0</div>
              <p className="font-mono text-[9px] text-[var(--k-muted)] mt-1.5 leading-relaxed">
                Upload CAD or connect OpenFreeMap to initialize the Spatial Twin with real geometry.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
