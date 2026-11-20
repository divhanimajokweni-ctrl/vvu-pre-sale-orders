/**
 * VVU ESTATE — Gqeberha & South African precinct parametric GeoJSON datasets.
 * Ported from Planetary_Digital_Twin_Architecture_Roadmap_3.html (poly helpers repaired).
 *
 * EPISTEMIC LABELING: these are REFERENCE digital-twin fixtures (source_type
 * PARAMETRIC_FIXTURE). They are NOT sensor evidence unless directly bound to
 * sealed EdgeEvents in the WORM ledger.
 */

export interface TwinFeature {
  type: "Feature";
  properties: {
    osm_id: number;
    name: string;
    building: string;
    category: string;
    height: number;
    min_height: number;
    "building:levels": number;
    height_mean: number;
    height_max: number;
    source_type: "PARAMETRIC_FIXTURE";
    landmark: boolean;
  };
  geometry: {
    type: "Polygon";
    coordinates: number[][][];
  };
}

export interface Precinct {
  id: string;
  city: string;
  precinct: string;
  center: [number, number]; // [lon, lat]
  geofence: { minLon: number; maxLon: number; minLat: number; maxLat: number };
  terrainLabel: string;
  terrainSubtitle: string;
  terrainHeight: (x: number, northM: number) => number;
  features: TwinFeature[];
}

/** WGS84 rotated rectangle polygon around (lon, lat) sized in meters. */
export function rectPoly(cLon: number, cLat: number, wMeters: number, dMeters: number, angleDeg = 0): number[][][] {
  const cosLat = Math.cos((cLat * Math.PI) / 180);
  const mPerDegLon = 111412.84 * cosLat;
  const mPerDegLat = 111132.92;
  const hw = wMeters / 2;
  const hd = dMeters / 2;
  const rad = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const corners: [number, number][] = [
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
    [-hw, -hd],
    [hw, -hd],
  ];
  return [
    corners.map(([rx0, ry0]) => {
      const rx = rx0 * cosA - ry0 * sinA;
      const ry = rx0 * sinA + ry0 * cosA;
      return [+(cLon + rx / mPerDegLon).toFixed(6), +(cLat + ry / mPerDegLat).toFixed(6)];
    }),
  ];
}

/** WGS84 rotated L-shaped polygon (cut from NE corner). */
export function lShapePoly(
  cLon: number,
  cLat: number,
  w1: number,
  d1: number,
  cutW: number,
  cutD: number,
  angleDeg = 0
): number[][][] {
  const cosLat = Math.cos((cLat * Math.PI) / 180);
  const mPerDegLon = 111412.84 * cosLat;
  const mPerDegLat = 111132.92;
  const hw = w1 / 2;
  const hd = d1 / 2;
  const rad = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const pts: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd - cutD],
    [hw - cutW, hd - cutD],
    [hw - cutW, hd],
    [-hw, hd],
    [-hw, -hd],
  ];
  return [
    pts.map(([rx0, ry0]) => {
      const rx = rx0 * cosA - ry0 * sinA;
      const ry = rx0 * sinA + ry0 * cosA;
      return [+(cLon + rx / mPerDegLon).toFixed(6), +(cLat + ry / mPerDegLat).toFixed(6)];
    }),
  ];
}

function makeFeature(
  id: number,
  name: string,
  category: string,
  cLon: number,
  cLat: number,
  polyCoords: number[][][],
  height: number,
  minHeight: number,
  levels: number,
  landmark: boolean
): TwinFeature {
  return {
    type: "Feature",
    properties: {
      osm_id: id,
      name,
      building: "yes",
      category,
      height: +height.toFixed(1),
      min_height: +(minHeight || 0).toFixed(1),
      "building:levels": levels,
      height_mean: +(height * 0.92).toFixed(2),
      height_max: +(height * 1.04).toFixed(2),
      source_type: "PARAMETRIC_FIXTURE",
      landmark: Boolean(landmark),
    },
    geometry: { type: "Polygon", coordinates: polyCoords },
  };
}

