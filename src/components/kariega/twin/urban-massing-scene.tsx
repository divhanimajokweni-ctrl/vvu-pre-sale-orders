'use client'

// ============================================================================
// KARIEGA · Urban Massing Scene — the WebGL 2.5D extrusion of the faithful
// Gqeberha estate (PE Central Bird Street / Donkin Corridor + Struandale
// industrial cluster), rendered as glowing wireframe-edge masses on a grid
// floor.
//
// HONESTY (Constitution Rule 2): the massing is a stylized 2.5D extrusion
// seeded from the audited estate in src/lib/twin/data.ts. It is NOT
// survey-grade CAD — the SimBadge and the "2.5D GEO EXTRUSION" overlay chip
// say so explicitly. Heights are scaled ×1.5 (boxes) / ×2.2 (towers) so the
// vertical landmarks read; the overlay discloses this.
//
// COMPOSITION (projectLatLon scaling decision):
//   projectLatLon is faithful (lon→x, lat→-z, PE Central centroid subtracted,
//   ÷ M_PER_UNIT=4). The two precincts are ~7.4 km apart in the real world →
//   ~2080/950 scene units apart under faithful projection, far beyond the
//   camera frustum. So each precinct is rendered as its own centered group:
//   intra-precinct layout stays faithful (features keep their real offsets
//   relative to the precinct centroid via featureLocalOffset), and the two
//   groups are placed at compressed scene offsets with uniform visual scales:
//     · PE Central  → position [0,0,0],     scale 0.42  (hero, fills frame)
//     · Struandale  → position [-40,0,-26], scale 0.24  (distant inset cluster)
//   Building footprints use w/d ÷ M_PER_UNIT (the 4 m/unit contract) inside
//   each group; the group scale then applies a uniform composition compression
//   so both precincts read in one scene. PE Central is the hero (larger);
//   Struandale reads as a satellite cluster to the lower-left, revealed by
//   orbit/zoom (OrbitControls minDistance 14 / maxDistance 90).
//
// MOBILE SAFETY: the canvas lives in normal document flow at a fixed height —
// the page scrolls around it; one-finger drag rotates the scene (touchAction
// pan-y on the wrapper), the page never traps scroll behind a full-screen
// canvas.
// ============================================================================

import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import { Edges, Grid, OrbitControls } from '@react-three/drei'
import { CanvasTexture } from 'three'
import { SimBadge, Stat } from '@/components/kariega/shared'
import {
  PRECINCTS,
  SPATIAL_FEATURES,
  M_PER_UNIT,
  featureLocalOffset,
  type FeatureCategory,
  type SpatialFeature,
} from '@/lib/twin/data'

// ── Category → massing color (aurora palette) ────────────────────────────────

const CATEGORY_COLOR: Record<FeatureCategory, string> = {
  Heritage: '#e8b954',
  Commercial: '#63c7d6',
  University: '#87d69b',
  Industrial: '#f08c70',
  'Hydro-Basin': '#19a8d6',
  Residential: '#9a8ef0',
}

// ── Per-precinct scene placement (see COMPOSITION note above) ────────────────

const PRECINCT_PLACEMENT: Record<
  'PE Central' | 'Struandale',
  { offset: [number, number, number]; scale: number }
> = {
  'PE Central': { offset: [0, 0, 0], scale: 0.42 },
  Struandale: { offset: [-40, 0, -26], scale: 0.24 },
}

// ── District label as a canvas-texture sprite (no DOM roots inside the
//    Canvas — drei Html's per-label React roots break under React 19
//    re-renders; sprites are pure WebGL, offline, always face the camera). ────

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
    ctx.font = '600 30px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, c.width / 2, c.height / 2 + 2)
    return new CanvasTexture(c)
  }, [text])
  return (
    <sprite position={position} scale={[8, 1.5, 1]}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  )
}

// ── A single solid mesh part (geometry + emissive fill + glowing edges) ──────

function SolidMesh({
  geometry,
  color,
  x = 0,
  y = 0,
  z = 0,
  rotationY = 0,
}: {
  geometry: ReactNode
  color: string
  x?: number
  y?: number
  z?: number
  rotationY?: number
}) {
  return (
    <mesh position={[x, y, z]} rotation={[0, rotationY, 0]}>
      {geometry}
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.18}
        roughness={0.6}
        metalness={0.1}
      />
      <Edges color={color} />
    </mesh>
  )
}

// ── BuildingMesh — extrudes a feature into 3D massing by shape ───────────────
//
// All geometry is built in LOCAL precinct-group units (w/d ÷ M_PER_UNIT,
// heights ×1.5 to read). The parent precinct group applies the composition
// scale. `position` is the feature's local [x, z] offset within the group.

