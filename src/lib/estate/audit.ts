/**
 * VVU ESTATE — Audit bundle builder + chain verification (PURE functions, no db).
 *
 * Consumes plain event/review rows (already fetched by route handlers) and
 * produces:
 *   1. verifyEventRows()  — full re-computation of the SHA-256 hash chain,
 *      fail-closed: any payload/prev-link/hash mismatch => TAMPER_DETECTED.
 *   2. buildAuditBundle() — the vvu-audit-receipt-v1 export document.
 */

import {
  GENESIS_HASH,
  ESTATE_ID,
  ESTATE_PRECINCT,
  ESTATE_JURISDICTION,
  COMPLIANCE_STANDARDS,
  computeChainHash,
  tpmFingerprint,
  auditId,
} from "./chain";

// ─────────────────────────── row contracts ───────────────────────────

/** Minimal EdgeEvent row shape (payload still canonical JSON string). */
export interface AuditEventRow {
  seq: number;
  nodeId: string;
  kind: string;
  payload: string;
  source: string;
  receivedAt: Date;
  sampledAt: Date | null;
  edgeSeq: number | null;
  prevHash: string;
  chainHash: string;
}

/** Minimal GapReview row shape (gaps still JSON string). */
export interface AuditReviewRow {
  id: string;
  claim: string;
  verdict: string;
  confidence: number;
  gaps: string; // JSON array
  createdAt: Date;
  evaluatedSeqs: number;
  engine: string;
}

export interface ChainFirstInvalid {
  seq: number;
  expected: string;
  actual: string;
}

export interface ChainVerification {
  verdict: "EMPTY" | "VERIFIED_UNBROKEN" | "TAMPER_DETECTED";
  eventCount: number;
  terminalHash: string | null;
  tamperedSeq: number | null;
  firstInvalid: ChainFirstInvalid | null;
}

// ─────────────────────── chain verification (pure) ───────────────────

/**
 * Recompute every chain hash from genesis upward. rows need not be pre-sorted.
 * Fail-closed: a gap in seq continuity, an unparseable payload, a prev-link
 * mismatch or a hash mismatch is reported as TAMPER_DETECTED with details.
 */
export function verifyEventRows(rows: AuditEventRow[]): ChainVerification {
  const sorted = [...rows].sort((a, b) => a.seq - b.seq);
  if (sorted.length === 0) {
    return { verdict: "EMPTY", eventCount: 0, terminalHash: null, tamperedSeq: null, firstInvalid: null };
  }
  const storedTerminal = sorted[sorted.length - 1].chainHash;
  const tamper = (tamperedSeq: number, firstInvalid: ChainFirstInvalid): ChainVerification => ({
    verdict: "TAMPER_DETECTED",
    eventCount: sorted.length,
    terminalHash: storedTerminal,
    tamperedSeq,
    firstInvalid,
  });

  let prevHash = GENESIS_HASH;
  let expectedSeq = 1;
  for (const row of sorted) {
    if (row.seq !== expectedSeq) {
      return tamper(expectedSeq, {
        seq: expectedSeq,
        expected: `contiguous ledger seq ${expectedSeq}`,
        actual: `found seq ${row.seq} (gap detected)`,
      });
    }
    if (row.prevHash !== prevHash) {
      return tamper(row.seq, { seq: row.seq, expected: prevHash, actual: row.prevHash });
    }
    let payloadObj: unknown;
    try {
      payloadObj = JSON.parse(row.payload);
    } catch {
      return tamper(row.seq, {
        seq: row.seq,
        expected: "canonical JSON payload object",
        actual: "unparseable payload",
      });
    }
    const recomputed = computeChainHash({
      prevHash,
      seq: row.seq,
      nodeId: row.nodeId,
      kind: row.kind,
      payload: payloadObj,
      receivedAt: new Date(row.receivedAt).toISOString(),
    });
    if (recomputed !== row.chainHash) {
      return tamper(row.seq, { seq: row.seq, expected: recomputed, actual: row.chainHash });
    }
    prevHash = row.chainHash;
    expectedSeq++;
  }
  return {
    verdict: "VERIFIED_UNBROKEN",
    eventCount: sorted.length,
    terminalHash: storedTerminal,
    tamperedSeq: null,
    firstInvalid: null,
  };
}

// ─────────────────────── telemetry breakdown (pure) ──────────────────

export interface ModalityCounts {
  acoustic_db: number;
  flow_lpm: number;
  vibration_hz: number;
  device_gps: number;
  operator_notes: number;
}

export function countModalities(rows: { kind: string }[]): ModalityCounts {
  const m: ModalityCounts = { acoustic_db: 0, flow_lpm: 0, vibration_hz: 0, device_gps: 0, operator_notes: 0 };
  for (const r of rows) {
    if (r.kind === "acoustic.db") m.acoustic_db++;
    else if (r.kind === "flow.lpm") m.flow_lpm++;
    else if (r.kind === "vibration.hz") m.vibration_hz++;
    else if (r.kind === "device.gps") m.device_gps++;
    else if (r.kind === "operator.note") m.operator_notes++;
  }
  return m;
}

