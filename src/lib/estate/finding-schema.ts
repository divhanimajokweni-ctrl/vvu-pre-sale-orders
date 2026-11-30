/**
 * VVU ESTATE — Phase 1: the Finding schema gate.
 *
 * The single source of truth for what may become evidence. Mirrors
 * schemas/finding.schema.json (draft 2020-12, $id urn:vvu:schema:finding:0.1.0)
 * as a hand-rolled structural validator — no ajv dependency, one small module,
 * same fail-closed discipline as the rest of the estate.
 *
 * THE RULES (from the evidence-first rebuild critique):
 *   1. No finding without a bound artifact (artifact.hash = 64 hex chars).
 *   2. Provenance is first-class: source_type ∈ {simulated,measured,attested,reproduced}
 *      × environment ∈ {production,staging,test,simulation}.
 *   3. A SIMULATED finding can NEVER leave `candidate` status — enforced by
 *      schema condition, so the Phase 0 exit criterion ("nothing on screen
 *      implies more than the system actually did") holds structurally.
 *   4. `reproduced` status requires: production environment, measured/attested/
 *      reproduced source, a cross_check block, and a reproduction block.
 *   5. POPIA: personal data lives behind an opaque pointer (personal_data_ref),
 *      never inline. Only commitments (hashes) reach the immutable chain.
 *   6. Chain eligibility is a separate, stricter rule (chainEligible) — the
 *      "garbage in, permanent record" guard. An invalid finding cannot be
 *      created; a valid-but-unproven finding cannot be committed.
 */

// ── Types (mirrored from the schema) ─────────────────────────────────────────

export type ProvenanceSourceType = "simulated" | "measured" | "attested" | "reproduced";
export type ProvenanceEnvironment = "production" | "staging" | "test" | "simulation";
export type FindingStatus = "candidate" | "captured" | "reproduced" | "failed";
export type AssetType =
  | "water_meter" | "energy_meter" | "camera" | "gate"
  | "supplier" | "vehicle" | "tank" | "pump" | "other";
export type MethodType =
  | "direct_measurement" | "cross_check" | "agent_reproduction"
  | "third_party_verification" | "manual_inspection";
export type ObserverType = "device" | "agent" | "human" | "service";

export interface FindingClaim {
  statement: string;
  scope: string;
}

export interface FindingAssetAnchor {
  asset_id: string;
  asset_type: AssetType;
  location?: string;
}

export interface FindingArtifact {
  hash: string;
  hash_algorithm: "sha256";
  content_type: string;
  size_bytes: number;
  storage_ref?: string;
}

export interface FindingMethod {
  type: MethodType;
  description: string;
  tool_id?: string;
  tool_firmware?: string;
}

export interface FindingObserver {
  identity: string;
  type: ObserverType;
  key_id?: string;
}

export interface FindingAttestation {
  device_key_id?: string;
  firmware_hash?: string;
  signed_payload?: string;
  verification_result?: "valid" | "invalid" | "unverifiable";
}

export interface FindingCrossCheck {
  retest_observer: string;
  retest_timestamp: string;
  result: "reproduced" | "not_reproduced" | "partial";
  retest_artifact_hash?: string;
}

export interface FindingProvenance {
  source_type: ProvenanceSourceType;
  environment: ProvenanceEnvironment;
  attestation?: FindingAttestation;
  cross_check?: FindingCrossCheck;
}

export interface FindingReproduction {
  reproduced_by: string;
  reproduced_at: string;
  reproduction_artifact_hash?: string;
}

export interface Finding {
  finding_id: string;
  schema_version: "0.1.0";
  claim: FindingClaim;
  asset_anchor: FindingAssetAnchor;
  artifact: FindingArtifact;
  method: FindingMethod;
  observer: FindingObserver;
  timestamp: string;
  status: FindingStatus;
  provenance: FindingProvenance;
  personal_data_ref?: string;
  reproduction?: FindingReproduction;
}

export interface ValidationResult {
  ok: boolean;
  /** Machine-readable code for the FIRST violation (fail-closed, stops at first). */
  code?: string;
  /** Human-readable path + reason. */
  reason?: string;
}