// ── Gqeberha PE Central (Bird Street Campus & Central) — seeded from the roadmap audit
export const GQEBERHA_PRECINCT: Precinct = {
  id: "gqeberha",
  city: "Gqeberha (Port Elizabeth)",
  precinct: "Bird Street Campus & Central",
  center: [25.6192, -33.9581],
  geofence: { minLon: 25.6, maxLon: 25.64, minLat: -33.97, maxLat: -33.94 },
  terrainLabel: "6–78 m ASL",
  terrainSubtitle: "Coastal Escarpment & Baakens Rim",
  terrainHeight(x: number, northM: number) {
    const escarpment = 54 / (1 + Math.exp((x - 240) / 110));
    const ridge = 14 * Math.exp(-((x + 120) * (x + 120) + (northM - 40) * (northM - 40)) / 180000);
    const baakensDip = -22 * Math.exp(-((northM + 480) * (northM + 480)) / 24000);
    const undulation = 3.2 * Math.sin(x / 160) * Math.cos(northM / 180);
    return Math.max(3, 12 + escarpment + ridge + baakensDip + undulation);
  },
  features: [
    makeFeature(266879684, "Bird Street Main Academic Wing", "Academic", 25.6184, -33.9606, lShapePoly(25.6184, -33.9606, 68, 52, 34, 26, -24), 16.3, 0, 4, true),
    makeFeature(266879685, "20 Bird Street Art Gallery", "Cultural", 25.6194, -33.9601, rectPoly(25.6194, -33.9601, 36, 22, -24), 11.4, 0, 2, true),
    makeFeature(266879686, "Bird Street Business & Law Annex", "Academic", 25.6177, -33.9598, rectPoly(25.6177, -33.9598, 44, 28, -24), 19.2, 0, 5, false),
    makeFeature(266879687, "Campus Recital & Auditorium Hall", "Cultural", 25.6189, -33.9613, rectPoly(25.6189, -33.9613, 38, 26, -24), 14.0, 0, 3, false),
    makeFeature(266879688, "Central Postgraduate Studio", "Academic", 25.6172, -33.9608, rectPoly(25.6172, -33.9608, 30, 22, -24), 12.8, 0, 3, false),
    makeFeature(266879689, "Athenaeum Cultural Centre", "Heritage", 25.6202, -33.9607, rectPoly(25.6202, -33.9607, 42, 26, -22), 15.6, 0, 3, true),
    makeFeature(266879701, "Donkin Lighthouse & Pyramid", "Civic", 25.6227, -33.9614, rectPoly(25.6227, -33.9614, 16, 16, -20), 22.5, 0, 4, true),
    makeFeature(266879702, "Port Elizabeth Opera House", "Cultural", 25.6222, -33.9602, rectPoly(25.6222, -33.9602, 50, 32, -18), 19.8, 0, 4, true),
    makeFeature(266879703, "St Augustine's Cathedral", "Heritage", 25.6213, -33.9595, lShapePoly(25.6213, -33.9595, 48, 30, 24, 14, -20), 29.4, 0, 5, true),
    makeFeature(266879704, "City Hall & Feather Market", "Civic", 25.6238, -33.9592, lShapePoly(25.6238, -33.9592, 66, 46, 26, 20, -18), 24.6, 0, 4, true),
    makeFeature(266879705, "Central Public Library", "Civic", 25.6231, -33.9584, rectPoly(25.6231, -33.9584, 38, 28, -18), 17.2, 0, 3, false),
    makeFeature(266879710, "Govan Mbeki Tower North", "Commercial", 25.6218, -33.9565, rectPoly(25.6218, -33.9565, 38, 34, -18), 44.0, 0, 13, true),
    makeFeature(266879711, "Algoa Mutual Chambers", "Commercial", 25.6208, -33.9574, rectPoly(25.6208, -33.9574, 34, 28, -18), 36.5, 0, 11, false),
    makeFeature(266879712, "Central Civic Exchange", "Commercial", 25.6197, -33.9569, rectPoly(25.6197, -33.9569, 46, 30, -20), 31.2, 0, 9, false),
    makeFeature(266879713, "Rink Street Terrace Block", "Mixed-Use", 25.6156, -33.9586, rectPoly(25.6156, -33.9586, 52, 26, -24), 18.6, 0, 5, false),
    makeFeature(266879714, "Havelock Square Residences", "Residential", 25.6164, -33.9575, lShapePoly(25.6164, -33.9575, 48, 38, 22, 18, -24), 22.0, 0, 6, false),
    makeFeature(266879715, "Cape Road Gateway Offices", "Commercial", 25.6144, -33.9564, rectPoly(25.6144, -33.9564, 54, 30, -24), 28.4, 0, 8, false),
    makeFeature(266879716, "St George's Park Pavilion", "Cultural", 25.6126, -33.9612, rectPoly(25.6126, -33.9612, 46, 24, -15), 11.8, 0, 2, true),
    makeFeature(266879717, "Park Drive Residential Flats", "Residential", 25.6138, -33.9624, rectPoly(25.6138, -33.9624, 42, 22, -15), 25.6, 0, 8, false),
    makeFeature(266879718, "Cuyler Street Heritage Row", "Residential", 25.6186, -33.9623, rectPoly(25.6186, -33.9623, 56, 18, -24), 9.6, 0, 2, false),
    makeFeature(266879719, "Parliament Street Arcade", "Mixed-Use", 25.6176, -33.9582, rectPoly(25.6176, -33.9582, 42, 24, -22), 16.0, 0, 4, false),
    makeFeature(266879720, "Pearson Street Terraces", "Residential", 25.6194, -33.9587, rectPoly(25.6194, -33.9587, 36, 22, -22), 14.2, 0, 4, false),
    makeFeature(266879721, "Westbourne Academic Courts", "Academic", 25.6161, -33.9598, rectPoly(25.6161, -33.9598, 38, 26, -24), 13.5, 0, 3, false),
    makeFeature(266879722, "Strand Street Coastal Lofts", "Commercial", 25.6249, -33.9574, rectPoly(25.6249, -33.9574, 44, 28, -18), 27.2, 0, 8, false),
    makeFeature(266879723, "Victoria Quay Terminal", "Commercial", 25.6258, -33.9598, rectPoly(25.6258, -33.9598, 62, 30, -16), 13.8, 0, 3, false),
    makeFeature(266879724, "Baakens Valley Tech Hub", "Commercial", 25.6226, -33.9629, rectPoly(25.6226, -33.9629, 48, 26, -12), 15.0, 0, 4, false),
    makeFeature(266879725, "Russell Road North Block", "Mixed-Use", 25.6182, -33.9554, rectPoly(25.6182, -33.9554, 48, 28, -20), 21.4, 0, 6, false),
    makeFeature(266879726, "Albany Road Innovation Yard", "Mixed-Use", 25.6157, -33.9549, rectPoly(25.6157, -33.9549, 44, 30, -22), 17.8, 0, 5, false),
  ],
};

