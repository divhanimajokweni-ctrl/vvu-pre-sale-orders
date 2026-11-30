/**
 * VVU ESTATE — PHASE 0 GATE: THE EDGE DATA CONTRACT
 *
 * Contract id : vvu.edge-event
 * Version     : 1.0.0 (immutable envelope; additive only via v2)
 *
 * This module is the SINGLE SOURCE OF TRUTH for every byte that crosses
 * the edge-to-estate boundary. The ingest route, the batch route, the
 * dry-run validator and the JSON Schema distribution endpoint all derive
 * from the registries below — there is no second validation path.
 *
 * Doctrine (fail-closed):
 *   - A missing sensor reading is REJECTED, never synthesized.
 *   - Unknown envelope fields are REJECTED (the mock-VLM era of
 *     hallucinated payload fields is contractually over).
 *   - Rejections are terminal at the ingest boundary.
 *
 * Client-safe: this file imports NO node builtins, so the UI workspace
 * renders the same registries the server enforces.
 */

import type { EdgeKind, EventSource } from "@/lib/estate/chain";

// ───────────────────── CONTRACT IDENTITY ─────────────────────

export const CONTRACT_ID = "vvu.edge-event";
export const CONTRACT_VERSION = 1;
export const CONTRACT_VERSION_STRING = "1.0.0";
export const CONTRACT_SCHEMA_DIALECT = "https://json-schema.org/draft/2020-12/schema";
export const CONTRACT_SCHEMA_URI =
  "https://estate.vvu.org/contracts/vvu.edge-event.v1.schema.json";
export const CONTRACT_HASH_FORMULA =
  "chain_hash_n = SHA256(chain_hash_{n-1} || seq_n || node_id || kind || canonical_json(payload) || received_at)";
export const CONTRACT_RATIFIED_AT = "2026-11-14";
export const CONTRACT_PHASE = "PHASE-0";

/** Future clock-skew guard: sampled_at may not trail server now by more than this. */
export const SAMPLED_AT_MAX_FUTURE_MS = 5 * 60 * 1000;

// ───────────────────── KIND REGISTRY ─────────────────────

export interface KindSpec {
  kind: EdgeKind;
  /** Canonical unit string sealed into the payload (null for non-numeric kinds). */
  unit: string | null;
  /** Required payload property names. */
  requires: string[];
  /** Optional payload property names with constraints. */
  optional: string[];
  /** Documented measurement range for `value`, when numeric. */
  valueRange: [number, number] | null;
  /** Per-kind fail-closed doctrine note. */
  doctrine: string;
}

export const KIND_REGISTRY: KindSpec[] = [
  {
    kind: "acoustic.db",
    unit: "db",
    requires: ["value"],
    optional: ["calibrated", "channel"],
    valueRange: [-10, 200],
    doctrine:
      "Sound-pressure level in dB. Struandale press baseline 64 dB, cavitation spike 91.8 dB. GPIO trip logic consumes sealed values only.",
  },
  {
    kind: "flow.lpm",
    unit: "lpm",
    requires: ["value"],
    optional: ["calibrated", "channel"],
    valueRange: [0, 100000],
    doctrine:
      "Hydraulic flow in litres per minute. A drop to 98.4 LPM under load is the Struandale cavitation signature.",
  },
  {
    kind: "vibration.hz",
    unit: "hz",
    requires: ["value"],
    optional: ["calibrated", "channel"],
    valueRange: [0, 20000],
    doctrine:
      "Dominant vibration frequency in Hz. Walmer perimeter fence-cut signature 415 Hz at 96% operator confidence.",
  },
  {
    kind: "device.gps",
    unit: null,
    requires: ["lat", "lon"],
    optional: ["accuracy", "altitude", "heading", "speed"],
    valueRange: null,
    doctrine:
      "WGS-84 fix. lat in [-90,90], lon in [-180,180]. A fix without coordinates is SENSOR_ABSENT — never interpolated from the last known position.",
  },
  {
    kind: "operator.note",
    unit: null,
    requires: ["text"],
    optional: [],
    valueRange: null,
    doctrine:
      "Free-text field observation, trimmed to 4000 chars. Feeds the note-extraction engine; extracted values are sealed separately with source operator-extracted-note.",
  },
];

export const EDGE_KINDS_V1: EdgeKind[] = KIND_REGISTRY.map((k) => k.kind);
export const EVENT_SOURCES_V1: EventSource[] = [
  "hardware-attested",
  "operator-entered",
  "operator-extracted-note",
];