const HEX64 = /^[a-f0-9]{64}$/;
const FINDING_ID = /^f_[a-f0-9]{32}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const ASSET_TYPES: AssetType[] = ["water_meter", "energy_meter", "camera", "gate", "supplier", "vehicle", "tank", "pump", "other"];
const METHOD_TYPES: MethodType[] = ["direct_measurement", "cross_check", "agent_reproduction", "third_party_verification", "manual_inspection"];
const OBSERVER_TYPES: ObserverType[] = ["device", "agent", "human", "service"];
const SOURCE_TYPES: ProvenanceSourceType[] = ["simulated", "measured", "attested", "reproduced"];
const ENVIRONMENTS: ProvenanceEnvironment[] = ["production", "staging", "test", "simulation"];

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): v is string {
  return typeof v === "string";
}

function reject(code: string, reason: string): ValidationResult {
  return { ok: false, code, reason };
}

/**
 * Validate a finding against the Phase 1 schema. Structural mirror of
 * schemas/finding.schema.json INCLUDING the two allOf conditionals.
 * Fail-closed: returns the first violation.
 */
export function validateFinding(input: unknown): ValidationResult {
  if (!isObj(input)) return reject("INVALID_FINDING", "finding must be a JSON object");

  // additionalProperties: false
  const TOP_KEYS = new Set([
    "finding_id", "schema_version", "claim", "asset_anchor", "artifact",
    "method", "observer", "timestamp", "status", "provenance",
    "personal_data_ref", "reproduction",
  ]);
  for (const k of Object.keys(input)) {
    if (!TOP_KEYS.has(k)) return reject("UNKNOWN_FIELD", `unknown top-level field "${k}"`);
  }

  // required
  for (const k of ["finding_id", "schema_version", "claim", "asset_anchor", "artifact", "method", "observer", "timestamp", "status", "provenance"]) {
    if (!(k in input)) return reject("MISSING_FIELD", `missing required field "${k}"`);
  }

  // finding_id
  if (!str(input.finding_id) || !FINDING_ID.test(input.finding_id)) {
    return reject("INVALID_FINDING_ID", "finding_id must match ^f_[a-f0-9]{32}$");
  }

  // schema_version
  if (input.schema_version !== "0.1.0") {
    return reject("INVALID_SCHEMA_VERSION", "schema_version must be \"0.1.0\"");
  }

  // ── claim ──
  const claim = input.claim;
  if (!isObj(claim)) return reject("INVALID_CLAIM", "claim must be an object");
  for (const k of Object.keys(claim)) if (!["statement", "scope"].includes(k)) return reject("UNKNOWN_FIELD", `unknown claim field "${k}"`);
  for (const k of ["statement", "scope"]) if (!(k in claim)) return reject("MISSING_FIELD", `claim missing "${k}"`);
  if (!str(claim.statement) || claim.statement.length < 1 || claim.statement.length > 2000) {
    return reject("INVALID_CLAIM_STATEMENT", "claim.statement must be 1..2000 chars");
  }
  if (!str(claim.scope)) return reject("INVALID_CLAIM_SCOPE", "claim.scope must be a string");

  // ── asset_anchor ──
  const anchor = input.asset_anchor;
  if (!isObj(anchor)) return reject("INVALID_ASSET_ANCHOR", "asset_anchor must be an object");
  for (const k of Object.keys(anchor)) if (!["asset_id", "asset_type", "location"].includes(k)) return reject("UNKNOWN_FIELD", `unknown asset_anchor field "${k}"`);
  for (const k of ["asset_id", "asset_type"]) if (!(k in anchor)) return reject("MISSING_FIELD", `asset_anchor missing "${k}"`);
  if (!str(anchor.asset_id) || anchor.asset_id.length < 1) return reject("INVALID_ASSET_ID", "asset_anchor.asset_id must be non-empty");
  if (!str(anchor.asset_type) || !ASSET_TYPES.includes(anchor.asset_type as AssetType)) {
    return reject("INVALID_ASSET_TYPE", `asset_anchor.asset_type must be one of ${ASSET_TYPES.join("|")}`);
  }
  if ("location" in anchor && !str(anchor.location)) return reject("INVALID_LOCATION", "asset_anchor.location must be a string");

  // ── artifact (RULE 1: no finding without a bound artifact) ──
  const artifact = input.artifact;
  if (!isObj(artifact)) return reject("INVALID_ARTIFACT", "artifact must be an object — a finding without a bound artifact cannot be created");
  for (const k of Object.keys(artifact)) if (!["hash", "hash_algorithm", "content_type", "size_bytes", "storage_ref"].includes(k)) return reject("UNKNOWN_FIELD", `unknown artifact field "${k}"`);
  for (const k of ["hash", "hash_algorithm", "content_type", "size_bytes"]) if (!(k in artifact)) return reject("MISSING_FIELD", `artifact missing "${k}"`);
  if (!str(artifact.hash) || !HEX64.test(artifact.hash)) {
    return reject("INVALID_ARTIFACT_HASH", "artifact.hash must be 64 lowercase hex chars (SHA-256)");
  }
  if (artifact.hash_algorithm !== "sha256") return reject("INVALID_HASH_ALGORITHM", "artifact.hash_algorithm must be \"sha256\"");
  if (!str(artifact.content_type) || artifact.content_type.length < 1) return reject("INVALID_CONTENT_TYPE", "artifact.content_type must be a MIME string");
  if (typeof artifact.size_bytes !== "number" || !Number.isInteger(artifact.size_bytes) || artifact.size_bytes < 1) {
    return reject("INVALID_SIZE", "artifact.size_bytes must be a positive integer");
  }
  if ("storage_ref" in artifact && !str(artifact.storage_ref)) return reject("INVALID_STORAGE_REF", "artifact.storage_ref must be a string");

  // ── method ──
  const method = input.method;
  if (!isObj(method)) return reject("INVALID_METHOD", "method must be an object");
  for (const k of Object.keys(method)) if (!["type", "description", "tool_id", "tool_firmware"].includes(k)) return reject("UNKNOWN_FIELD", `unknown method field "${k}"`);
  for (const k of ["type", "description"]) if (!(k in method)) return reject("MISSING_FIELD", `method missing "${k}"`);
  if (!str(method.type) || !METHOD_TYPES.includes(method.type as MethodType)) {
    return reject("INVALID_METHOD_TYPE", `method.type must be one of ${METHOD_TYPES.join("|")}`);
  }
  if (!str(method.description) || method.description.length < 1 || method.description.length > 500) {
    return reject("INVALID_METHOD_DESCRIPTION", "method.description must be 1..500 chars");
  }
  if ("tool_id" in method && !str(method.tool_id)) return reject("INVALID_TOOL_ID", "method.tool_id must be a string");
  if ("tool_firmware" in method && !str(method.tool_firmware)) return reject("INVALID_TOOL_FIRMWARE", "method.tool_firmware must be a string");

  // ── observer ──
  const observer = input.observer;
  if (!isObj(observer)) return reject("INVALID_OBSERVER", "observer must be an object");
  for (const k of Object.keys(observer)) if (!["identity", "type", "key_id"].includes(k)) return reject("UNKNOWN_FIELD", `unknown observer field "${k}"`);
  for (const k of ["identity", "type"]) if (!(k in observer)) return reject("MISSING_FIELD", `observer missing "${k}"`);
  if (!str(observer.identity) || observer.identity.length < 1) return reject("INVALID_OBSERVER_IDENTITY", "observer.identity must be non-empty");
  if (!str(observer.type) || !OBSERVER_TYPES.includes(observer.type as ObserverType)) {
    return reject("INVALID_OBSERVER_TYPE", `observer.type must be one of ${OBSERVER_TYPES.join("|")}`);
  }
  if ("key_id" in observer && !str(observer.key_id)) return reject("INVALID_KEY_ID", "observer.key_id must be a string");

  // ── timestamp ──
  if (!str(input.timestamp) || !ISO_DATE.test(input.timestamp)) {
    return reject("INVALID_TIMESTAMP", "timestamp must be an ISO-8601 date-time (UTC)");
  }

  // ── status ──
  if (!str(input.status) || !["candidate", "captured", "reproduced", "failed"].includes(input.status)) {
    return reject("INVALID_STATUS", "status must be candidate|captured|reproduced|failed");
  }

  // ── provenance ──
  const prov = input.provenance;
  if (!isObj(prov)) return reject("INVALID_PROVENANCE", "provenance must be an object");
  for (const k of Object.keys(prov)) if (!["source_type", "environment", "attestation", "cross_check"].includes(k)) return reject("UNKNOWN_FIELD", `unknown provenance field "${k}"`);
  for (const k of ["source_type", "environment"]) if (!(k in prov)) return reject("MISSING_FIELD", `provenance missing "${k}"`);
  if (!str(prov.source_type) || !SOURCE_TYPES.includes(prov.source_type as ProvenanceSourceType)) {
    return reject("INVALID_SOURCE_TYPE", `provenance.source_type must be one of ${SOURCE_TYPES.join("|")}`);
  }
  if (!str(prov.environment) || !ENVIRONMENTS.includes(prov.environment as ProvenanceEnvironment)) {
    return reject("INVALID_ENVIRONMENT", `provenance.environment must be one of ${ENVIRONMENTS.join("|")}`);
  }

  // attestation (optional, but if present must be well-formed)
  if ("attestation" in prov && prov.attestation !== undefined) {
    const att = prov.attestation;
    if (!isObj(att)) return reject("INVALID_ATTESTATION", "provenance.attestation must be an object");
    for (const k of Object.keys(att)) if (!["device_key_id", "firmware_hash", "signed_payload", "verification_result"].includes(k)) return reject("UNKNOWN_FIELD", `unknown attestation field "${k}"`);
    if ("device_key_id" in att && !str(att.device_key_id)) return reject("INVALID_DEVICE_KEY", "attestation.device_key_id must be a string");
    if ("firmware_hash" in att && (!str(att.firmware_hash) || !HEX64.test(att.firmware_hash))) {
      return reject("INVALID_FIRMWARE_HASH", "attestation.firmware_hash must be 64 hex chars");
    }
    if ("signed_payload" in att && !str(att.signed_payload)) return reject("INVALID_SIGNED_PAYLOAD", "attestation.signed_payload must be a base64 string");
    if ("verification_result" in att && !["valid", "invalid", "unverifiable"].includes(att.verification_result as string)) {
      return reject("INVALID_VERIFICATION_RESULT", "attestation.verification_result must be valid|invalid|unverifiable");
    }
  }

  // cross_check (optional unless status=reproduced — checked below)
  if ("cross_check" in prov && prov.cross_check !== undefined) {
    const cc = prov.cross_check;
    if (!isObj(cc)) return reject("INVALID_CROSS_CHECK", "provenance.cross_check must be an object");
    for (const k of Object.keys(cc)) if (!["retest_observer", "retest_timestamp", "result", "retest_artifact_hash"].includes(k)) return reject("UNKNOWN_FIELD", `unknown cross_check field "${k}"`);
    for (const k of ["retest_observer", "retest_timestamp", "result"]) if (!(k in cc)) return reject("MISSING_FIELD", `cross_check missing "${k}"`);
    if (!str(cc.retest_observer) || cc.retest_observer.length < 1) return reject("INVALID_RETEST_OBSERVER", "cross_check.retest_observer must be non-empty");
    if (!str(cc.retest_timestamp) || !ISO_DATE.test(cc.retest_timestamp)) return reject("INVALID_RETEST_TIMESTAMP", "cross_check.retest_timestamp must be ISO-8601");
    if (!str(cc.result) || !["reproduced", "not_reproduced", "partial"].includes(cc.result)) {
      return reject("INVALID_CROSS_CHECK_RESULT", "cross_check.result must be reproduced|not_reproduced|partial");
    }
    if ("retest_artifact_hash" in cc && (!str(cc.retest_artifact_hash) || !HEX64.test(cc.retest_artifact_hash))) {
      return reject("INVALID_RETEST_HASH", "cross_check.retest_artifact_hash must be 64 hex chars");
    }
  }

  // personal_data_ref (optional; opaque pointer — POPIA)
  if ("personal_data_ref" in input && !str(input.personal_data_ref)) {
    return reject("INVALID_PERSONAL_DATA_REF", "personal_data_ref must be an opaque string pointer");
  }

  // reproduction (optional unless status=reproduced — checked below)
  if ("reproduction" in input && input.reproduction !== undefined) {
    const rep = input.reproduction;
    if (!isObj(rep)) return reject("INVALID_REPRODUCTION", "reproduction must be an object");
    for (const k of Object.keys(rep)) if (!["reproduced_by", "reproduced_at", "reproduction_artifact_hash"].includes(k)) return reject("UNKNOWN_FIELD", `unknown reproduction field "${k}"`);
    for (const k of ["reproduced_by", "reproduced_at"]) if (!(k in rep)) return reject("MISSING_FIELD", `reproduction missing "${k}"`);
    if (!str(rep.reproduced_by) || rep.reproduced_by.length < 1) return reject("INVALID_REPRODUCED_BY", "reproduction.reproduced_by must be non-empty");
    if (!str(rep.reproduced_at) || !ISO_DATE.test(rep.reproduced_at)) return reject("INVALID_REPRODUCED_AT", "reproduction.reproduced_at must be ISO-8601");
    if ("reproduction_artifact_hash" in rep && (!str(rep.reproduction_artifact_hash) || !HEX64.test(rep.reproduction_artifact_hash))) {
      return reject("INVALID_REPRODUCTION_HASH", "reproduction.reproduction_artifact_hash must be 64 hex chars");
    }
  }

  // ── CONDITIONAL RULE 1: status=reproduced demands full proof ──────────────
  if (input.status === "reproduced") {
    if (!SOURCE_TYPES.slice(1).includes(prov.source_type as ProvenanceSourceType)) {
      return reject("SIMULATED_CANNOT_REPRODUCE", `source_type "${prov.source_type}" cannot reach status=reproduced — only measured|attested|reproduced`);
    }
    if (prov.environment !== "production") {
      return reject("NON_PRODUCTION_CANNOT_REPRODUCE", `environment "${prov.environment}" cannot reach status=reproduced — only production`);
    }
    if (prov.cross_check === undefined) {
      return reject("REPRODUCED_WITHOUT_CROSS_CHECK", "status=reproduced requires provenance.cross_check (independent retester)");
    }
    if (input.reproduction === undefined) {
      return reject("REPRODUCED_WITHOUT_REPRODUCTION", "status=reproduced requires the reproduction block");
    }
  }

  // ── CONDITIONAL RULE 2: simulated findings can NEVER leave candidate ─────
  if (prov.source_type === "simulated" && input.status !== "candidate") {
    return reject("SIMULATED_LOCKED_TO_CANDIDATE", `a simulated finding can never be "${input.status}" — simulated stays candidate (Phase 0 exit criterion, enforced structurally)`);
  }

  return { ok: true };
}