// ── Struandale Industrial Corridor (Tier-1 automotive press + logistics)
export const STRUANDALE_PRECINCT: Precinct = {
  id: "struandale",
  city: "Gqeberha (Nelson Mandela Bay)",
  precinct: "Struandale Industrial Corridor",
  center: [25.5465, -33.9362],
  geofence: { minLon: 25.524, maxLon: 25.568, minLat: -33.952, maxLat: -33.92 },
  terrainLabel: "12–64 m ASL",
  terrainSubtitle: "Swartkops Flats & Industrial Shelf",
  terrainHeight(x: number, northM: number) {
    const shelf = 18 / (1 + Math.exp((northM + 240) / 130));
    const swartkops = -9 * Math.exp(-((northM - 320) * (northM - 320)) / 40000);
    const undulation = 2.6 * Math.sin(x / 210) * Math.cos(northM / 240);
    return Math.max(4, 16 + shelf + swartkops + undulation);
  },
  features: [
    makeFeature(911001, "Struandale Press Shop A (900t Hydraulic)", "Industrial", 25.5465, -33.9362, rectPoly(25.5465, -33.9362, 88, 56, -12), 18.5, 0, 2, true),
    makeFeature(911002, "Tier-1 Body Stamp & Assembly Line", "Industrial", 25.5481, -33.9351, lShapePoly(25.5481, -33.9351, 112, 64, 44, 26, -12), 14.2, 0, 1, false),
    makeFeature(911003, "Hydraulic Fluid Pump House B", "Industrial", 25.5452, -33.9354, rectPoly(25.5452, -33.9354, 26, 18, -12), 8.4, 0, 1, true),
    makeFeature(911004, "Cooling Circuit & Flow Skid", "Industrial", 25.5448, -33.937, rectPoly(25.5448, -33.937, 30, 16, -12), 6.2, 0, 1, false),
    makeFeature(911005, "Component Finishing & Coating Hall", "Industrial", 25.5494, -33.9376, rectPoly(25.5494, -33.9376, 72, 40, -12), 13.8, 0, 1, false),
    makeFeature(911006, "Raw Material Coil Yard", "Logistics", 25.5438, -33.9346, rectPoly(25.5438, -33.9346, 64, 42, -12), 11.0, 0, 1, false),
    makeFeature(911007, "Outbound Dispatch & Loading Bays", "Logistics", 25.5472, -33.9385, lShapePoly(25.5472, -33.9385, 84, 38, 30, 14, -12), 9.6, 0, 1, false),
    makeFeature(911008, "Edge Node Rack Room (TPM 2.0)", "Infrastructure", 25.5461, -33.9359, rectPoly(25.5461, -33.9359, 14, 10, -12), 4.8, 0, 1, true),
    makeFeature(911009, "Markman Connector Road Depot", "Logistics", 25.5521, -33.9332, rectPoly(25.5521, -33.9332, 56, 36, -12), 10.4, 0, 1, false),
    makeFeature(911010, "Deal Party Bonded Warehouse", "Logistics", 25.5549, -33.9399, rectPoly(25.5549, -33.9399, 68, 44, -8), 12.6, 0, 1, false),
    makeFeature(911011, "Neave Township Substation", "Infrastructure", 25.5412, -33.9408, rectPoly(25.5412, -33.9408, 18, 14, 0), 7.5, 0, 1, false),
    makeFeature(911012, "Struandale Stormwater Retention Basin", "Civil", 25.5443, -33.9393, lShapePoly(25.5443, -33.9393, 58, 44, 26, 18, -12), 2.2, 0, 0, true),
  ],
};