export interface EdgeNodeReport {
  node_id: string;
  interface: string;
  tpm_fingerprint: string;
  events: number;
}

export function nodeBreakdown(rows: { nodeId: string }[]): EdgeNodeReport[] {
  const map = new Map<string, number>();
  for (const r of rows) map.set(r.nodeId, (map.get(r.nodeId) ?? 0) + 1);
  return Array.from(map.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([nodeId, count]) => ({
      node_id: nodeId,
      interface: "RS485-MODBUS+TPM2.0-PKCS11(SIMULATED)",
      tpm_fingerprint: tpmFingerprint(nodeId),
      events: count,
    }));
}

// ─────────────────────── audit bundle builder (pure) ─────────────────

export interface AuditBundle {
  $schema: string;
  audit_id: string;
  generated_at: string;
  estate: {
    estate_id: string;
    precinct: string;
    jurisdiction: string;
    compliance_standards: string[];
  };
  provenance_chain: {
    sequence_range: { start: number | null; end: number | null; event_count: number };
    genesis_hash: string;
    terminal_chain_hash: string | null;
    integrity_verdict: "EMPTY" | "VERIFIED_UNBROKEN" | "TAMPER_DETECTED";
    checked_at: string;
    tampered_seq: number | null;
  };
  telemetry_breakdown: {
    hardware_attested_events: number;
    operator_entered_events: number;
    extracted_note_events: number;
    hardware_integrity_ratio: number | null;
    modalities: ModalityCounts;
    edge_nodes_reporting: EdgeNodeReport[];
  };
  epistemic_evaluation: {
    reviews: {
      claim_id: string;
      claim_statement: string;
      verdict: string;
      confidence_score: number;
      gaps_matrix: Array<Record<string, unknown>>;
    }[];
  };
  sign_off: {
    auditor: string;
    attestation_status: string;
    export_format: string;
  };
}

/**
 * Build the vvu-audit-receipt-v1 bundle.
 * @param events  all EdgeEvent rows ordered ascending (order is normalised here)
 * @param reviews all GapReview rows ordered by createdAt DESC (latest first);
 *                the latest 10 are embedded, with stable global claim ids.
 */
export function buildAuditBundle(
  events: AuditEventRow[],
  reviews: AuditReviewRow[],
  opts?: { generatedAt?: Date }
): AuditBundle {
  const generatedAt = opts?.generatedAt ?? new Date();
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  const verification = verifyEventRows(sorted);

  const seqStart = sorted.length > 0 ? sorted[0].seq : null;
  const seqEnd = sorted.length > 0 ? sorted[sorted.length - 1].seq : null;
  const audit_id = sorted.length > 0 ? auditId(seqEnd as number, verification.terminalHash as string) : "aud_empty";

  const hw = sorted.filter((e) => e.source === "hardware-attested").length;
  const op = sorted.filter((e) => e.source === "operator-entered").length;
  const extracted = sorted.filter((e) => e.source === "operator-extracted-note").length;

  // Latest 10 reviews; claim ids are stable global sequence numbers (newest = highest).
  const latestReviews = reviews
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 10);
  const totalReviews = reviews.length;
  const reviewEntries = latestReviews.map((r, i) => {
    let gapsMatrix: Array<Record<string, unknown>> = [];
    try {
      const parsed = JSON.parse(r.gaps);
      if (Array.isArray(parsed)) gapsMatrix = parsed;
    } catch {
      gapsMatrix = [];
    }
    const globalIndex = totalReviews - i; // i=0 is the newest review
    return {
      claim_id: `CLM-${String(globalIndex).padStart(2, "0")}`,
      claim_statement: r.claim,
      verdict: r.verdict,
      confidence_score: r.confidence,
      gaps_matrix: gapsMatrix,
    };
  });

  return {
    $schema: "https://vvu.estate/schemas/audit-report-v1.json",
    audit_id,
    generated_at: generatedAt.toISOString(),
    estate: {
      estate_id: ESTATE_ID,
      precinct: ESTATE_PRECINCT,
      jurisdiction: ESTATE_JURISDICTION,
      compliance_standards: [...COMPLIANCE_STANDARDS],
    },
    provenance_chain: {
      sequence_range: { start: seqStart, end: seqEnd, event_count: sorted.length },
      genesis_hash: GENESIS_HASH,
      terminal_chain_hash: verification.terminalHash,
      integrity_verdict: verification.verdict,
      checked_at: generatedAt.toISOString(),
      tampered_seq: verification.tamperedSeq,
    },
    telemetry_breakdown: {
      hardware_attested_events: hw,
      operator_entered_events: op,
      extracted_note_events: extracted,
      hardware_integrity_ratio: sorted.length > 0 ? hw / sorted.length : null,
      modalities: countModalities(sorted),
      edge_nodes_reporting: nodeBreakdown(sorted),
    },
    epistemic_evaluation: {
      reviews: reviewEntries,
    },
    sign_off: {
      auditor: "estate-operator-01",
      attestation_status: "SEALED",
      export_format: "JSON_AND_PRINTABLE_CERTIFICATE",
    },
  };
}
