/**
 * VVU ESTATE — Epistemic Integrity Scanner (EIS) rule engine.
 *
 * Deterministic, fail-closed gap analysis of sealed ledger evidence against an
 * operational claim. NO AI / NO LLM calls — pure rule evaluation so that the
 * same inputs always produce the same verdict, confidence, and gap matrix.
 *
 * Gap checks are evaluated in fixed order and numbered GAP-01.. in that order.
 */

export interface EisEvent {
  seq: number;
  nodeId: string;
  kind: string;
  source: string;
  payload: Record<string, unknown>;
  sampledAt: string | Date | null;
  receivedAt: string | Date;
}

export interface EisGap {
  gap_id: string;
  severity: "high" | "medium" | "low";
  domain: string;
  description: string;
  action: string;
  status: "OPEN";
}

export interface EisResult {
  verdict: "SUPPORTED" | "PARTIAL" | "UNSUPPORTED";
  confidence: number;
  gaps: EisGap[];
  summary: string;
  evaluatedSeqs: number;
}

/** Kinds that carry a scalar numeric time-series reading. */
const NUMERIC_KINDS = ["acoustic.db", "flow.lpm", "vibration.hz"];
/** Max allowed inter-sample gap (ms) before a temporal coverage gap is raised. */
const TEMPORAL_THRESHOLD_MS = 5000;

const SEVERITY_RANK: Record<EisGap["severity"], number> = { high: 3, medium: 2, low: 1 };

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function toMs(t: string | Date | null | undefined): number | null {
  if (t === null || t === undefined) return null;
  const d = t instanceof Date ? t : new Date(t);
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : null;
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + "\u2026";
}

/**
 * Run the deterministic EIS review for a claim against resolved ledger events.
 */