// ───────────────────── ENVELOPE FIELD MATRIX ─────────────────────

export interface EnvelopeFieldSpec {
  field: string;
  type: string;
  required: boolean;
  constraint: string;
  notes: string;
}

export const ENVELOPE_FIELDS: EnvelopeFieldSpec[] = [
  {
    field: "node_id",
    type: "string",
    required: true,
    constraint: "1-120 chars; ^[A-Za-z0-9._-]+$",
    notes: "Estate node identifier, e.g. GQ-STRUANDALE-01. Chain key material.",
  },
  {
    field: "kind",
    type: "string enum",
    required: true,
    constraint: EDGE_KINDS_V1.join(" | "),
    notes: "Modality whitelist. Outside the list = REJECTED_UNKNOWN_KIND.",
  },
  {
    field: "payload",
    type: "object",
    required: true,
    constraint: "kind-specific; see KIND REGISTRY",
    notes: "Cleaned before sealing; unknown payload keys are dropped, required keys are enforced fail-closed.",
  },
  {
    field: "source",
    type: "string enum",
    required: false,
    constraint: EVENT_SOURCES_V1.join(" | "),
    notes: "Omitted defaults to hardware-attested. Explicit is recommended — the chain records provenance verbatim.",
  },
  {
    field: "sampled_at",
    type: "string (ISO 8601)",
    required: false,
    constraint: "parseable date-time; <= 5 min in the future",
    notes: "Device/operator sample time. Store-and-forward backlog is detected from this field.",
  },
  {
    field: "edge_seq",
    type: "integer",
    required: false,
    constraint: ">= 0",
    notes: "Node-local monotonic sequence. Survives the offline queue; reconciliation aid.",
  },
  {
    field: "node_signature",
    type: "string",
    required: false,
    constraint: "^ed25519:[A-Za-z0-9+/=]{80,120}$",
    notes: "Reserved Phase 1 slot: Ed25519 signature over canonical envelope. Format enforced now, trust anchor lands with node TPM attestation.",
  },
];

export const ALLOWED_ENVELOPE_FIELDS: string[] = ENVELOPE_FIELDS.map((f) => f.field);

// ───────────────────── ERROR TAXONOMY ─────────────────────

export interface ErrorCodeSpec {
  code: string;
  http: number;
  meaning: string;
  operatorAction: string;
}

export const ERROR_CODES: ErrorCodeSpec[] = [
  { code: "INVALID_JSON", http: 400, meaning: "Request body is not valid JSON.", operatorAction: "Fix serializer; never retry blind." },
  { code: "REJECTED_INVALID_ENVELOPE", http: 400, meaning: "Packet is not a JSON object.", operatorAction: "Send the v1 envelope object." },
  { code: "REJECTED_UNKNOWN_FIELD", http: 400, meaning: "Envelope carries a field outside the v1 matrix.", operatorAction: "Remove the field or upgrade to contract v2 — additive fields are a version event." },
  { code: "REJECTED_INVALID_NODE", http: 400, meaning: "node_id missing, non-string, or outside ^[A-Za-z0-9._-]+$.", operatorAction: "Provision node id in FieldKit; daemon env NODE_ID." },
  { code: "REJECTED_UNKNOWN_KIND", http: 400, meaning: "kind outside the whitelisted modality set.", operatorAction: "Use the five registered kinds only." },
  { code: "REJECTED_INVALID_SOURCE", http: 400, meaning: "source outside the provenance enum.", operatorAction: "hardware-attested / operator-entered / operator-extracted-note." },
  { code: "REJECTED_INVALID_SAMPLED_AT", http: 400, meaning: "sampled_at not an ISO 8601 date-time.", operatorAction: "Send RFC 3339 UTC timestamps from the device clock." },
  { code: "REJECTED_SAMPLED_AT_FUTURE", http: 400, meaning: "sampled_at trails server now by > 5 min.", operatorAction: "Fix device clock (NTP); the estate does not seal readings from the future." },
  { code: "REJECTED_INVALID_EDGE_SEQ", http: 400, meaning: "edge_seq not a non-negative integer.", operatorAction: "Reset the node-local counter contract." },
  { code: "REJECTED_INVALID_SIGNATURE", http: 400, meaning: "node_signature present but not ed25519:<base64>.", operatorAction: "Sign the canonical envelope or omit the field until Phase 1." },
  { code: "SENSOR_ABSENT_REJECTED", http: 422, meaning: "Numeric modality without a finite value, or gps without coordinates.", operatorAction: "Repair the sensor or seal an explicit absence state — never synthesize." },
  { code: "PAYLOAD_RANGE_REJECTED", http: 422, meaning: "Value outside the documented physical range for the kind.", operatorAction: "Recalibrate; the estate does not seal impossible physics." },
  { code: "INVALID_PAYLOAD", http: 422, meaning: "Structurally invalid payload object (wrong types, empty note, extra keys).", operatorAction: "Validate against /api/contracts/edge-event-v1 before queueing." },
  { code: "SEAL_FAILED", http: 500, meaning: "Chain append failed server-side.", operatorAction: "Retry with backoff — safe: nothing was sealed." },
  { code: "REJECTED_INVALID_EDGE_KEY", http: 403, meaning: "x-edge-key unknown, stale, or rotated.", operatorAction: "Reveal/rotate in FieldKit; update daemon env; restart service." },
  { code: "REJECTED_EMPTY_BATCH", http: 400, meaning: "Batch endpoint called with zero events.", operatorAction: "Skip the call when the local queue is empty." },
];

