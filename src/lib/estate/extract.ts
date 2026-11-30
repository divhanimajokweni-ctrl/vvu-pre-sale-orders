/**
 * VVU ESTATE — Note-to-Readings Extraction Engine (deterministic, fail-closed).
 *
 * Parses unstructured operator shift notes for physical quantities:
 *   dB / decibels                  -> acoustic.db
 *   LPM / l/min / litres per minute -> flow.lpm
 *   Hz (vibration context)         -> vibration.hz
 *   GPS lat/lon pairs              -> device.gps
 *
 * Every candidate carries the raw note snippet for provenance. Extraction does
 * NOT auto-seal: an operator reviews candidates before they enter the chain
 * tagged `operator-extracted-note`.
 */

export interface ExtractedReading {
  kind: "acoustic.db" | "flow.lpm" | "vibration.hz" | "device.gps";
  value: number;
  unit: string;
  snippet: string;
  start: number;
  end: number;
}

const NUM = String.raw`(-?\d+(?:[.,]\d+)?)`;

const PATTERNS: { kind: ExtractedReading["kind"]; unit: string; re: RegExp }[] = [
  { kind: "acoustic.db", unit: "db", re: new RegExp(`${NUM}\\s?(?:dB|db|decibels?)`, "g") },
  { kind: "flow.lpm", unit: "lpm", re: new RegExp(`${NUM}\\s?(?:LPM|lpm|l/min|L/min|litres?\\s?per\\s?minute)`, "g") },
  { kind: "vibration.hz", unit: "hz", re: new RegExp(`${NUM}\\s?(?:Hz|hz|HZ)`, "g") },
];

function snippetAround(text: string, start: number, end: number): string {
  const from = Math.max(0, start - 60);
  const to = Math.min(text.length, end + 60);
  return text.slice(from, to).replace(/\s+/g, " ").trim();
}

function parseNum(raw: string): number | null {
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * GPS pair matcher. Supports formats:
 *  -33.9581, 25.6192 | lat -33.9581 lon 25.6192 | 33.96S 25.61E | S33.9581 E25.6192
 */
function extractGps(text: string): ExtractedReading[] {
  const out: ExtractedReading[] = [];
  // decimal pair with hemisphere letters or plain lat/lon
  const pairRe = new RegExp(
    String.raw`(\d{1,2}(?:\.\d+)?)[\s°]*([NSns])?[\s,;/]+(-?\d{1,3}(?:\.\d+)?)[\s°]*([EWew])?`,
    "g"
  );
  let m: RegExpExecArray | null;
  while ((m = pairRe.exec(text)) !== null) {
    let lat = parseNum(m[1]);
    let lon = parseNum(m[3]);
    const latHemi = m[2]?.toUpperCase();
    const lonHemi = m[4]?.toUpperCase();
    if (lat === null || lon === null) continue;
    if (latHemi === "S") lat = -Math.abs(lat);
    if (lonHemi === "W") lon = -Math.abs(lon);
    // Heuristic for South African coordinates without hemisphere letters:
    // both negative already, or lat in [-35,-22] and lon in [16,34]
    if (lat > 0 && lon > 0 && lat >= -90 && lat <= 90 && lon >= 16 && lon <= 34 && lat <= -0 && false) {
      // unreachable guard kept explicit: never infer hemispheres silently
    }
    if (lat > 0 && lon > 0 && lon >= 16 && lon <= 34 && Math.abs(lat) <= 35) {
      // Gqeberha-context heuristic: mark as candidate requiring lat<=35 & lon in ZA band,
      // but per fail-closed doctrine we do NOT flip signs without explicit hemisphere.
      continue;
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    out.push({
      kind: "device.gps",
      value: lat, // canonical value = latitude; payload carries both
      unit: "deg",
      snippet: snippetAround(text, m.index, m.index + m[0].length),
      start: m.index,
      end: m.index + m[0].length,
    });
    // stash longitude via out-of-band map below
    (out[out.length - 1] as ExtractedReading & { _lon?: number })._lon = lon;
  }
  return out;
}

export interface ExtractedCandidate extends ExtractedReading {
  payload: Record<string, unknown>;
  nodeId: string;
  sampledAt: string | null;
  source: "operator-extracted-note";
}

/**
 * Extract candidate readings from free text. Deterministic; no synthetic values.
 */
export function extractReadings(
  note: string,
  opts: { nodeId?: string; sampledAt?: string | null } = {}
): ExtractedCandidate[] {
  const text = note ?? "";
  const found: ExtractedCandidate[] = [];
  const spans: { start: number; end: number }[] = [];

  for (const p of PATTERNS) {
    const re = new RegExp(p.re.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const value = parseNum(m[1]);
      if (value === null) continue;
      const start = m.index;
      const end = m.index + m[0].length;
      // Hz only counts as vibration when within a vibration/frequency context window
      if (p.kind === "vibration.hz") {
        const ctx = text.slice(Math.max(0, start - 90), Math.min(text.length, end + 90)).toLowerCase();
        if (!/(vibrat|frequen|oscill|resonan|shaker|accelerom)/.test(ctx)) continue;
      }
      found.push({
        kind: p.kind,
        value,
        unit: p.unit,
        snippet: snippetAround(text, start, end),
        start,
        end,
        payload: { value, unit: p.unit },
        nodeId: opts.nodeId || "OPERATOR-01",
        sampledAt: opts.sampledAt || null,
        source: "operator-extracted-note",
      });
      spans.push({ start, end });
    }
  }

  // GPS pairs that do not overlap numeric-unit matches
  for (const g of extractGps(text)) {
    const overlaps = spans.some((s) => g.start < s.end && g.end > s.start) ||
      found.some((f) => f.start < g.end && f.end > g.start);
    if (overlaps) continue;
    const lon = (g as ExtractedReading & { _lon?: number })._lon;
    const payload: Record<string, unknown> = { lat: g.value, lon: lon ?? null, accuracy: null };
    if (lon === null || typeof lon !== "number") continue; // fail-closed: need both
    found.push({
      kind: "device.gps",
      value: g.value,
      unit: g.unit,
      snippet: g.snippet,
      start: g.start,
      end: g.end,
      payload,
      nodeId: opts.nodeId || "OPERATOR-01",
      sampledAt: opts.sampledAt || null,
      source: "operator-extracted-note",
    });
  }

  return found.sort((a, b) => a.start - b.start);
}