function BuildingMesh({ feature: f, position }: { feature: SpatialFeature; position: [number, number] }) {
  const c = CATEGORY_COLOR[f.category]
  const wU = f.w / M_PER_UNIT
  const dU = f.d / M_PER_UNIT
  const baseH = (f.height / M_PER_UNIT) * 1.5 // heights scaled ×1.5 so they read

  // basin is rendered in the hydro-basin scene — skip here.
  if (f.shape === 'basin') return null

  const parts: ReactNode[] = []

  if (f.shape === 'box') {
    parts.push(
      <SolidMesh key="b" geometry={<boxGeometry args={[wU, baseH, dU]} />} color={c} y={baseH / 2} />,
    )
  } else if (f.shape === 'tower') {
    // tall thin box — square footprint (min dimension), height ×2.2.
    const side = Math.min(wU, dU)
    const th = baseH * 2.2
    parts.push(<SolidMesh key="t" geometry={<boxGeometry args={[side, th, side]} />} color={c} y={th / 2} />)
  } else if (f.shape === 'church') {
    // nave box + 4-sided spire (cone) on top.
    const bodyH = baseH * 0.7
    const spireH = baseH * 0.6
    const spireR = Math.min(wU, dU) * 0.4
    parts.push(
      <SolidMesh key="cb" geometry={<boxGeometry args={[wU, bodyH, dU]} />} color={c} y={bodyH / 2} />,
    )
    parts.push(
      <SolidMesh
        key="cs"
        geometry={<coneGeometry args={[spireR, spireH, 4]} />}
        color={c}
        y={bodyH + spireH / 2}
        rotationY={Math.PI / 4}
      />,
    )
  } else if (f.shape === 'pyramid') {
    // 4-sided pyramid (coneGeometry w/ 4 radial segments), rotated π/4 so the
    // flat faces align with the axes. radius = circumscribed circle for a
    // square base of side wU.
    const r = (wU * Math.SQRT2) / 2
    parts.push(
      <SolidMesh key="p" geometry={<coneGeometry args={[r, baseH, 4]} />} color={c} y={baseH / 2} rotationY={Math.PI / 4} />,
    )
  } else if (f.shape === 'lshape') {
    // two overlapping boxes forming an L (union via two meshes).
    const armW = Math.max(wU * 0.35, 1.2)
    const armD = Math.max(dU * 0.35, 1.2)
    parts.push(
      <SolidMesh key="lh" geometry={<boxGeometry args={[wU, baseH, armD]} />} color={c} y={baseH / 2} z={-(dU - armD) / 2} />,
    )
    parts.push(
      <SolidMesh key="lv" geometry={<boxGeometry args={[armW, baseH, dU]} />} color={c} y={baseH / 2} x={-(wU - armW) / 2} />,
    )
  } else if (f.shape === 'courtyard') {
    // hollow ring of 4 thin boxes around an empty center.
    const t = Math.max(Math.min(wU, dU) * 0.15, 0.6)
    parts.push(
      <SolidMesh key="cn" geometry={<boxGeometry args={[wU, baseH, t]} />} color={c} y={baseH / 2} z={-(dU / 2 - t / 2)} />,
      <SolidMesh key="cs2" geometry={<boxGeometry args={[wU, baseH, t]} />} color={c} y={baseH / 2} z={dU / 2 - t / 2} />,
      <SolidMesh key="ce" geometry={<boxGeometry args={[t, baseH, dU]} />} color={c} y={baseH / 2} x={wU / 2 - t / 2} />,
      <SolidMesh key="cw" geometry={<boxGeometry args={[t, baseH, dU]} />} color={c} y={baseH / 2} x={-(wU / 2 - t / 2)} />,
    )
  }

  if (parts.length === 0) return null

  return (
    <group position={[position[0], 0, position[1]]} rotation={[0, f.rot, 0]}>
      {parts}
    </group>
  )
}

// ── A precinct group: all features recentered on the precinct centroid ───────

function PrecinctGroup({ precinct }: { precinct: 'PE Central' | 'Struandale' }) {
  const placement = PRECINCT_PLACEMENT[precinct]
  const features = useMemo(
    () => SPATIAL_FEATURES.filter((f) => f.precinct === precinct),
    [precinct],
  )
  const positioned = useMemo(
    () => features.map((f) => ({ f, pos: featureLocalOffset(f) })),
    [features],
  )

  return (
    <group position={placement.offset} scale={placement.scale}>
      {positioned.map(({ f, pos }) => (
        <BuildingMesh key={f.id} feature={f} position={pos} />
      ))}
    </group>
  )
}

// ── Scene ────────────────────────────────────────────────────────────────────

