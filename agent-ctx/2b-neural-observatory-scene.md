# Task 2b — Neural Observatory Scene

**Agent:** neural-observatory-scene builder (parallel build slot 2b)
**File owned:** `src/components/kariega/twin/neural-observatory-scene.tsx` (created, 360 lines)
**Other files touched:** none (strict file ownership respected)

## What was built
Port of file 4 ("Central Gqeberha Planetary Digital Twin & Neural Sequence Observatory", Nocturne/gold aesthetic) into a react-three-fiber scene + companion MRNN workbench HUD.

- `NeuralObservatoryScene({ height = 460, motion = true })` default export.
- Outer chrome: `k-panel` section with `aria-label`, header bar (`k-label` "NEURAL OBSERVATORY · DONKIN CORRIDOR" + `SimBadge` + `MRNN · HF` gold tag).
- Canvas: Prussian midnight bg `#0a101d`, fog 40-110, camera `[24,20,24] fov=42`, `dpr=[1,1.75]`, `gl={{antialias, low-power}}`.
- Lights: ambient `#687a99` 0.4 + directional gold `#dfaa5b` 0.6 + directional cyan `#7cc4e8` 0.3.
- Grid 80x80, cell 1.2, section 6, Nocturne cell/section colors, infinite, fadeDistance 70.
- 12 PE structures rendered inline (Donkin Lighthouse, Holy Trinity, Bird St Annex A/B, Donkin Pyramid as 4-sided cone, NMU Arts/Gallery/Music/ICT, Belmont, Mixed-Use, 7 Castle Hill) — each in a `<group position={[x, height/2, z]}>` with `meshStandardMaterial` (category color, emissive 0.12, metalness 0.2, roughness 0.6) + `<Edges color="#dfaa5b" transparent opacity={0.28} />`.
- MRNN token shimmer: 14 thin gold/terracotta bars in a gentle arc (y 14-20, x -13..13, z bow), pulsing opacity on per-token phase sin wave.
- Centroid marker: gold `<ringGeometry args={[0.8,1.0,32]} />` flat on ground (rotateX -π/2), useFrame rotateZ slow spin.
- OrbitControls: damping 0.08, min 14, max 70, maxPolar π/2.15, target `[0,3,0]`.
- Overlay chips: top-left 4-line scale horizon stack, bottom-left mode chip (`MODE: NEURAL OBSERVATORY · MRNN F=1500 · HF`), bottom-right control hint — all `pointer-events-none`.
- HUD below canvas: 4 Stat row (STRUCTURES 12, ENCLOSED VOLUME 179,612 m³ computed from PE_STRUCTURES.reduce, MEAN DENSITY 1.60 m³/m², TOKENS 14) + 4-row Scale Horizons mini-table + provenance line.

## MRNN token shimmer — ref strategy
- Single `useRef<Mesh[]>` (`meshRefs`) filled via per-mesh ref callbacks at mount.
- `tokens` array memoized once (14 specs with x/y/z/h/color/phase).
- In `useFrame`: bail early if `motion === false`; otherwise walk `meshRefs.current`, cast `mesh.material` to `MeshStandardMaterial`, mutate `mat.opacity = 0.25 + 0.55 * (0.5 + 0.5 * sin(t * 2.4 + tokens[i].phase))`.
- **Zero allocations per frame** — no new objects, no `.set()`, no React re-renders. Material starts declaratively at opacity 0.6 so static mode (motion=false) is just the initial value untouched.

## Total enclosed volume computed
`PE_STRUCTURES.reduce((acc, s) => acc + s.volume, 0)` = **179,612 m³** (matches spec; sum verified independently).

## Lint
`bun run lint` → clean, zero errors. No other files modified.

## Confirmed
- `'use client'` directive is line 1 of the file.
- Self-contained: PE_STRUCTURES array defined inline, no import from twin/data.ts.
- Mobile-safe: fixed-height canvas via `style={{ height, touchAction: 'pan-y' }}`, OrbitControls one-finger rotate, page scrolls around it.
- SimBadge present; provenance line honest about MRNN being research-grade synthesis.
- No emojis, no test files.