export function httpStatusForCode(code: string): number {
  const spec = ERROR_CODES.find((c) => c.code === code);
  return spec ? spec.http : 400;
}

// ───────────────────── VALIDATION ENGINE ─────────────────────

export interface ContractIssue {
  field: string;
  code: string;
  message: string;
}

export interface ValidatedEdgeEventV1 {
  node_id: string;
  kind: EdgeKind;
  payload: Record<string, unknown>;
  source: EventSource;
  sampled_at: string | null;
  edge_seq: number | null;
  node_signature: string | null;
}

export type ContractVerdict =
  | { ok: true; event: ValidatedEdgeEventV1; warnings: string[] }
  | { ok: false; code: string; reason: string; issues: ContractIssue[]; httpStatus: number };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

const NODE_ID_PATTERN = /^[A-Za-z0-9._-]+$/;
const SIGNATURE_PATTERN = /^ed25519:[A-Za-z0-9+/=]{80,120}$/;

function reject(
  code: string,
  reason: string,
  issues: ContractIssue[]
): { ok: false; code: string; reason: string; issues: ContractIssue[]; httpStatus: number } {
  return { ok: false, code, reason, issues, httpStatus: httpStatusForCode(code) };
}

/** Numeric payload builder shared by acoustic.db / flow.lpm / vibration.hz. */
function validateNumericPayload(
  kindSpec: KindSpec,
  payload: Record<string, unknown>,
  issues: ContractIssue[]
): { ok: true; clean: Record<string, unknown> } | { ok: false } {
  const value = payload.value;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    issues.push({
      field: "payload.value",
      code: "SENSOR_ABSENT_REJECTED",
      message: `${kindSpec.kind} requires a finite numeric value — SENSOR_ABSENT is never synthesized`,
    });
    return { ok: false };
  }
  if (kindSpec.valueRange) {
    const [min, max] = kindSpec.valueRange;
    if (value < min || value > max) {
      issues.push({
        field: "payload.value",
        code: "PAYLOAD_RANGE_REJECTED",
        message: `value ${value} outside documented range [${min}, ${max}] for ${kindSpec.kind}`,
      });
      return { ok: false };
    }
  }
  const clean: Record<string, unknown> = { value, unit: kindSpec.unit };
  if (typeof payload.calibrated === "boolean") clean.calibrated = payload.calibrated;
  if (typeof payload.channel === "string") clean.channel = payload.channel.slice(0, 120);
  return { ok: true, clean };
}

function validateGpsPayload(
  payload: Record<string, unknown>,
  issues: ContractIssue[]
): { ok: true; clean: Record<string, unknown> } | { ok: false } {
  const lat = payload.lat;
  const lon = payload.lon;
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    issues.push({
      field: "payload.lat",
      code: "SENSOR_ABSENT_REJECTED",
      message: "device.gps requires finite lat in [-90,90] — a fix without coordinates is never interpolated",
    });
    return { ok: false };
  }
  if (typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    issues.push({
      field: "payload.lon",
      code: "SENSOR_ABSENT_REJECTED",
      message: "device.gps requires finite lon in [-180,180] — a fix without coordinates is never interpolated",
    });
    return { ok: false };
  }
  const clean: Record<string, unknown> = { lat, lon };
  if (typeof payload.accuracy === "number" && Number.isFinite(payload.accuracy) && payload.accuracy >= 0) {
    clean.accuracy = payload.accuracy;
  }
  if (typeof payload.altitude === "number" && Number.isFinite(payload.altitude)) {
    clean.altitude = payload.altitude;
  }
  if (typeof payload.heading === "number" && Number.isFinite(payload.heading) && payload.heading >= 0 && payload.heading <= 360) {
    clean.heading = payload.heading;
  }
  if (typeof payload.speed === "number" && Number.isFinite(payload.speed) && payload.speed >= 0) {
    clean.speed = payload.speed;
  }
  return { ok: true, clean };
}