// ── Additional SA corridors (reference massing from the roadmap)
export const CAPETOWN_PRECINCT: Precinct = {
  id: "capetown",
  city: "Cape Town",
  precinct: "City Bowl & Foreshore",
  center: [18.4241, -33.9249],
  geofence: { minLon: 18.41, maxLon: 18.442, minLat: -33.936, maxLat: -33.912 },
  terrainLabel: "3–195 m ASL",
  terrainSubtitle: "Foreshore Shelf to Table Mountain Slopes",
  terrainHeight(x: number, northM: number) {
    const bowlSlope = Math.max(0, (-x * 0.42 - northM * 0.65 - 120) * 0.24);
    const signalRidge = 34 * Math.exp(-((x + 520) * (x + 520) + (northM - 80) * (northM - 80)) / 220000);
    return Math.max(3, 6 + bowlSlope + signalRidge);
  },
  features: [
    makeFeature(401001, "Portside Tower", "Commercial", 18.4228, -33.9182, rectPoly(18.4228, -33.9182, 44, 38, 32), 139.0, 0, 32, true),
    makeFeature(401002, "1 Thibault Square", "Commercial", 18.4246, -33.9195, rectPoly(18.4246, -33.9195, 42, 42, 32), 127.0, 0, 31, true),
    makeFeature(401003, "Cape Town Civic Centre", "Civic", 18.4292, -33.9212, rectPoly(18.4292, -33.9212, 92, 26, 32), 98.0, 12.0, 22, true),
    makeFeature(401004, "The Foreshore Place", "Mixed-Use", 18.4234, -33.9209, rectPoly(18.4234, -33.9209, 38, 34, 32), 114.0, 0, 34, false),
    makeFeature(401005, "CTICC Convention Hall", "Cultural", 18.4265, -33.9163, lShapePoly(18.4265, -33.9163, 110, 74, 42, 28, 32), 28.0, 0, 4, true),
    makeFeature(401006, "Castle of Good Hope", "Heritage", 18.4278, -33.9258, lShapePoly(18.4278, -33.9258, 96, 92, 24, 24, 14), 14.0, 0, 2, true),
    makeFeature(401007, "Cape Town City Hall", "Heritage", 18.4239, -33.9254, rectPoly(18.4239, -33.9254, 68, 44, 32), 34.0, 0, 4, true),
    makeFeature(401008, "Greenmarket Square Block", "Commercial", 18.4202, -33.9228, rectPoly(18.4202, -33.9228, 52, 44, 32), 46.0, 0, 12, false),
    makeFeature(401009, "Long Street Heritage Strip", "Mixed-Use", 18.4184, -33.9242, rectPoly(18.4184, -33.9242, 46, 26, 32), 24.5, 0, 6, false),
    makeFeature(401010, "Iziko Slave Lodge & Parliament", "Civic", 18.4196, -33.9259, lShapePoly(18.4196, -33.9259, 72, 48, 30, 20, 32), 26.0, 0, 4, true),
    makeFeature(401011, "Bree Street Towers", "Mixed-Use", 18.4208, -33.9194, rectPoly(18.4208, -33.9194, 42, 36, 32), 88.0, 0, 24, false),
    makeFeature(401012, "Kloof Street Edge Apartments", "Residential", 18.4148, -33.9284, rectPoly(18.4148, -33.9284, 54, 32, 28), 32.0, 0, 9, false),
  ],
};