function UrbanScene() {
  // District labels rendered in WORLD space (outside the scaled groups so they
  // are not shrunk). y = tallest world height of the precinct + 2.
  const labels = useMemo(() => {
    return PRECINCTS.map((p) => {
      const precinct = p.code === 'PE-CENTRAL' ? 'PE Central' : ('Struandale' as 'PE Central' | 'Struandale')
      const placement = PRECINCT_PLACEMENT[precinct]
      const feats = SPATIAL_FEATURES.filter((f) => f.precinct === precinct)
      const tallestLocal = Math.max(
        ...feats.map((f) => (f.shape === 'basin' ? 0 : (f.height / M_PER_UNIT) * 1.5)),
      )
      const labelY = Math.max(tallestLocal * placement.scale + 2, 4)
      return { code: p.code, name: p.name, pos: [placement.offset[0], labelY, placement.offset[2]] as [number, number, number] }
    })
  }, [])

  return (
    <>
      <ambientLight intensity={0.45} />
      <directionalLight position={[12, 18, 8]} intensity={0.7} color="#67e8f9" />
      <PrecinctGroup precinct="PE Central" />
      <PrecinctGroup precinct="Struandale" />
      {labels.map((l) => (
        <LabelSprite key={l.code} text={l.name} position={l.pos} />
      ))}
      <Grid
        args={[120, 120]}
        cellSize={1.2}
        cellThickness={0.5}
        cellColor="#0e3a4a"
        sectionSize={6}
        sectionThickness={1}
        sectionColor="#155e75"
        fadeDistance={90}
        fadeStrength={1.4}
        infiniteGrid
        position={[0, -0.01, 0]}
      />
      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        minDistance={14}
        maxDistance={90}
        maxPolarAngle={Math.PI / 2.15}
        target={[0, 2, 0]}
      />
    </>
  )
}

// ── KPI strip (computed from the faithful estate) ────────────────────────────

function useMassingKpis() {
  return useMemo(() => {
    const rendered = SPATIAL_FEATURES.filter((f) => f.shape !== 'basin')
    const totalVol = rendered.reduce((s, f) => s + f.volume, 0)
    const meanDensity = rendered.reduce((s, f) => s + f.density, 0) / rendered.length
    return { count: rendered.length, vol: totalVol, density: meanDensity }
  }, [])
}

// ── Category legend (decorative, pointer-events-none) ────────────────────────

const LEGEND: Array<[string, string]> = [
  ['Heritage', '#e8b954'],
  ['Commercial', '#63c7d6'],
  ['University', '#87d69b'],
  ['Industrial', '#f08c70'],
]

// ── The exported panel (Canvas + overlay + KPI strip) ────────────────────────

export default function UrbanMassingScene({ height = 420 }: { height?: number }) {
  const kpis = useMassingKpis()

  return (
    <section
      className="k-panel relative overflow-hidden k-fade-in"
      aria-label="planetary twin — urban massing"
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 border-b border-[var(--k-border)]">
        <div className="k-label">URBAN MASSING · GQEBERHA</div>
        <SimBadge />
      </div>

      <div className="relative" style={{ height, touchAction: 'pan-y' }}>
        <Canvas
          camera={{ position: [34, 26, 34], fov: 42 }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, powerPreference: 'low-power' }}
        >
          <color attach="background" args={['#04090f']} />
          <fog attach="fog" args={['#04090f', 60, 140]} />
          <UrbanScene />
        </Canvas>

        {/* category legend — top-right, decorative */}
        <div className="absolute top-2 right-2 z-10 flex flex-col gap-1 pointer-events-none max-w-[150px]">
          {LEGEND.map(([label, color]) => (
            <div
              key={label}
              className="flex items-center gap-1.5 font-mono text-[8.5px] tracking-[0.14em] text-[var(--k-faint)]"
            >
              <span
                className="inline-block w-1.5 h-1.5 rounded-full"
                style={{ background: color }}
                aria-hidden
              />
              {label.toUpperCase()}
            </div>
          ))}
        </div>

        {/* mode chip — bottom-left */}
        <div className="absolute bottom-2 left-2 z-10 font-mono text-[8.5px] tracking-[0.14em] text-[#67e8f9]/85 border border-cyan-500/30 bg-[#04121c]/85 px-2 py-1 rounded pointer-events-none">
          MODE: 2.5D GEO EXTRUSION · ENGINE: WEBGL
        </div>

        {/* controls hint — bottom-right */}
        <div className="absolute bottom-2 right-2 z-10 font-mono text-[8.5px] tracking-[0.14em] text-[var(--k-faint)] pointer-events-none">
          DRAG · ROTATE — SCROLL · ZOOM
        </div>
      </div>

      {/* KPI strip */}
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 px-3 py-2 border-t border-[var(--k-border)]">
        <Stat label="STRUCTURES" value={kpis.count} tone="cyan" />
        <Stat label="ENCLOSED VOLUME" value={`${kpis.vol.toLocaleString()} m³`} />
        <Stat label="MEAN DENSITY" value={`${kpis.density.toFixed(1)} m³/m²`} />
        <Stat label="PRECINCTS" value={2} />
      </div>
    </section>
  )
}