function validateNotePayload(
  payload: Record<string, unknown>,
  issues: ContractIssue[]
): { ok: true; clean: Record<string, unknown> } | { ok: false } {
  const text = payload.text;
  if (typeof text !== "string" || text.trim().length === 0) {
    issues.push({
      field: "payload.text",
      code: "INVALID_PAYLOAD",
      message: "operator.note requires non-empty text",
    });
    return { ok: false };
  }
  const trimmed = text.trim();
  if (trimmed.length > 4000) {
    issues.push({
      field: "payload.text",
      code: "PAYLOAD_RANGE_REJECTED",
      message: `note text exceeds 4000 chars (${trimmed.length})`,
    });
    return { ok: false };
  }
  return { ok: true, clean: { text: trimmed } };
}

/**
 * THE single validation path for vvu.edge-event v1.
 * Used by /api/edge/ingest, /api/edge/batch and the dry-run validator.
 */
export function validateEdgeEventV1(raw: unknown): ContractVerdict {
  // 1) Envelope shape.
  if (!isPlainObject(raw)) {
    return reject("REJECTED_INVALID_ENVELOPE", "event packet must be a JSON object", [
      { field: "$", code: "REJECTED_INVALID_ENVELOPE", message: `expected object, got ${raw === null ? "null" : Array.isArray(raw) ? "array" : typeof raw}` },
    ]);
  }
  const envelope = raw;
  const issues: ContractIssue[] = [];

  // 2) Unknown envelope fields — the contract is closed.
  const unknownFields = Object.keys(envelope).filter((k) => !ALLOWED_ENVELOPE_FIELDS.includes(k));
  for (const f of unknownFields) {
    issues.push({
      field: f,
      code: "REJECTED_UNKNOWN_FIELD",
      message: `field "${f}" is outside the vvu.edge-event v1 envelope — additive fields are a contract-version event`,
    });
  }
  if (unknownFields.length > 0) {
    return reject("REJECTED_UNKNOWN_FIELD", `unknown envelope field(s): ${unknownFields.join(", ")}`, issues);
  }

  // 3) node_id.
  if (typeof envelope.node_id !== "string" || envelope.node_id.trim().length === 0) {
    return reject("REJECTED_INVALID_NODE", "node_id required (string)", [
      { field: "node_id", code: "REJECTED_INVALID_NODE", message: "node_id is required and must be a non-empty string" },
    ]);
  }
  const nodeId = envelope.node_id.trim();
  if (nodeId.length > 120 || !NODE_ID_PATTERN.test(nodeId)) {
    return reject("REJECTED_INVALID_NODE", "node_id must match ^[A-Za-z0-9._-]+$ and be <= 120 chars", [
      { field: "node_id", code: "REJECTED_INVALID_NODE", message: `node_id "${nodeId.slice(0, 40)}…" fails ^[A-Za-z0-9._-]+$` },
    ]);
  }

  // 4) kind.
  if (typeof envelope.kind !== "string" || !EDGE_KINDS_V1.includes(envelope.kind as EdgeKind)) {
    return reject(
      "REJECTED_UNKNOWN_KIND",
      `unknown kind ${JSON.stringify(envelope.kind ?? null)} — must be one of ${EDGE_KINDS_V1.join(" | ")}`,
      [{ field: "kind", code: "REJECTED_UNKNOWN_KIND", message: `kind ${JSON.stringify(envelope.kind ?? null)} is not registered in the v1 modality whitelist` }]
    );
  }
  const kind = envelope.kind as EdgeKind;
  const kindSpec = KIND_REGISTRY.find((k) => k.kind === kind)!;

  // 5) payload.
  if (!isPlainObject(envelope.payload)) {
    return reject("INVALID_PAYLOAD", "payload must be a JSON object", [
      { field: "payload", code: "INVALID_PAYLOAD", message: "payload is required and must be a JSON object" },
    ]);
  }
  const payload = envelope.payload;
  let clean: Record<string, unknown>;
  if (kindSpec.unit !== null) {
    const verdict = validateNumericPayload(kindSpec, payload, issues);
    if (!verdict.ok) return reject(issues[issues.length - 1].code, issues[issues.length - 1].message, issues);
    clean = verdict.clean;
  } else if (kind === "device.gps") {
    const verdict = validateGpsPayload(payload, issues);
    if (!verdict.ok) return reject(issues[issues.length - 1].code, issues[issues.length - 1].message, issues);
    clean = verdict.clean;
  } else {
    const verdict = validateNotePayload(payload, issues);
    if (!verdict.ok) return reject(issues[issues.length - 1].code, issues[issues.length - 1].message, issues);
    clean = verdict.clean;
  }

  // 6) source (optional, defaults to hardware-attested).
  const warnings: string[] = [];
  let source: EventSource = "hardware-attested";
  if (envelope.source !== undefined && envelope.source !== null) {
    if (typeof envelope.source !== "string" || !EVENT_SOURCES_V1.includes(envelope.source as EventSource)) {
      return reject("REJECTED_INVALID_SOURCE", `source must be one of ${EVENT_SOURCES_V1.join(" | ")}`, [
        { field: "source", code: "REJECTED_INVALID_SOURCE", message: `source ${JSON.stringify(envelope.source)} is outside the provenance enum` },
      ]);
    }
    source = envelope.source as EventSource;
  } else {
    warnings.push("source omitted — defaulted to hardware-attested; explicit provenance is recommended");
  }

  // 7) sampled_at (optional; future-skew guard).
  let sampledAt: string | null = null;
  if (envelope.sampled_at !== undefined && envelope.sampled_at !== null) {
    if (typeof envelope.sampled_at !== "string") {
      return reject("REJECTED_INVALID_SAMPLED_AT", "sampled_at must be an ISO 8601 string", [
        { field: "sampled_at", code: "REJECTED_INVALID_SAMPLED_AT", message: "sampled_at must be a string (RFC 3339)" },
      ]);
    }
    const d = new Date(envelope.sampled_at);
    if (Number.isNaN(d.getTime())) {
      return reject("REJECTED_INVALID_SAMPLED_AT", "sampled_at must be an ISO 8601 string", [
        { field: "sampled_at", code: "REJECTED_INVALID_SAMPLED_AT", message: `sampled_at "${envelope.sampled_at}" is not parseable` },
      ]);
    }
    const skew = d.getTime() - Date.now();
    if (skew > SAMPLED_AT_MAX_FUTURE_MS) {
      return reject(
        "REJECTED_SAMPLED_AT_FUTURE",
        `sampled_at trails server now by ${Math.round(skew / 60000)} min (limit 5) — fix device clock`,
        [{ field: "sampled_at", code: "REJECTED_SAMPLED_AT_FUTURE", message: `sampled_at is ${Math.round(skew / 1000)}s in the future; estate does not seal readings from the future` }]
      );
    }
    sampledAt = d.toISOString();
  }

  // 8) edge_seq (optional).
  let edgeSeq: number | null = null;
  if (envelope.edge_seq !== undefined && envelope.edge_seq !== null) {
    if (typeof envelope.edge_seq !== "number" || !Number.isInteger(envelope.edge_seq) || envelope.edge_seq < 0) {
      return reject("REJECTED_INVALID_EDGE_SEQ", "edge_seq must be a non-negative integer", [
        { field: "edge_seq", code: "REJECTED_INVALID_EDGE_SEQ", message: "edge_seq must be an integer >= 0" },
      ]);
    }
    edgeSeq = envelope.edge_seq;
  }

  // 9) node_signature (optional; format enforced, trust anchored in Phase 1).
  let nodeSignature: string | null = null;
  if (envelope.node_signature !== undefined && envelope.node_signature !== null) {
    if (typeof envelope.node_signature !== "string" || !SIGNATURE_PATTERN.test(envelope.node_signature)) {
      return reject("REJECTED_INVALID_SIGNATURE", "node_signature must match ^ed25519:<base64>$", [
        { field: "node_signature", code: "REJECTED_INVALID_SIGNATURE", message: "signature envelope must be ed25519:<88-char base64>" },
      ]);
    }
    nodeSignature = envelope.node_signature;
  }

  return {
    ok: true,
    event: {
      node_id: nodeId,
      kind,
      payload: clean,
      source,
      sampled_at: sampledAt,
      edge_seq: edgeSeq,
      node_signature: nodeSignature,
    },
    warnings,
  };
}

