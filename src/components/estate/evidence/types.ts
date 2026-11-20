/**
 * VVU ESTATE — Evidence workspace shared types.
 *
 * These interfaces mirror the edge + evidence API contracts exactly:
 *   GET  /api/edge/stats
 *   GET  /api/edge/events?limit=&kind=&nodeId=
 *   POST /api/edge/ingest
 *   POST /api/estate/settings {action:"reveal"}
 *   POST /api/evidence/notes/extract
 *   POST /api/evidence/review · GET /api/evidence/review
 *   POST /api/evidence/workflow · PATCH /api/evidence/workflow
 *   POST /api/edge/verify
 *   GET  /api/evidence/audit?download=1 · GET /api/evidence/audit/certificate
 */

export type EdgeKind =
  | "acoustic.db"
  | "flow.lpm"
  | "vibration.hz"
  | "device.gps"
  | "operator.note";

export type EventSource =
  | "hardware-attested"
  | "operator-entered"
  | "operator-extracted-note";

export type ChainIntegrity =
  | "EMPTY"
  | "VERIFIED_UNBROKEN"
  | "TAMPER_DETECTED"
  | "UNKNOWN";

/* ---------------------------------------------------------------- */
/* Ledger                                                           */
/* ---------------------------------------------------------------- */

export interface EdgeEvent {
  seq: number;
  nodeId: string;
  kind: string;
  payload: Record<string, unknown>;
  source: string;
  receivedAt: string;
  sampledAt: string | null;
  edgeSeq: number | null;
  prevHash: string;
  chainHash: string;
}

export interface EventsResponse {
  events: EdgeEvent[];
  total: number;
}

export interface ChainStatsNode {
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
  nodes: ChainStatsNode[];
  modalities: Record<string, number>;
  hardwareRatio: number | null;
}

/* ---------------------------------------------------------------- */
/* Ingest                                                           */
/* ---------------------------------------------------------------- */

export interface IngestBody {
  node_id: string;
  kind: string;
  payload: Record<string, unknown>;
  sampled_at?: string;
  source?: string;
}

export interface IngestResponse {
  status: string;
  seq: number;
  chain_hash: string;
  prev_hash: string;
  received_at: string;
}

export interface EdgeKeyRevealResponse {
  edge_key: string;
}

/* ---------------------------------------------------------------- */
/* Note extraction                                                  */
/* ---------------------------------------------------------------- */

export interface ExtractRequest {
  note: string;
  node_id?: string;
  sampled_at?: string;
}

/**
 * Contract shape uses snake_case (node_id / sampled_at); the live extractor
 * currently emits camelCase (nodeId / sampledAt) plus char offsets. Both are
 * accepted — read via the candidateNode()/candidateSampledAt() helpers.
 */
export interface ExtractedCandidate {
  kind: string;
  value: number | string;
  unit: string;
  snippet: string;
  node_id?: string;
  nodeId?: string;
  sampled_at?: string | null;
  sampledAt?: string | null;
  source?: string;
  payload?: Record<string, unknown>;
  start?: number;
  end?: number;
}

export interface ExtractResponse {
  extracted: ExtractedCandidate[];
  count: number;
}

/* ---------------------------------------------------------------- */
/* Epistemic review                                                 */
/* ---------------------------------------------------------------- */

export type ReviewVerdict = "SUPPORTED" | "PARTIAL" | "UNSUPPORTED";

export interface ReviewGap {
  gap_id: string;
  severity: string;
  domain: string;
  description: string;
  action: string;
  status: string;
}

export interface ReviewRequest {
  claim: string;
  evidence_notes: string;
  linked_seqs: number[];
}

export interface ReviewRecord {
  id: string;
  verdict: ReviewVerdict;
  confidence: number;
  gaps: ReviewGap[];
  summary: string;
  /** Contract: number[]. Live engine may emit a count number — handle both. */
  evaluated_seqs: number[] | number;
  engine: string;
  created_at: string;
  claim?: string;
  evidence_notes?: string;
}

export interface ReviewsResponse {
  reviews: ReviewRecord[];
}

/* ---------------------------------------------------------------- */
/* Workflow                                                         */
/* ---------------------------------------------------------------- */

export interface WorkflowItem {
  id: string;
  stage: string;
  claim?: string;
  linked_seqs?: number[];
  review_id?: string | null;
  verdict?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type WorkflowPatchBody =
  | { id: string; action: "submit_review" }
  | {
      id: string;
      action: "apply_verdict";
      review_id: string;
      verdict: string;
      gaps: ReviewGap[];
    }
  | { id: string; action: "add_note"; note: string; author?: string };

export interface WorkflowEnvelope {
  item: WorkflowItem;
}

/* ---------------------------------------------------------------- */
/* Chain verification                                               */
/* ---------------------------------------------------------------- */

export interface VerifyFirstInvalid {
  seq: number;
  expected: string;
  actual: string;
}

export interface VerifyResponse {
  verdict: "VERIFIED_UNBROKEN" | "TAMPER_DETECTED" | "EMPTY";
  checked_at: string;
  event_count: number;
  genesis_hash: string;
  terminal_chain_hash: string | null;
  tampered_seq: number | null;
  first_invalid: VerifyFirstInvalid | null;
}

/* ---------------------------------------------------------------- */
/* Browser hardware bridges (iOS DeviceMotion permission bridge)    */
/* ---------------------------------------------------------------- */

export interface DeviceMotionPermissionBridge {
  requestPermission?: () => Promise<"granted" | "denied">;
}