export const JOHANNESBURG_PRECINCT: Precinct = {
  id: "johannesburg",
  city: "Johannesburg",
  precinct: "Sandton Central CBD",
  center: [28.0543, -26.1076],
  geofence: { minLon: 28.042, maxLon: 28.068, minLat: -26.118, maxLat: -26.096 },
  terrainLabel: "1,610–1,648 m ASL",
  terrainSubtitle: "Highveld Ridge & Maude Street Spine",
  terrainHeight(x: number, northM: number) {
    const highveld = 24 + 14 * Math.exp(-(x * x + northM * northM) / 360000);
    const slope = 8 * Math.sin(x / 240) + 6 * Math.cos(northM / 220);
    return Math.max(8, highveld + slope);
  },
  features: [
    makeFeature(501001, "The Leonardo", "Mixed-Use", 28.0559, -26.1059, rectPoly(28.0559, -26.1059, 44, 38, -18), 227.0, 0, 55, true),
    makeFeature(501002, "Sandton City Office Tower", "Commercial", 28.0528, -26.1083, rectPoly(28.0528, -26.1083, 46, 40, -18), 141.0, 0, 32, true),
    makeFeature(501003, "Michelangelo Towers", "Residential", 28.0539, -26.1069, rectPoly(28.0539, -26.1069, 42, 42, -18), 143.0, 0, 34, true),
    makeFeature(501004, "90 Rivonia Road", "Commercial", 28.0554, -26.1092, rectPoly(28.0554, -26.1092, 56, 36, -18), 86.0, 0, 20, false),
    makeFeature(501005, "Discovery Place", "Commercial", 28.0523, -26.1045, lShapePoly(28.0523, -26.1045, 96, 64, 38, 28, -18), 92.0, 0, 18, true),
    makeFeature(501006, "Sandton Convention Centre", "Cultural", 28.0548, -26.1062, rectPoly(28.0548, -26.1062, 74, 52, -18), 38.0, 0, 6, false),
    makeFeature(501007, "Alice Lane Towers", "Commercial", 28.0512, -26.1072, rectPoly(28.0512, -26.1072, 52, 34, -18), 78.0, 0, 18, false),
    makeFeature(501008, "Gautrain Sandton Station", "Civic", 28.057, -26.1084, rectPoly(28.057, -26.1084, 68, 34, -18), 22.0, 0, 3, true),
    makeFeature(501009, "Nelson Mandela Square", "Mixed-Use", 28.0543, -26.1077, lShapePoly(28.0543, -26.1077, 72, 58, 32, 26, -18), 28.0, 0, 5, true),
    makeFeature(501010, "115 West Street", "Commercial", 28.0566, -26.1071, rectPoly(28.0566, -26.1071, 48, 34, -18), 72.0, 0, 16, false),
    makeFeature(501011, "SASOL Place (Katherine St)", "Commercial", 28.0582, -26.1049, rectPoly(28.0582, -26.1049, 64, 42, -18), 64.0, 0, 14, false),
  ],
};

