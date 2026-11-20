// ============================================================================
// KARIEGA · Twin spatial-feature data — the FAITHFUL Gqeberha estate.
//
// Ported verbatim from the Planetary Digital Twin Architecture Roadmap source
// template (file 1): Central Port Elizabeth Urban Massing Report (Donkin
// Heritage Corridor & NMU Bird Street Campus; 2.5D polygon extrusion,
// EPSG:4326) + Struandale 50-Year Retention Basin Hydrology Specification
// (3.51 ha, 35,066 m², 2.37 m stage depth).
//
// HONESTY (Constitution Rule 2 — No-Primitives Law): these are REAL Gqeberha
// landmarks with audited footprints, heights, volumes and runoff coefficients.
// The DATA layer (this file) is the faithful source of truth. The SCENE layer
// (urban-massing-scene / hydro-basin-scene) renders a stylized 2.5D extrusion
// for visualization — it is NOT survey-grade CAD. The SimBadge in the scene
// headers says so.
//
// These structures are NOT fabricated: pe-lighthouse is the Donkin Reserve
// Lighthouse, pe-trinity is Holy Trinity Anglican, pe-pyramid is the Donkin
// Stone Pyramid, str-basin is the Struandale 50-Year Retention Basin, etc.
// Do not alter these values — they are the audited estate.
// ============================================================================

export type FeatureShape =
  | 'box'
  | 'tower'
  | 'church'
  | 'lshape'
  | 'pyramid'
  | 'basin'
  | 'courtyard'

export type FeatureCategory =
  | 'Heritage'
  | 'Commercial'
  | 'University'
  | 'Industrial'
  | 'Hydro-Basin'
  | 'Residential'

export interface SpatialFeature {
  id: string
  name: string
  precinct: 'PE Central' | 'Struandale'
  category: FeatureCategory
  lat: number
  lon: number
  w: number // footprint width (m)
  d: number // footprint depth (m)
  rot: number // radians
  shape: FeatureShape
  footprint: number // m²
  height: number // m
  volume: number // m³
  density: number // m³/m²
  runoffC: number // runoff coefficient
  notes: string
}

// ── The audited estate: 12 PE Central structures + 7 Struandale features ────

