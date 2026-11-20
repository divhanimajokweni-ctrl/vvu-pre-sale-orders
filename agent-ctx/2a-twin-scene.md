# Task 2a — Twin Scenes (Urban Massing + Hydro-Basin)

**Agent:** twin-scene
**Task ID:** 2a
**Status:** COMPLETE
**Files owned & created:**
- `src/lib/twin/data.ts` — faithful Gqeberha spatial-feature data module
- `src/components/kariega/twin/urban-massing-scene.tsx` — R3F urban massing scene
- `src/components/kariega/twin/hydro-basin-scene.tsx` — R3F hydro-basin scene

## What was built

### 1. `src/lib/twin/data.ts`
Exports the typed faithful estate: `FeatureShape`, `FeatureCategory`, `SpatialFeature`,
`SPATIAL_FEATURES` (all 19 audited features — 12 PE Central + 7 Struandale, verbatim
from the source HTML template per the task spec), `PRECINCTS` (PE-CENTRAL + STRUANDALE
with centroids + hue), `M_PER_UNIT = 4`, and `projectLatLon(lat, lon)`.

`projectLatLon` is a faithful equirectangular projection: lon→x (east+), lat→-z
(north-), centered on the PE Central centroid, using 111320 m/deg (lat) and
111320·cos(centroidLat) m/deg (lon, correcting for meridian convergence at ~34°S),
divided by M_PER_UNIT=4. A `featureLocalOffset(f)` helper returns a feature's offset
from its OWN precinct centroid (used by the scene layer to recenter each precinct
group).

### 2. `src/components/kariega/twin/urban-massing-scene.tsx` (`'use client'`)
Default export `UrbanMassingScene({ height = 420 })`. R3F Canvas with bg `#04090f`,
fog `[60,140]`, camera `[34,26,34]` fov 42, dpr `[1,1.75]`, low-power antialias GL.
- `BuildingMesh` extrudes each feature by `shape`: box / tower (×2.2) / church
  (box + 4-sided cone spire) / lshape (two overlapping boxes) / pyramid
  (coneGeometry w/ 4 segments, rotated π/4) / courtyard (hollow ring of 4 thin
  boxes). `basin` returns null (rendered in the hydro scene). Each part = solid
  `meshStandardMaterial` (emissive glow 0.18) + drei `<Edges>` in the category hue.
  Category colors: Heritage `#e8b954`, Commercial `#63c7d6`, University `#87d69b`,
  Industrial `#f08c70`, Hydro-Basin `#19a8d6`, Residential `#9a8ef0`.
- drei `<Grid args={[120,120]} ... fadeDistance={90} infiniteGrid>`.
- `<OrbitControls enableDamping minDistance={14} maxDistance={90}
  maxPolarAngle={π/2.15} target={[0,2,0]}>`.
- LabelSprite (CanvasTexture sprite, ported from spatial-twin-3d) above each
  precinct centroid in WORLD space (not shrunk by group scale).
- Overlays: top-right category legend (decorative), bottom-left "MODE: 2.5D GEO
  EXTRUSION · ENGINE: WEBGL" (cyan), bottom-right "DRAG · ROTATE — SCROLL · ZOOM".
- KPI strip below canvas: STRUCTURES (18), ENCLOSED VOLUME (sum m³), MEAN DENSITY
  (m³/m²), PRECINCTS (2) via `<Stat>`.
- SimBadge in header. `aria-label="planetary twin — urban massing"`. touchAction
  pan-y on the wrapper.

