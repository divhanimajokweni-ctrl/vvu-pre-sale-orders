/**
 * VVU ESTATE — COMMAND workspaces shared types + formatting helpers.
 *
 * Strict shapes for the edge ledger, epistemic review engine and workflow
 * lifecycle endpoints. All UI slices are nullable so workspaces can degrade
 * to OFFLINE states while the backend deploys in parallel (fail-closed).
 */

// ── Chain stats (GET /api/edge/stats) ────────────────────────────────────────

export type ChainIntegrity = "EMPTY" | "VERIFIED_UNBROKEN" | "TAMPER_DETECTED" | "UNKNOWN";

export interface NodeStat {
  nodeId: string;
  count: number;
  lastSeen: string | null;
}

export interface ChainStats {
  total: number;
  seqEnd: number | null;
  genesisHash: string;
  terminalHash: string | null;
  lastReceivedAt: string | null;
  integrity: ChainIntegrity;
  nodes: NodeStat[];
  modalities: Record<string, number>;
  hardwareRatio: number | null;
}

// ── Ledger events (GET /api/edge/events?limit=60) ────────────────────────────

export type EdgeKind =
  | "acoustic.db"
  | "flow.lpm"
  | "vibration.hz"
  | "device.gps"
  | "operator.note";

export interface LedgerEvent {
  seq: number;
  nodeId: string;
  kind: string;
  payload: Record<string, unknown> | null;
  source: string;
  receivedAt: string;
  sampledAt: string | null;
  edgeSeq: number | null;
  prevHash: string;
  chainHash: string;
}

export interface EventsResponse {
  events: LedgerEvent[];
  total: number;
}

// ── Epistemic reviews (GET /api/evidence/review) ─────────────────────────────

export type ReviewVerdict = "SUPPORTED" | "PARTIAL" | "UNSUPPORTED";

export interface ReviewGap {
  gap_id: string;
  severity: string;
  domain: string;
  description: string;
  action: string;
  status: string;
}

export interface EvidenceReview {
  id: string;
  claim: string;
  verdict: string;
  confidence: number;
  gaps?: ReviewGap[];
  summary?: string;
  evaluated_seqs?: number[];
  engine: string;
  created_at: string;
}

export interface ReviewsResponse {
  reviews: EvidenceReview[];
}

// ── Workflow lifecycle (GET/PATCH /api/evidence/workflow) ────────────────────

export type WorkflowStage =
  | "INGESTED"
  | "GAP_REVIEW_PENDING"
  | "REMEDIATION_REQUIRED"
  | "SEALED";

export interface WorkflowNote {
  at: string;
  note: string;
  author: string;
}

/**
 * Workflow item — tolerant of both the spec shape (camelCase, stringified JSON
 * columns) and the live backend shape (snake_case, real arrays).
 */
export interface WorkflowItem {
  id: string;
  stage: string;
  claim: string;
  /** Spec shape: stringified JSON array of seq numbers. */
  linkedSeqs?: string;
  /** Live backend shape: array (or stringified array) of seq numbers. */
  linked_seqs?: number[] | string;
  reviewId?: string | null;
  review_id?: string | null;
  verdict?: string | null;
  /** Spec shape: stringified JSON array of WorkflowNote. */
  notes?: string;
  /** Live backend shape: inline note list. */
  notes_list?: WorkflowNote[];
  createdAt?: string;
  updatedAt?: string;
  created_at?: string;
  updated_at?: string;
}

export interface WorkflowResponse {
  items: WorkflowItem[];
}

export type WorkflowAction = "submit_review" | "apply_verdict" | "add_note" | "seal";

// ── Audit receipts (GET /api/evidence/audit) ─────────────────────────────────

export interface AuditInfo {
  audit_id: string | null;
  generated_at: string | null;
  integrity_verdict: string | null;
  seqEnd: number | null;
  terminalHash: string | null;
}

// ── Modality keys (stats.modalities) ─────────────────────────────────────────