export const SPATIAL_FEATURES: SpatialFeature[] = [
  // ── PE CENTRAL / BIRD STREET CAMPUS & DONKIN HERITAGE CORRIDOR ──
  {
    id: 'pe-lighthouse',
    name: 'Donkin Reserve Lighthouse',
    precinct: 'PE Central',
    category: 'Heritage',
    lat: -33.9642,
    lon: 25.6194,
    w: 13.6,
    d: 13.6,
    rot: 0.2,
    shape: 'tower',
    footprint: 185,
    height: 22.0,
    volume: 4070,
    density: 22.0,
    runoffC: 0.75,
    notes: 'Peak vertical landmark (22.0 m³/m²) in Donkin Heritage Corridor.',
  },
  {
    id: 'pe-trinity',
    name: 'Holy Trinity Anglican Church',
    precinct: 'PE Central',
    category: 'Heritage',
    lat: -33.9648,
    lon: 25.6184,
    w: 32.2,
    d: 18.0,
    rot: -0.15,
    shape: 'church',
    footprint: 580,
    height: 16.5,
    volume: 9570,
    density: 16.5,
    runoffC: 0.78,
    notes: 'Historic spire structure (16.5 m spire height) overlooking Donkin Reserve.',
  },
  {
    id: 'pe-annex-b',
    name: 'Bird St Housing Annex B',
    precinct: 'PE Central',
    category: 'Commercial',
    lat: -33.9658,
    lon: 25.6168,
    w: 40.0,
    d: 32.0,
    rot: 0.1,
    shape: 'lshape',
    footprint: 1280,
    height: 13.5,
    volume: 17280,
    density: 13.5,
    runoffC: 0.85,
    notes: 'High-density commercial student housing block along Bird Street.',
  },
  {
    id: 'pe-annex-a',
    name: 'Bird St Housing Annex A',
    precinct: 'PE Central',
    category: 'Commercial',
    lat: -33.9654,
    lon: 25.6164,
    w: 46.0,
    d: 25.0,
    rot: 0.1,
    shape: 'box',
    footprint: 1150,
    height: 13.0,
    volume: 14950,
    density: 13.0,
    runoffC: 0.85,
    notes: 'Commercial student housing block paired with Annex B (32,230 m³ combined).',
  },
  {
    id: 'pe-pyramid',
    name: 'Donkin Stone Pyramid',
    precinct: 'PE Central',
    category: 'Heritage',
    lat: -33.964,
    lon: 25.6197,
    w: 11.0,
    d: 11.0,
    rot: 0.0,
    shape: 'pyramid',
    footprint: 120,
    height: 10.0,
    volume: 1200,
    density: 10.0,
    runoffC: 0.7,
    notes: 'Historic stone pyramid monument on Donkin Reserve.',
  },
  {
    id: 'pe-nmu-visual',
    name: 'NMU Main Visual Arts',
    precinct: 'PE Central',
    category: 'University',
    lat: -33.9653,
    lon: 25.6172,
    w: 38.6,
    d: 25.0,
    rot: 0.08,
    shape: 'box',
    footprint: 965,
    height: 9.6,
    volume: 9264,
    density: 9.6,
    runoffC: 0.82,
    notes: 'Anchor academic building of NMU Bird Street Campus (3 storeys).',
  },
  {
    id: 'pe-nmu-gallery',
    name: 'NMU Art Gallery & Hall',
    precinct: 'PE Central',
    category: 'University',
    lat: -33.9657,
    lon: 25.6176,
    w: 31.0,
    d: 20.0,
    rot: 0.08,
    shape: 'box',
    footprint: 620,
    height: 8.0,
    volume: 4960,
    density: 8.0,
    runoffC: 0.8,
    notes: 'Exhibition hall within the 22,672 m³ NMU Bird Street precinct.',
  },
  {
    id: 'pe-nmu-music',
    name: 'NMU Music School',
    precinct: 'PE Central',
    category: 'University',
    lat: -33.965,
    lon: 25.6174,
    w: 37.0,
    d: 20.0,
    rot: 0.08,
    shape: 'box',
    footprint: 740,
    height: 7.2,
    volume: 5328,
    density: 7.2,
    runoffC: 0.78,
    notes: 'Conservatoire & Music School on Bird Street Campus.',
  },
  {
    id: 'pe-belmont',
    name: 'Belmont Terrace Rows',
    precinct: 'PE Central',
    category: 'Commercial',
    lat: -33.9646,
    lon: 25.6179,
    w: 64.4,
    d: 25.0,
    rot: -0.12,
    shape: 'box',
    footprint: 1610,
    height: 7.0,
    volume: 11270,
    density: 7.0,
    runoffC: 0.74,
    notes: 'Victorian terrace row complex flanking Donkin Reserve.',
  },
  {
    id: 'pe-central-blocks',
    name: 'Central Mixed-Use Blocks',
    precinct: 'PE Central',
    category: 'Commercial',
    lat: -33.9661,
    lon: 25.6156,
    w: 142.0,
    d: 100.0,
    rot: 0.05,
    shape: 'courtyard',
    footprint: 14200,
    height: 6.8,
    volume: 96560,
    density: 6.8,
    runoffC: 0.84,
    notes: 'Mixed-use residential & commercial fabric (6.8 m mean height).',
  },
  {
    id: 'pe-nmu-ict',
    name: 'NMU Student ICT Center',
    precinct: 'PE Central',
    category: 'University',
    lat: -33.9655,
    lon: 25.6179,
    w: 24.0,
    d: 20.0,
    rot: 0.08,
    shape: 'box',
    footprint: 480,
    height: 6.5,
    volume: 3120,
    density: 6.5,
    runoffC: 0.82,
    notes: '24-Hour Student ICT Center on Bird Street Campus.',
  },
  {
    id: 'pe-castle-hill',
    name: '7 Castle Hill Museum',
    precinct: 'PE Central',
    category: 'Heritage',
    lat: -33.9645,
    lon: 25.6205,
    w: 20.0,
    d: 17.0,
    rot: 0.12,
    shape: 'box',
    footprint: 340,
    height: 6.0,
    volume: 2040,
    density: 6.0,
    runoffC: 0.72,
    notes: 'Historic settler dwelling & heritage museum near Castle Hill.',
  },

  // ── STRUANDALE INDUSTRIAL PRECINCT & 50-YEAR RETENTION BASIN ──
  {
    id: 'str-basin',
    name: 'Struandale 50-Year Retention Basin',
    precinct: 'Struandale',
    category: 'Hydro-Basin',
    lat: -33.8908,
    lon: 25.5758,
    w: 215.0,
    d: 163.1,
    rot: 0.18,
    shape: 'basin',
    footprint: 35066,
    height: 2.37,
    volume: 83106,
    density: 2.37,
    runoffC: 0.15,
    notes: '3.51 ha (35,066 m²) active retention pond · 2.37 m design stage depth · 83,106 m³ attenuation capacity.',
  },
  {
    id: 'str-assembly-a',
    name: 'Struandale Automotive Assembly Hall A',
    precinct: 'Struandale',
    category: 'Industrial',
    lat: -33.8888,
    lon: 25.5736,
    w: 155.0,
    d: 80.0,
    rot: 0.12,
    shape: 'box',
    footprint: 12400,
    height: 14.5,
    volume: 179800,
    density: 14.5,
    runoffC: 0.9,
    notes: 'High-bay industrial manufacturing hall draining toward Struandale stormwater trunk.',
  },
  {
    id: 'str-logistics',
    name: 'Eastern Cape Freight & Logistics Hub',
    precinct: 'Struandale',
    category: 'Industrial',
    lat: -33.8895,
    lon: 25.5778,
    w: 120.0,
    d: 71.7,
    rot: -0.08,
    shape: 'box',
    footprint: 8600,
    height: 11.2,
    volume: 96320,
    density: 11.2,
    runoffC: 0.88,
    notes: 'Large-footprint logistics terminal with impervious apron (C = 0.88).',
  },
  {
    id: 'str-foundry',
    name: 'Component Stamping & Foundry',
    precinct: 'Struandale',
    category: 'Industrial',
    lat: -33.8915,
    lon: 25.5748,
    w: 88.0,
    d: 54.0,
    rot: 0.05,
    shape: 'box',
    footprint: 4752,
    height: 10.4,
    volume: 49421,
    density: 10.4,
    runoffC: 0.89,
    notes: 'Metal stamping and foundry shed contributing high runoff coefficient to the Struandale trunk.',
  },
  {
    id: 'str-coldstorage',
    name: 'Cold-Storage Distribution Warehouse',
    precinct: 'Struandale',
    category: 'Industrial',
    lat: -33.8892,
    lon: 25.5762,
    w: 96.0,
    d: 62.0,
    rot: 0.0,
    shape: 'box',
    footprint: 5952,
    height: 8.8,
    volume: 52378,
    density: 8.8,
    runoffC: 0.86,
    notes: 'Cold-storage distribution warehouse north of the 50-year retention basin.',
  },
  {
    id: 'str-southfacility',
    name: 'Southern Perimeter Industrial Facility',
    precinct: 'Struandale',
    category: 'Industrial',
    lat: -33.8922,
    lon: 25.5768,
    w: 78.0,
    d: 48.0,
    rot: -0.05,
    shape: 'box',
    footprint: 3744,
    height: 9.6,
    volume: 35942,
    density: 9.6,
    runoffC: 0.87,
    notes: 'Southern perimeter industrial facility bordering basin outfall channel.',
  },
  {
    id: 'str-hydro-node',
    name: 'Hydro-Bayesian Telemetry Node',
    precinct: 'Struandale',
    category: 'Hydro-Basin',
    lat: -33.8905,
    lon: 25.5755,
    w: 6.0,
    d: 6.0,
    rot: 0.0,
    shape: 'box',
    footprint: 36,
    height: 4.5,
    volume: 162,
    density: 4.5,
    runoffC: 0.3,
    notes: 'Hydro-Bayesian stage & acoustic telemetry node monitoring basin inflow.',
  },
]