### 3. `src/components/kariega/twin/hydro-basin-scene.tsx` (`'use client'`)
Default export `HydroBasinScene({ height=420, mode='SIM', motion=true,
acousticDb?, pressureKpa?, posterior?, fusionScore? })`. Canvas bg `#04090f`,
fog `[50,120]`, camera `[22,18,22]` fov 42.
- `WaterBasin`: cylinderGeometry (radius 18, depth 1.2 exaggerated from faithful
  2.37 m), `meshStandardMaterial` water (#19a8d6, transparent 0.55, emissive 0.25,
  metalness 0.3, roughness 0.15). `useFrame` animates emissiveIntensity + tiny y-bob,
  gated by `motion` prop. Basin floor disc + torus edge ring (#7ce6ff) + inflow
  channel trench from the north.
- 5 Struandale industrial sheds (str-assembly-a, str-logistics, str-foundry,
  str-coldstorage, str-southfacility) rendered as wireframe-edge boxes on a ring
  (R=26) around the basin at their faithful bearing (angle preserved, distance
  normalized). Sized at 0.2× faithful so the basin stays the hero.
- `TelemetryNode` (str-hydro-node): small shed + pulsing green sphere (ported
  NodeMarker pattern). 2 additional rim sensor markers: acoustic cyan + pressure
  amber (pulsing).
- `<Grid args={[60,60]} fadeDistance={70}>`, `<OrbitControls minDistance={10}
  maxDistance={60} maxPolarAngle={π/2.2} target={[0,1,0]}>`.
- Overlays: top-left HYDRO TELEMETRY readout (ACOUSTIC/PRESSURE/POSTERIOR/FUSION —
  renders value or '—' (SIM) / 'SENSOR_ABSENT' amber (LIVE, No-Primitives Law)),
  bottom-left "MODE: HYDRO-BASIN · STAGE 2.37 m · 83,106 m³", bottom-right
  "BASIN: 3.51 ha · ATTENUATION ACTIVE".
- KPI strip: DESIGN STAGE (2.37 m), CAPACITY (83,106 m³), AREA (3.51 ha), RUNOFF C
  (0.15), SENSOR NODES (3).
- Header: SimBadge (SIM) or StateChip LIVE (LIVE mode). touchAction pan-y.

## projectLatLon scaling decision (documented in code comments)

`projectLatLon` is FAITHFUL (lon→x, lat→-z, PE Central centroid subtracted, ÷
M_PER_UNIT=4). The two precincts are ~7.4 km apart in the real world → ~2080/950
scene units apart under faithful projection, far beyond the camera frustum
(camera [34,26,34], maxDistance 90, fog [60,140]).

**Composition choice:** each precinct is rendered as its own centered `<group>`.
Intra-precinct layout stays faithful (features keep their real offsets relative
to the precinct centroid via `featureLocalOffset`). The two groups are placed at
compressed scene offsets with uniform visual scales so BOTH read in one scene:
- PE Central → `position={[0,0,0]}`, `scale={0.42}` (hero, fills the default frame)
- Struandale → `position={[-40,0,-26]}`, `scale={0.24}` (compact distant inset
  cluster to the lower-left)

Building footprints use w/d ÷ M_PER_UNIT (the 4 m/unit contract) inside each
group; the group scale then applies a uniform composition compression for frustum
fit. PE Central is the hero (larger); Struandale reads as a satellite cluster
revealed by orbit/zoom. The DATA layer (projectLatLon, M_PER_UNIT) stays faithful
and is the source of truth — the scene-layer compression is a documented rendering
composition, disclosed by the SimBadge and "2.5D GEO EXTRUSION" overlay.

## Lint / type status
- `bun run lint` → EXIT 0, zero errors/warnings.
- `npx tsc --noEmit` → zero errors in the three owned files (34 pre-existing
  errors are all in other agents' files, e.g. command-palette.tsx referencing a
  not-yet-wired 'twin' CommandCenterView key — that is the shell agent's concern).

## 'use client' confirmation
- `urban-massing-scene.tsx` line 1: `'use client'` ✓ (uses R3F Canvas)
- `hydro-basin-scene.tsx` line 1: `'use client'` ✓ (uses R3F Canvas + useFrame)

## Notes for the downstream (shell) agent
- Import paths:
  `import UrbanMassingScene from '@/components/kariega/twin/urban-massing-scene'`
  `import HydroBasinScene from '@/components/kariega/twin/hydro-basin-scene'`
- Both accept a `height` prop (default 420); pass a responsive height from the
  shell (e.g. `h-[380px] sm:h-[460px]` computed to a number, or a fixed px value).
- `HydroBasinScene` accepts optional telemetry props (`acousticDb`, `pressureKpa`,
  `posterior`, `fusionScore`) and `mode` ('SIM'|'LIVE') / `motion` (boolean) —
  wire these to the Hydro-Gateway engine state when live telemetry is available.
- The scenes are self-contained (no data fetching); all data comes from
  `src/lib/twin/data.ts`.
- Both scenes render the SimBadge by default; `HydroBasinScene` swaps to
  `StateChip state="LIVE"` when `mode==='LIVE'`.
- No emojis used. No test files created. Mobile-safe (touchAction pan-y wrapper,
  OrbitControls one-finger rotate). Overlays are pointer-events-none decorative.