/**
 * Chain eligibility — the "garbage in, permanent record" guard (Phase 2+).
 *
 * ELIGIBLE FOR CHAIN ⟺ status == "reproduced"
 *                      AND environment == "production"
 *                      AND source_type ∈ {measured, attested, reproduced}
 *                      AND attestation.verification_result == "valid"
 *                      AND cross_check.result == "reproduced"
 *
 * Everything else is stored as a candidate/captured record but NEVER enters
 * the immutable chain.
 */
export function chainEligible(input: unknown): { eligible: boolean; reason: string } {
  const v = validateFinding(input);
  if (!v.ok) return { eligible: false, reason: `INVALID: ${v.code}` };

  const f = input as Finding;
  if (f.status !== "reproduced") return { eligible: false, reason: `status=${f.status} — only reproduced findings are committed` };
  if (f.provenance.environment !== "production") return { eligible: false, reason: `environment=${f.provenance.environment} — only production is committed` };
  if (f.provenance.source_type === "simulated") return { eligible: false, reason: "simulated source is never committed" };
  const att = f.provenance.attestation;
  if (!att || att.verification_result !== "valid") {
    return { eligible: false, reason: `attestation.verification_result=${att?.verification_result ?? "absent"} — must be valid` };
  }
  const cc = f.provenance.cross_check;
  if (!cc || cc.result !== "reproduced") {
    return { eligible: false, reason: `cross_check.result=${cc?.result ?? "absent"} — must be reproduced` };
  }
  return { eligible: true, reason: "reproduced + production + attested + cross-checked" };
}

/** Phase 0 provenance label for UI rendering (SIMULATED / MEASURED / ATTESTED / REPRODUCED). */
export function provenanceLabel(f: Finding): string {
  return f.provenance.source_type.toUpperCase();
}