export const DURBAN_PRECINCT: Precinct = {
  id: "durban",
  city: "Durban",
  precinct: "Golden Mile & Civic CBD",
  center: [31.0268, -29.8576],
  geofence: { minLon: 31.012, maxLon: 31.042, minLat: -29.869, maxLat: -29.845 },
  terrainLabel: "3–92 m ASL",
  terrainSubtitle: "Berea Ridge to Indian Ocean Foreshore",
  terrainHeight(x: number, northM: number) {
    const berea = 68 / (1 + Math.exp((x + 180) / 140));
    return Math.max(3, 5 + berea + 4 * Math.sin(northM / 200));
  },
  features: [
    makeFeature(601001, "88 on Field (Pixley KaSeme)", "Commercial", 31.0218, -29.8589, rectPoly(31.0218, -29.8589, 42, 36, 8), 146.0, 0, 35, true),
    makeFeature(601002, "Embassy Building", "Commercial", 31.0238, -29.8594, rectPoly(31.0238, -29.8594, 44, 32, 8), 120.0, 0, 28, true),
    makeFeature(601003, "Durban City Hall", "Heritage", 31.0258, -29.8583, lShapePoly(31.0258, -29.8583, 74, 56, 28, 22, 8), 44.0, 0, 4, true),
    makeFeature(601004, "The Playhouse Complex", "Cultural", 31.0249, -29.8599, rectPoly(31.0249, -29.8599, 58, 38, 8), 26.0, 0, 4, false),
    makeFeature(601005, "Durban ICC Arena", "Cultural", 31.0308, -29.8528, lShapePoly(31.0308, -29.8528, 108, 76, 40, 30, 10), 32.0, 0, 4, true),
    makeFeature(601006, "Golden Mile Beachfront Tower", "Residential", 31.0352, -29.8535, rectPoly(31.0352, -29.8535, 38, 28, 14), 108.0, 0, 30, true),
    makeFeature(601007, "North Beach Marine Suites", "Residential", 31.0344, -29.8511, rectPoly(31.0344, -29.8511, 44, 26, 14), 86.0, 0, 24, false),
    makeFeature(601008, "South Beach Promenade Hotel", "Mixed-Use", 31.0359, -29.8565, rectPoly(31.0359, -29.8565, 48, 28, 14), 94.0, 0, 26, false),
    makeFeature(601009, "Dr Yusuf Dadoo Commercial Block", "Commercial", 31.0196, -29.8576, rectPoly(31.0196, -29.8576, 54, 36, 8), 68.0, 0, 17, false),
    makeFeature(601010, "Workshop Precinct", "Mixed-Use", 31.0279, -29.8562, rectPoly(31.0279, -29.8562, 68, 44, 8), 28.0, 0, 5, false),
  ],
};

export const PRECINCTS: Precinct[] = [
  GQEBERHA_PRECINCT,
  STRUANDALE_PRECINCT,
  CAPETOWN_PRECINCT,
  JOHANNESBURG_PRECINCT,
  DURBAN_PRECINCT,
];

// ── Grounded civil / hydrological audit figures (from the Gqeberha spatial audit)
export const HYDROLOGY = {
  enclosedVolumeM3: 179612,
  activeFootprintM2: 22270,
  runoffCoefficients: { min: 0.82, max: 0.88 },
  siteCoverage: {
    struandale: 0.48,
    "deal-party": 0.42,
    markman: 0.55,
    "coega-idz": 0.44,
  },
  q50Note: "Rational Q50 stormwater runoff method against industrial building site coverages",
} as const;

/** Approx polygon area in m² (shoelace, local meter projection). */
export function polygonAreaM2(ring: number[][]): number {
  const cosLat = Math.cos((ring[0][1] * Math.PI) / 180);
  const mPerDegLon = 111412.84 * cosLat;
  const mPerDegLat = 111132.92;
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const ax = ring[i][0] * mPerDegLon;
    const ay = ring[i][1] * mPerDegLat;
    const bx = ring[i + 1][0] * mPerDegLon;
    const by = ring[i + 1][1] * mPerDegLat;
    sum += ax * by - bx * ay;
  }
  return Math.abs(sum) / 2;
}

export function precinctStats(p: Precinct) {
  let footprint = 0;
  let volume = 0;
  let landmarks = 0;
  for (const f of p.features) {
    const a = polygonAreaM2(f.geometry.coordinates[0]);
    footprint += a;
    volume += a * f.properties.height;
    if (f.properties.landmark) landmarks++;
  }
  return {
    buildings: p.features.length,
    footprintM2: Math.round(footprint),
    enclosedVolumeM3: Math.round(volume),
    landmarks,
    maxLevels: Math.max(...p.features.map((f) => f.properties["building:levels"])),
    maxHeightM: Math.max(...p.features.map((f) => f.properties.height)),
  };
}