// ── Precincts ────────────────────────────────────────────────────────────────

export const PRECINCTS = [
  {
    code: 'PE-CENTRAL',
    name: 'PE CENTRAL · BIRD STREET / DONKIN',
    centroidLat: -33.9652,
    centroidLon: 25.6172,
    hue: '#63c7d6',
  },
  {
    code: 'STRUANDALE',
    name: 'STRUANDALE INDUSTRIAL · 50-YR BASIN',
    centroidLat: -33.8904,
    centroidLon: 25.5758,
    hue: '#19a8d6',
  },
] as const

// ── Projection ───────────────────────────────────────────────────────────────
//
// Scene unit ↔ meter contract: 1 scene unit ≈ 4 m (M_PER_UNIT).
//
// projectLatLon performs a faithful equirectangular projection:
//   lon → x (east+),  lat → -z (north-),  centered on the PE Central centroid.
// Meters per degree: 111320 (latitude); 111320·cos(centroidLat) (longitude,
// correcting for the meridian convergence at ~34°S).
//
// With this projection the two precincts sit ~7.4 km apart in the real world,
// which maps to ~2080 / ~950 scene units — far beyond the camera frustum. The
// SCENE layer therefore recomposes each precinct as its own centered group:
// intra-precinct layout is faithful (features keep their real offsets relative
// to the precinct centroid), but the two precinct groups are placed at
// compressed scene offsets (and uniform visual scales) so BOTH read clearly in
// one scene. That is a documented rendering composition — the DATA layer
// (projectLatLon, M_PER_UNIT) stays faithful and is the source of truth.

export const M_PER_UNIT = 4

const PE_CENTRAL = PRECINCTS[0]

export function projectLatLon(lat: number, lon: number): [number, number] {
  const mPerDegLat = 111320
  const mPerDegLon = 111320 * Math.cos((PE_CENTRAL.centroidLat * Math.PI) / 180)
  const dx = (lon - PE_CENTRAL.centroidLon) * mPerDegLon
  const dz = (lat - PE_CENTRAL.centroidLat) * mPerDegLat
  return [dx / M_PER_UNIT, -dz / M_PER_UNIT]
}

// ── Convenience: faithful offset of a feature from its OWN precinct centroid
//    (used by the scene layer to recenter each precinct group on its origin). ──

export function featureLocalOffset(f: SpatialFeature): [number, number] {
  const precinct =
    f.precinct === 'PE Central'
      ? PRECINCTS[0]
      : PRECINCTS[1]
  const [fx, fz] = projectLatLon(f.lat, f.lon)
  const [cx, cz] = projectLatLon(precinct.centroidLat, precinct.centroidLon)
  return [fx - cx, fz - cz]
}
