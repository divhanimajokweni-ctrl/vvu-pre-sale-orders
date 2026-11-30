/**
 * VVU ESTATE — PHASE 0 GOLDEN VECTOR SUITE (vvu.edge-event v1)
 *
 * 12 fixtures that pin the contract at its edges. Every ingest deployment,
 * every daemon firmware build and every schema regression gate runs this
 * suite through /api/contracts/validate before it may talk to the ledger.
 *
 * Timestamps are generated relative to Date.now() so the suite never goes
 * stale against the future-skew guard.
 *
 * Provenance: the seal vectors carry the real Gqeberha reference values —
 * Struandale press cavitation (91.8 dB spike / 98.4 LPM drop), Walmer
 * perimeter fence-cut (415 Hz).
 */

import type { ContractIssue } from "@/lib/estate/contract";

export interface GoldenVector {
  id: string;
  name: string;
  expect: "seal" | "reject";
  /** For rejects: the exact rejection code the engine must return. */
  expectedCode?: string;
  /** Raw packet exactly as the edge would serialize it. */
  packet: unknown;
  rationale: string;
}

function minutesAgo(min: number): string {
  return new Date(Date.now() - min * 60_000).toISOString();
}

function futureIso(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

export function goldenVectorsV1(): GoldenVector[] {
  return [
    // ── SEAL VECTORS: the mesh must accept these ──
    {
      id: "GV-01",
      name: "Struandale cavitation spike (91.8 dB)",
      expect: "seal",
      packet: {
        node_id: "GQ-STRUANDALE-01",
        kind: "acoustic.db",
        payload: { value: 91.8, calibrated: true, channel: "PRESS-L2-HYD" },
        sampled_at: minutesAgo(1),
        source: "hardware-attested",
        edge_seq: 4401,
      },
      rationale: "Baseline 64 dB -> 91.8 dB spike is the cavitation signature; GPIO trip window < 40 ms consumes sealed values only.",
    },
    {
      id: "GV-02",
      name: "Walmer perimeter fence-cut (415 Hz)",
      expect: "seal",
      packet: {
        node_id: "GQ-WALMER-PERIM-02",
        kind: "vibration.hz",
        payload: { value: 415, calibrated: true, channel: "FENCE-EAST-SEG7" },
        sampled_at: minutesAgo(2),
        source: "hardware-attested",
        edge_seq: 1180,
      },
      rationale: "415 Hz dominant frequency is the fence-cut signature at 96% operator confidence.",
    },
    {
      id: "GV-03",
      name: "Hydraulic flow collapse (98.4 LPM)",
      expect: "seal",
      packet: {
        node_id: "GQ-STRUANDALE-01",
        kind: "flow.lpm",
        payload: { value: 98.4, calibrated: true, channel: "PRESS-L2-FLOW" },
        sampled_at: minutesAgo(1),
        source: "hardware-attested",
        edge_seq: 4402,
      },
      rationale: "Flow drop to 98.4 LPM under load corroborates the acoustic spike — dual-witness pair.",
    },
    {
      id: "GV-04",
      name: "Operator field note (extracted source)",
      expect: "seal",
      packet: {
        node_id: "OPERATOR-01",
        kind: "operator.note",
        payload: { text: "Press L2 restarted 06:12 SAST; cavity 3 temperature nominal, acoustic trace clean until 06:47 spike." },
        sampled_at: minutesAgo(3),
        source: "operator-extracted-note",
        edge_seq: 77,
      },
      rationale: "Free-text provenance enters the chain verbatim; the extraction engine seals derived readings separately.",
    },
    {
      id: "GV-05",
      name: "Patrol GPS fix with accuracy",
      expect: "seal",
      packet: {
        node_id: "PATROL-Vehicle-03",
        kind: "device.gps",
        payload: { lat: -33.9581, lon: 25.6192, accuracy: 8.2, speed: 12.4, heading: 96.5 },
        sampled_at: minutesAgo(1),
        source: "hardware-attested",
        edge_seq: 20555,
      },
      rationale: "Gqeberha precinct fix (-33.9581, 25.6192). Coordinates present — no interpolation.",
    },

    // ── REJECT VECTORS: the mesh must refuse these, with exact codes ──
    {
      id: "GV-06",
      name: "SENSOR_ABSENT doctrine violation (missing value)",
      expect: "reject",
      expectedCode: "SENSOR_ABSENT_REJECTED",
      packet: {
        node_id: "GQ-STRUANDALE-01",
        kind: "flow.lpm",
        payload: { calibrated: true },
        sampled_at: minutesAgo(1),
        source: "hardware-attested",
      },
      rationale: "The sensor was offline; the daemon must seal an absence state, never synthesize a value. The estate refuses to invent one.",
    },
    {
      id: "GV-07",
      name: "Unknown modality (thermal.c)",
      expect: "reject",
      expectedCode: "REJECTED_UNKNOWN_KIND",
      packet: {
        node_id: "GQ-STRUANDALE-01",
        kind: "thermal.c",
        payload: { value: 61.5 },
        sampled_at: minutesAgo(1),
      },
      rationale: "Thermal imaging is a Phase 2 modality. Until it is registered in a ratified contract version, the mesh cannot seal it.",
    },
    {
      id: "GV-08",
      name: "Impossible physics (480 dB)",
      expect: "reject",
      expectedCode: "PAYLOAD_RANGE_REJECTED",
      packet: {
        node_id: "GQ-STRUANDALE-01",
        kind: "acoustic.db",
        payload: { value: 480, calibrated: true },
        sampled_at: minutesAgo(1),
        source: "hardware-attested",
      },
      rationale: "480 dB exceeds the documented range [-10, 200] and physics. Recalibrate — the estate does not seal impossible readings.",
    },
    {
      id: "GV-09",
      name: "Reading from the future (+1 h skew)",
      expect: "reject",
      expectedCode: "REJECTED_SAMPLED_AT_FUTURE",
      packet: {
        node_id: "GQ-STRUANDALE-01",
        kind: "acoustic.db",
        payload: { value: 74.2, calibrated: true },
        sampled_at: futureIso(60 * 60_000),
        source: "hardware-attested",
      },
      rationale: "Device clock drifted > 5 min ahead. The estate does not seal readings timestamped in the future — fix NTP, then replay.",
    },
    {
      id: "GV-10",
      name: "Hallucinated envelope field (confidence)",
      expect: "reject",
      expectedCode: "REJECTED_UNKNOWN_FIELD",
      packet: {
        node_id: "GQ-STRUANDALE-01",
        kind: "acoustic.db",
        payload: { value: 74.2, calibrated: true },
        confidence: 0.94,
        sampled_at: minutesAgo(1),
        source: "hardware-attested",
      },
      rationale: "The mock-VLM era injected invented fields into packets. The v1 envelope is closed: additive fields are a contract-version event, not a free mutation.",
    },
    {
      id: "GV-11",
      name: "Malformed node_id (space + slash)",
      expect: "reject",
      expectedCode: "REJECTED_INVALID_NODE",
      packet: {
        node_id: "GQ STRU/01",
        kind: "acoustic.db",
        payload: { value: 74.2, calibrated: true },
        sampled_at: minutesAgo(1),
        source: "hardware-attested",
      },
      rationale: "node_id is chain key material; the charset ^[A-Za-z0-9._-]+$ keeps hash inputs canonical across the fleet.",
    },
    {
      id: "GV-12",
      name: "Non-object packet (bare string)",
      expect: "reject",
      expectedCode: "REJECTED_INVALID_ENVELOPE",
      packet: "sensor reading 74.2 dB all good",
      rationale: "A daemon that ships prose instead of JSON gets a structural rejection, not a guess about intent.",
    },
  ];
}

/** Evaluate a suite run row: did the engine verdict match the fixture expectation? */
export function judgeVector(
  vector: GoldenVector,
  engine: { valid: boolean; code?: string | null }
): { pass: boolean; detail: string } {
  if (vector.expect === "seal") {
    const pass = engine.valid;
    return {
      pass,
      detail: pass ? "accepted as expected" : `expected seal, engine rejected with ${engine.code ?? "unknown"}`,
    };
  }
  const pass = !engine.valid && engine.code === vector.expectedCode;
  return {
    pass,
    detail: pass
      ? `rejected with ${vector.expectedCode} as expected`
      : `expected ${vector.expectedCode}, engine said ${engine.valid ? "valid" : engine.code ?? "unknown"}`,
  };
}

export interface SuiteRow {
  id: string;
  name: string;
  expect: "seal" | "reject";
  pass: boolean;
  detail: string;
  issues: ContractIssue[];
}

export interface SuiteResult {
  rows: SuiteRow[];
  total: number;
  passed: number;
  gatePass: boolean;
}
