import { createHash } from "crypto";

/**
 * VVU ESTATE — Deterministic SHA-256 hash-chain primitives.
 *
 * chain_hash_n = SHA256(chain_hash_{n-1} || seq_n || node_id || kind || canonical_json(payload) || received_at)
 *
 * Fail-closed doctrine: missing sensors are sealed as SENSOR_ABSENT states,
 * never populated with synthetic or interpolated values.
 */

export const GENESIS_HASH = createHash("sha256").update("").digest("hex");
// e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855

export const ESTATE_ID = "VVU-GQ-ESTATE-01";
export const ESTATE_PRECINCT = "Struandale Industrial Corridor & PE Central";
export const ESTATE_JURISDICTION = "ZA-EC-NMB";
export const COMPLIANCE_STANDARDS = ["POPIA-Act4-2013", "ISO-IEC-27037-Digital-Evidence"] as const;

/** Deterministic canonical JSON: recursively sorted keys, no whitespace. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((v) => canonicalJson(v)).join(",") + "]";
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(obj[k])).join(",") + "}";
  }
  // Fail-closed: undefined / functions / symbols become null (explicitly visible)
  return "null";
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export interface ChainLinkInput {
  prevHash: string;
  seq: number;
  nodeId: string;
  kind: string;
  payload: unknown;
  receivedAt: string; // ISO 8601 UTC
}

export function computeChainHash(input: ChainLinkInput): string {
  const material = [
    input.prevHash,
    String(input.seq),
    input.nodeId,
    input.kind,
    canonicalJson(input.payload),
    input.receivedAt,
  ].join("|");
  return sha256Hex(material);
}

/** Simulated TPM 2.0 (OPTIGA / PKCS#11) hardware fingerprint for an edge node. */
export function tpmFingerprint(nodeId: string): string {
  const h = sha256Hex(`tpm2.0-optiga-pkcs11:${nodeId}`);
  const parts = h.slice(0, 16).match(/.{4}/g) ?? [];
  return parts.join(":");
}

/** Deterministic audit id. */
export function auditId(seqEnd: number, terminalHash: string): string {
  return `aud_${sha256Hex(`${ESTATE_ID}:${seqEnd}:${terminalHash}`).slice(0, 24)}`;
}

export type EdgeKind = "acoustic.db" | "flow.lpm" | "vibration.hz" | "device.gps" | "operator.note";

export const EDGE_KINDS: EdgeKind[] = ["acoustic.db", "flow.lpm", "vibration.hz", "device.gps", "operator.note"];

export type EventSource = "hardware-attested" | "operator-entered" | "operator-extracted-note";

export const EVENT_SOURCES: EventSource[] = ["hardware-attested", "operator-entered", "operator-extracted-note"];

export interface SealedEvent {
  seq: number;
  nodeId: string;
  kind: EdgeKind;
  payload: Record<string, unknown>;
  source: EventSource;
  receivedAt: string;
  sampledAt: string | null;
  edgeSeq: number | null;
  prevHash: string;
  chainHash: string;
}

/**
 * Fail-closed payload validation. Returns rejection reason or null if valid.
 * Missing sensors are REJECTED — never replaced with synthetic defaults.
 */
export function validatePayload(
  kind: EdgeKind,
  payload: unknown
): { ok: true; clean: Record<string, unknown> } | { ok: false; reason: string; code: "SENSOR_ABSENT_REJECTED" | "INVALID_PAYLOAD" } {
  if (payload === null || payload === undefined || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, reason: "payload must be a JSON object", code: "INVALID_PAYLOAD" };
  }
  const p = payload as Record<string, unknown>;
  if (kind === "device.gps") {
    const lat = p.lat;
    const lon = p.lon;
    if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      return { ok: false, reason: "device.gps requires numeric lat in [-90,90] — SENSOR_ABSENT is never synthesized", code: "SENSOR_ABSENT_REJECTED" };
    }
    if (typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return { ok: false, reason: "device.gps requires numeric lon in [-180,180] — SENSOR_ABSENT is never synthesized", code: "SENSOR_ABSENT_REJECTED" };
    }
    const clean: Record<string, unknown> = { lat, lon };
    if (typeof p.accuracy === "number" && Number.isFinite(p.accuracy)) clean.accuracy = p.accuracy;
    if (typeof p.altitude === "number" && Number.isFinite(p.altitude)) clean.altitude = p.altitude;
    if (typeof p.heading === "number" && Number.isFinite(p.heading)) clean.heading = p.heading;
    if (typeof p.speed === "number" && Number.isFinite(p.speed)) clean.speed = p.speed;
    return { ok: true, clean };
  }
  if (kind === "operator.note") {
    if (typeof p.text !== "string" || p.text.trim().length === 0) {
      return { ok: false, reason: "operator.note requires non-empty text", code: "INVALID_PAYLOAD" };
    }
    return { ok: true, clean: { text: p.text.trim().slice(0, 4000) } };
  }
  // acoustic.db | flow.lpm | vibration.hz
  const value = p.value;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { ok: false, reason: `${kind} requires numeric value — SENSOR_ABSENT is never synthesized`, code: "SENSOR_ABSENT_REJECTED" };
  }
  const clean: Record<string, unknown> = { value };
  clean.unit = kind === "acoustic.db" ? "db" : kind === "flow.lpm" ? "lpm" : "hz";
  if (typeof p.calibrated === "boolean") clean.calibrated = p.calibrated;
  if (typeof p.channel === "string") clean.channel = p.channel.slice(0, 120);
  return { ok: true, clean };
}