export function runEisReview(input: {
  claim: string;
  evidenceNotes?: string;
  events: EisEvent[];
}): EisResult {
  const claim = typeof input.claim === "string" ? input.claim.trim() : "";
  const events = Array.isArray(input.events) ? input.events : [];

  const gaps: EisGap[] = [];
  // Gap ids are sequential in evaluation order: GAP-01, GAP-02, ...
  const nextGapId = () => `GAP-${String(gaps.length + 1).padStart(2, "0")}`;

  // ── GAP check 1: NO_EVIDENCE ────────────────────────────────────────────
  if (events.length === 0) {
    gaps.push({
      gap_id: nextGapId(),
      severity: "high",
      domain: "evidence",
      description: `No evidence: zero linked ledger events resolved for claim "${truncate(claim || "(blank)", 80)}" — nothing has been sealed into the WORM chain for this claim.`,
      action: "Seal at least one EdgeEvent into the WORM ledger and link its seq to this claim before review.",
      status: "OPEN",
    });
    return {
      verdict: "UNSUPPORTED",
      confidence: 0.05,
      gaps,
      summary: `EIS rule engine (eis-rule-v1) evaluated 0 sealed events; no evidence linked; worst gap GAP-01 (high/evidence): no resolved ledger events; verdict UNSUPPORTED, confidence 0.05.`,
      evaluatedSeqs: 0,
    };
  }

  const hwCount = events.filter((e) => e.source === "hardware-attested").length;
  const kinds = Array.from(new Set(events.map((e) => e.kind)));
  const hwRatio = hwCount / events.length;

  // ── GAP check 2: HUMAN_TRANSCRIPTION_ONLY ───────────────────────────────
  if (hwCount === 0) {
    gaps.push({
      gap_id: nextGapId(),
      severity: "high",
      domain: "provenance",
      description: `Human transcription only: all ${events.length} linked event(s) originate from operator-entered / operator-extracted-note sources — human transcription cannot masquerade as machine ground truth.`,
      action: "Re-seal the underlying readings from TPM-attested hardware sources (source=hardware-attested).",
      status: "OPEN",
    });
  }

  // ── GAP check 3: SINGLE_MODALITY ────────────────────────────────────────
  if (kinds.length < 2) {
    gaps.push({
      gap_id: nextGapId(),
      severity: "high",
      domain: "modality",
      description: `Single modality: only "${kinds[0] ?? "unknown"}" present across ${events.length} event(s) — single-modality data cannot support operational claims.`,
      action: "Corroborate with at least one additional modality (acoustic.db, flow.lpm, vibration.hz, device.gps, operator.note).",
      status: "OPEN",
    });
  }

  // ── GAP check 4: TEMPORAL_COVERAGE (per numeric kind) ───────────────────
  let temporalGapFound = false;
  for (const kind of NUMERIC_KINDS) {
    const times = events
      .filter((e) => e.kind === kind)
      .map((e) => toMs(e.sampledAt ?? e.receivedAt))
      .filter((t): t is number => t !== null)
      .sort((a, b) => a - b);
    if (times.length < 2) continue;
    let maxGapMs = 0;
    for (let i = 1; i < times.length; i++) {
      const d = times[i] - times[i - 1];
      if (d > maxGapMs) maxGapMs = d;
    }
    if (maxGapMs > TEMPORAL_THRESHOLD_MS) {
      temporalGapFound = true;
      gaps.push({
        gap_id: nextGapId(),
        severity: "medium",
        domain: "coverage",
        description: `Temporal coverage gap in ${kind}: max inter-sample gap of ${(maxGapMs / 1000).toFixed(1)}s exceeds the 5s continuity threshold.`,
        action: `Increase sampling continuity for ${kind} or seal contiguous readings that cover the gap.`,
        status: "OPEN",
      });
    }
  }

  // ── GAP check 5: CALIBRATION_UNATTESTED ─────────────────────────────────
  const numericEvents = events.filter((e) => NUMERIC_KINDS.includes(e.kind));
  const unattested = numericEvents.filter((e) => e.payload?.calibrated !== true);
  if (numericEvents.length > 0 && unattested.length > 0) {
    gaps.push({
      gap_id: nextGapId(),
      severity: "medium",
      domain: "calibration",
      description: `No calibration attestation on ${unattested.length} of ${numericEvents.length} numeric readings (payload.calibrated !== true).`,
      action: "Seal readings with calibrated:true emitted by attested, calibrated sensors.",
      status: "OPEN",
    });
  }

  // ── GAP check 6: SPARSE_SAMPLE ──────────────────────────────────────────
  if (events.length < 3) {
    gaps.push({
      gap_id: nextGapId(),
      severity: "low",
      domain: "sampling",
      description: `Sparse sample: only ${events.length} sealed event(s) linked — fewer than 3 events reduces evidential weight.`,
      action: "Seal additional corroborating readings for the claim.",
      status: "OPEN",
    });
  }

  // ── Verdict ─────────────────────────────────────────────────────────────
  const anyHigh = gaps.some((g) => g.severity === "high");
  const anyMedium = gaps.some((g) => g.severity === "medium");
  let verdict: EisResult["verdict"];
  if (hwCount === 0 && anyHigh) {
    verdict = "UNSUPPORTED";
  } else if (anyHigh || anyMedium) {
    verdict = "PARTIAL";
  } else {
    verdict = "SUPPORTED";
  }

  // ── Confidence ──────────────────────────────────────────────────────────
  const coverageBonus = temporalGapFound ? 0 : 0.1;
  let confidence = 0.4 + 0.15 * kinds.length + 0.25 * hwRatio + coverageBonus;
  confidence = clamp(confidence, 0.05, 0.95);
  if (verdict === "UNSUPPORTED") {
    confidence = clamp(confidence, 0.05, 0.2);
  }

  // ── Summary (templated, deterministic) ──────────────────────────────────
  let worst: EisGap | null = null;
  for (const g of gaps) {
    if (!worst || SEVERITY_RANK[g.severity] > SEVERITY_RANK[worst.severity]) worst = g;
  }
  const worstPart = worst
    ? `worst gap ${worst.gap_id} (${worst.severity}/${worst.domain})`
    : "no gaps detected";
  const summary =
    `EIS rule engine (eis-rule-v1) evaluated ${events.length} sealed event(s) across ${kinds.length} ` +
    `modality(ies) [${kinds.join(", ")}]; hardware-attested ${hwCount}/${events.length}; ${worstPart}; ` +
    `verdict ${verdict}, confidence ${confidence.toFixed(2)}.`;

  return {
    verdict,
    confidence,
    gaps,
    summary,
    evaluatedSeqs: events.length,
  };
}