// ───────────────────── JSON SCHEMA 2020-12 DISTRIBUTION ─────────────────────

/** Per-kind payload schema, generated from the SAME registry the validator enforces. */
function payloadSchemaFor(spec: KindSpec): Record<string, unknown> {
  if (spec.unit !== null) {
    const [min, max] = spec.valueRange ?? [-Infinity, Infinity];
    return {
      type: "object",
      additionalProperties: false,
      required: spec.requires,
      properties: {
        value: { type: "number", minimum: min, maximum: max, description: `${spec.kind} reading (${spec.unit})` },
        calibrated: { type: "boolean" },
        channel: { type: "string", maxLength: 120 },
      },
    };
  }
  if (spec.kind === "device.gps") {
    return {
      type: "object",
      additionalProperties: false,
      required: spec.requires,
      properties: {
        lat: { type: "number", minimum: -90, maximum: 90 },
        lon: { type: "number", minimum: -180, maximum: 180 },
        accuracy: { type: "number", minimum: 0 },
        altitude: { type: "number", minimum: -1000, maximum: 10000 },
        heading: { type: "number", minimum: 0, maximum: 360 },
        speed: { type: "number", minimum: 0 },
      },
    };
  }
  return {
    type: "object",
    additionalProperties: false,
    required: spec.requires,
    properties: {
      text: { type: "string", minLength: 1, maxLength: 4000 },
    },
  };
}