export const MODALITY_KEYS = [
  "acoustic_db",
  "flow_lpm",
  "vibration_hz",
  "device_gps",
  "operator_notes",
] as const;

export type ModalityKey = (typeof MODALITY_KEYS)[number];

// ── Formatting helpers ───────────────────────────────────────────────────────

/** Strip a trailing ".0" after one-decimal rounding (74.2, 98.4, 415). */
export function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const s = (Math.round(v * 10) / 10).toFixed(1);
  return s.endsWith(".0") ? s.slice(0, -2) : s;
}

/** Numeric payload value for acoustic.db / flow.lpm / vibration.hz events. */
export function payloadValue(payload: Record<string, unknown> | null): number | null {
  const v = payload?.value;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** GPS accuracy payload value if present. */
export function payloadAccuracy(payload: Record<string, unknown> | null): number | null {
  const a = payload?.accuracy;
  return typeof a === "number" && Number.isFinite(a) ? a : null;
}

/** Payload channel string if present. */
export function payloadChannel(payload: Record<string, unknown> | null): string {
  const c = payload?.channel;
  return typeof c === "string" ? c : "";
}

/**
 * Human value formatting per kind:
 *   acoustic.db   -> "74.2 dB"
 *   flow.lpm      -> "98.4 lpm"
 *   vibration.hz  -> "415 hz"
 *   device.gps    -> "-33.9581, 25.6192"
 *   operator.note -> first 40 chars + "…"
 */
export function formatKindValue(kind: string, payload: Record<string, unknown> | null): string {
  if (!payload) return "—";
  if (kind === "acoustic.db" || kind === "flow.lpm" || kind === "vibration.hz") {
    const v = payloadValue(payload);
    if (v === null) return "—";
    const unit = kind === "acoustic.db" ? "dB" : kind === "flow.lpm" ? "lpm" : "hz";
    return `${fmtNum(v)} ${unit}`;
  }
  if (kind === "device.gps") {
    const lat = payload.lat;
    const lon = payload.lon;
    if (typeof lat !== "number" || !Number.isFinite(lat)) return "—";
    if (typeof lon !== "number" || !Number.isFinite(lon)) return "—";
    return `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  }
  if (kind === "operator.note") {
    const t = payload.text;
    if (typeof t !== "string" || t.length === 0) return "—";
    return t.length > 40 ? `${t.slice(0, 40)}…` : t;
  }
  const v = payload.value;
  return typeof v === "number" ? fmtNum(v) : "—";
}

/** All timestamps render in Africa/Johannesburg, 24h, en-ZA. */
export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", hour12: false });
}

/** Long hash -> 12 chars + ellipsis. */
export function shortHash(hash: string | null | undefined, len = 12): string {
  if (!hash) return "—";
  return hash.length > len ? `${hash.slice(0, len)}…` : hash;
}

/** Confidence may arrive 0..1 or 0..100 — normalize to percent. */
export function confidencePct(confidence: number): number {
  const pct = confidence <= 1 ? confidence * 100 : confidence;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

// ── Stringified JSON column parsers (workflow) ───────────────────────────────

export function parseLinkedSeqs(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x) => Number(x))
      .filter((n) => Number.isFinite(n) && Number.isInteger(n));
  } catch {
    return [];
  }
}

function coerceNote(raw: unknown): WorkflowNote | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  return {
    at: typeof o.at === "string" ? o.at : "",
    note: typeof o.note === "string" ? o.note : "",
    author: typeof o.author === "string" ? o.author : "—",
  };
}

export function parseWorkflowNotes(raw: string | null | undefined): WorkflowNote[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(coerceNote)
      .filter((n): n is WorkflowNote => n !== null && (n.note.length > 0 || n.at.length > 0));
  } catch {
    return [];
  }
}

// ── Workflow field normalizers (camelCase spec ∪ snake_case live backend) ────

export function itemLinkedSeqs(item: WorkflowItem): number[] {
  const v = item.linked_seqs ?? item.linkedSeqs;
  if (Array.isArray(v)) {
    return v.map((x) => Number(x)).filter((n) => Number.isFinite(n) && Number.isInteger(n));
  }
  return parseLinkedSeqs(typeof v === "string" ? v : null);
}

export function itemNotes(item: WorkflowItem): WorkflowNote[] {
  const v = item.notes_list ?? item.notes;
  if (Array.isArray(v)) {
    return v
      .map(coerceNote)
      .filter((n): n is WorkflowNote => n !== null && (n.note.length > 0 || n.at.length > 0));
  }
  return parseWorkflowNotes(typeof v === "string" ? v : null);
}

export function itemVerdict(item: WorkflowItem): string | null {
  return typeof item.verdict === "string" && item.verdict.length > 0 ? item.verdict : null;
}

export function itemUpdatedAt(item: WorkflowItem): string {
  return item.updated_at ?? item.updatedAt ?? "";
}

export function itemCreatedAt(item: WorkflowItem): string {
  return item.created_at ?? item.createdAt ?? "";
}

/** Defensive parse of the audit endpoint body into AuditInfo. */
export function coerceAuditInfo(data: unknown): AuditInfo | null {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const nested = (key: string): Record<string, unknown> | null => {
    const v = d[key];
    return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  };
  const src =
    nested("audit") ?? nested("receipt") ?? d;
  const prov = nested("provenance_chain");
  const seqRange = prov && prov.sequence_range !== null && typeof prov.sequence_range === "object" && !Array.isArray(prov.sequence_range)
    ? (prov.sequence_range as Record<string, unknown>)
    : null;
  const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
  const num = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const info: AuditInfo = {
    audit_id: str(src.audit_id) ?? str(src.id),
    generated_at: str(src.generated_at) ?? str(src.generatedAt),
    integrity_verdict:
      str(src.integrity_verdict) ?? str(src.integrityVerdict) ?? str(prov?.integrity_verdict) ?? null,
    seqEnd: num(src.seq_end) ?? num(src.seqEnd) ?? num(seqRange?.end),
    terminalHash:
      str(src.terminal_hash) ?? str(src.terminalHash) ?? str(prov?.terminal_chain_hash) ?? null,
  };
  if (
    info.audit_id === null &&
    info.generated_at === null &&
    info.integrity_verdict === null &&
    info.seqEnd === null &&
    info.terminalHash === null
  ) {
    return null;
  }
  return info;
}

// ── Chip classification helpers ──────────────────────────────────────────────

export function integrityChipClass(integrity: ChainIntegrity | null): string {
  switch (integrity) {
    case "VERIFIED_UNBROKEN":
      return "vvu-chip vvu-chip-lime";
    case "TAMPER_DETECTED":
      return "vvu-chip vvu-chip-red";
    case "UNKNOWN":
      return "vvu-chip vvu-chip-amber";
    case "EMPTY":
      return "vvu-chip";
    default:
      return "vvu-chip vvu-chip-amber";
  }
}

export function verdictChipClass(verdict: string | null | undefined): string {
  switch (verdict) {
    case "SUPPORTED":
      return "vvu-chip vvu-chip-lime";
    case "PARTIAL":
      return "vvu-chip vvu-chip-amber";
    case "UNSUPPORTED":
      return "vvu-chip vvu-chip-red";
    default:
      return "vvu-chip";
  }
}

export function stageChipClass(stage: string): string {
  switch (stage) {
    case "INGESTED":
      return "vvu-chip vvu-chip-cyan";
    case "GAP_REVIEW_PENDING":
      return "vvu-chip vvu-chip-amber";
    case "REMEDIATION_REQUIRED":
      return "vvu-chip vvu-chip-red";
    case "SEALED":
      return "vvu-chip vvu-chip-lime";
    default:
      return "vvu-chip";
  }
}

export const STAGE_ORDER: WorkflowStage[] = [
  "INGESTED",
  "GAP_REVIEW_PENDING",
  "REMEDIATION_REQUIRED",
  "SEALED",
];