/**
 * The machine-readable contract document. Edge nodes fetch this at boot
 * (GET /api/contracts/edge-event-v1) and pin it; CI gates against it.
 */
export function edgeEventJsonSchemaV1(): Record<string, unknown> {
  return {
    $schema: CONTRACT_SCHEMA_DIALECT,
    $id: CONTRACT_SCHEMA_URI,
    title: "VVU Edge Event Packet — vvu.edge-event v1",
    description:
      "Phase 0 data contract for the Kariega Protocol mesh. Fail-closed: missing sensor readings are rejected, never synthesized. This document is generated from the same registries the runtime validator enforces.",
    type: "object",
    additionalProperties: false,
    required: ["node_id", "kind", "payload"],
    properties: {
      node_id: {
        type: "string",
        minLength: 1,
        maxLength: 120,
        pattern: "^[A-Za-z0-9._-]+$",
        description: "Estate node identifier (chain key material).",
      },
      kind: { enum: EDGE_KINDS_V1, description: "Modality whitelist." },
      payload: {
        type: "object",
        description: "Kind-specific measurement envelope. See allOf guards below.",
      },
      source: { enum: EVENT_SOURCES_V1, default: "hardware-attested" },
      sampled_at: { type: "string", format: "date-time", description: "Device sample time; must not trail server now by more than 5 minutes." },
      edge_seq: { type: "integer", minimum: 0, description: "Node-local monotonic sequence (store-and-forward)." },
      node_signature: {
        type: "string",
        pattern: "^ed25519:[A-Za-z0-9+/=]{80,120}$",
        description: "Reserved Phase 1: Ed25519 over the canonical envelope.",
      },
    },
    allOf: KIND_REGISTRY.map((spec) => ({
      if: { properties: { kind: { const: spec.kind } }, required: ["kind"] },
      then: { properties: { payload: payloadSchemaFor(spec) } },
    })),
    "x-vvu-contract": {
      id: CONTRACT_ID,
      version: CONTRACT_VERSION_STRING,
      ratified: CONTRACT_RATIFIED_AT,
      phase: CONTRACT_PHASE,
      hash_formula: CONTRACT_HASH_FORMULA,
      genesis: "SHA256(\"\") = e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      doctrine: "FAIL-CLOSED · NO SYNTHETIC DATA · REJECTIONS ARE TERMINAL",
    },
  };
}

// ───────────────────── CONTRACT META (UI + receipts) ─────────────────────

export const CONTRACT_META = {
  id: CONTRACT_ID,
  version: CONTRACT_VERSION,
  version_string: CONTRACT_VERSION_STRING,
  dialect: CONTRACT_SCHEMA_DIALECT,
  schema_uri: CONTRACT_SCHEMA_URI,
  hash_formula: CONTRACT_HASH_FORMULA,
  ratified_at: CONTRACT_RATIFIED_AT,
  phase: CONTRACT_PHASE,
  kinds: KIND_REGISTRY.length,
  envelope_fields: ENVELOPE_FIELDS.length,
  error_codes: ERROR_CODES.length,
};
