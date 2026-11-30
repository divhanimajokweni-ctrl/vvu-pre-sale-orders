"use client";

import { useMemo, useState } from "react";
import { ClipboardList, Copy, FileSearch, Loader2 } from "lucide-react";

import { Progress } from "@/components/ui/progress";

import { SectionCard } from "./section-card";
import { WorkflowSendPanel } from "./workflow-card";
import {
  ApiError,
  confidencePct,
  evaluatedCount,
  formatEventValue,
  postJson,
  severityChipClass,
  shortHash,
  truncate,
  verdictChipClass,
  zaTime,
} from "./api";
import type { EdgeEvent, ReviewRecord, ReviewRequest } from "./types";

const VERDICT_BANNER: Record<string, string> = {
  SUPPORTED: "border-[rgba(200,255,0,0.4)] bg-[rgba(200,255,0,0.04)]",
  PARTIAL: "border-[rgba(251,191,36,0.4)] bg-[rgba(251,191,36,0.04)]",
  UNSUPPORTED: "border-[rgba(248,113,113,0.45)] bg-[rgba(248,113,113,0.05)]",
};

const VERDICT_BAR: Record<string, string> = {
  SUPPORTED: "[&_[data-slot=progress-indicator]]:bg-[var(--ground-lime)]",
  PARTIAL: "[&_[data-slot=progress-indicator]]:bg-[var(--ground-amber)]",
  UNSUPPORTED: "[&_[data-slot=progress-indicator]]:bg-[var(--ground-red)]",
};

export function ReviewCard({
  events,
  reviews,
  onReviewsChanged,
  onMutate,
}: {
  events: EdgeEvent[];
  reviews: ReviewRecord[];
  onReviewsChanged: () => void;
  onMutate: () => void;
}) {
  const [claim, setClaim] = useState("");
  const [evidenceNotes, setEvidenceNotes] = useState("");
  const [selectedSeqs, setSelectedSeqs] = useState<Set<number>>(new Set());
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [review, setReview] = useState<ReviewRecord | null>(null);
  const [copied, setCopied] = useState(false);

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => b.seq - a.seq).slice(0, 50),
    [events]
  );

  function toggleSeq(seq: number) {
    setSelectedSeqs((prev) => {
      const next = new Set(prev);
      if (next.has(seq)) next.delete(seq);
      else next.add(seq);
      return next;
    });
  }

  function clearSeqs() {
    setSelectedSeqs(new Set());
  }

  async function runReview() {
    setRunError(null);
    if (!claim.trim()) {
      setRunError("claim text is required — state what the estate asserts");
      return;
    }
    setRunning(true);
    try {
      const body: ReviewRequest = {
        claim: claim.trim(),
        evidence_notes: evidenceNotes.trim(),
        linked_seqs: [...selectedSeqs].sort((a, b) => a - b),
      };
      const res = await postJson<ReviewRecord>("/api/evidence/review", body);
      setReview(res);
      onReviewsChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        setRunError(err.reason ? `${err.code} — ${err.reason}` : err.code);
      } else {
        setRunError("NETWORK_UNREACHABLE — review engine offline");
      }
    } finally {
      setRunning(false);
    }
  }

  async function copyReviewJson() {
    if (!review) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(review, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  const verdictClass = review ? (VERDICT_BANNER[review.verdict] ?? "") : "";
  const barClass = review ? (VERDICT_BAR[review.verdict] ?? "") : "";

  return (
    <SectionCard
      num="03"
      title="GAP REVIEW"
      aside={<span className="vvu-chip">EPISTEMIC INTEGRITY SCAN</span>}
    >
      <div className="grid gap-3">
        <div>
          <label htmlFor="rev-claim" className="vvu-label mb-1 block">
            CLAIM
          </label>
          <textarea
            id="rev-claim"
            className="vvu-input mono min-h-[72px] resize-y"
            value={claim}
            onChange={(e) => setClaim(e.target.value)}
            placeholder="Cooling pump B sustained flow above 100 LPM with zero cavitation spikes during shift"
          />
        </div>

        <div>
          <label htmlFor="rev-notes" className="vvu-label mb-1 block">
            EVIDENCE NOTES
          </label>
          <textarea
            id="rev-notes"
            className="vvu-input mono min-h-[72px] resize-y"
            value={evidenceNotes}
            onChange={(e) => setEvidenceNotes(e.target.value)}
            placeholder="Context for the reviewer: shift logs, calibration state, environmental conditions…"
          />
        </div>

        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="vvu-label">LINKED SEALED EVENTS</span>
            <span className="vvu-chip">
              {selectedSeqs.size} SELECTED
            </span>
            {selectedSeqs.size > 0 ? (
              <button
                className="vvu-chip cursor-pointer"
                onClick={clearSeqs}
                aria-label="clear selected sequences"
              >
                CLEAR
              </button>
            ) : null}
          </div>
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2 vvu-scroll">
            {sortedEvents.length === 0 ? (
              <span className="mono px-1 py-2 text-[10.5px] text-[var(--ground-dim)]">
                LEDGER EMPTY — SEAL EVENTS IN 01 FIRST
              </span>
            ) : (
              sortedEvents.map((ev) => {
                const isSel = selectedSeqs.has(ev.seq);
                return (
                  <button
                    key={ev.seq}
                    onClick={() => toggleSeq(ev.seq)}
                    aria-pressed={isSel}
                    title={`${ev.kind} · ${formatEventValue(ev)} · seq ${ev.seq}`}
                    className={`mono cursor-pointer rounded border px-2 py-1 text-[10px] tracking-[0.06em] transition-colors ${
                      isSel
                        ? "border-[rgba(200,255,0,0.5)] bg-[rgba(200,255,0,0.1)] text-[var(--ground-lime)]"
                        : "border-[var(--ground-line2)] bg-[var(--ground-panel2)] text-[var(--ground-text2)] hover:border-[var(--ground-lime-dim)] hover:text-[var(--ground-text)]"
                    }`}
                  >
                    #{ev.seq} {ev.kind} · {formatEventValue(ev)}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            className="vvu-btn vvu-btn-primary"
            onClick={() => void runReview()}
            disabled={running}
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSearch className="h-3.5 w-3.5" />
            )}
            RUN EIS REVIEW
          </button>
          {runError ? (
            <span className="vvu-chip vvu-chip-red">{runError}</span>
          ) : null}
        </div>

        {/* ---------------- verdict banner ---------------- */}
        {review ? (
          <div
            className={`mt-1 rounded-lg border p-4 ${verdictClass}`}
            role="status"
            aria-label={`review verdict ${review.verdict}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className={verdictChipClass(review.verdict)}>
                {review.verdict}
              </span>
              <span className="mono text-[10.5px] text-[var(--ground-text2)]">
                CONFIDENCE {confidencePct(review.confidence)}% · ENGINE{" "}
                {review.engine} · {evaluatedCount(review)} SEQS EVALUATED ·{" "}
                {shortHash(review.id, 12)}
              </span>
              <span className="vvu-label ml-auto">{zaTime(review.created_at)}</span>
            </div>

            <Progress
              value={confidencePct(review.confidence)}
              className={`mt-3 h-2 rounded-full bg-[var(--ground-line)] ${barClass}`}
              aria-label={`confidence ${confidencePct(review.confidence)} percent`}
            />

            <p className="mt-3 text-[13px] leading-relaxed text-[var(--ground-text)]">
              {review.summary}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <WorkflowSendPanel
                review={review}
                claim={claim.trim()}
                linkedSeqs={[...selectedSeqs].sort((a, b) => a - b)}
                onUpdated={onMutate}
              />
              <button
                className="vvu-btn"
                onClick={() => void copyReviewJson()}
                disabled={copied}
              >
                {copied ? (
                  <Copy className="h-3.5 w-3.5" />
                ) : (
                  <ClipboardList className="h-3.5 w-3.5" />
                )}
                {copied ? "COPIED" : "COPY REVIEW JSON"}
              </button>
            </div>

            {/* gap matrix */}
            {review.gaps.length > 0 ? (
              <div className="mt-4">
                <div className="vvu-label mb-1.5">GAP MATRIX</div>
                <div className="max-h-80 overflow-y-auto rounded-md border border-[var(--ground-line)] bg-[var(--ground-panel)] vvu-scroll">
                  {review.gaps.map((gap) => (
                    <div
                      key={gap.gap_id}
                      className="border-b border-[var(--ground-line)] px-3 py-2.5 last:border-b-0"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="vvu-chip">{gap.gap_id}</span>
                        <span className={severityChipClass(gap.severity)}>
                          {gap.severity}
                        </span>
                        <span className="vvu-chip">{gap.domain}</span>
                        {gap.status ? (
                          <span className="mono text-[9.5px] tracking-[0.1em] text-[var(--ground-dim)]">
                            {gap.status.toUpperCase()}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--ground-text)]">
                        {gap.description}
                      </p>
                      <p className="mono mt-1 text-[11px] leading-relaxed text-[var(--ground-text2)]">
                        ACTION: {gap.action}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mono mt-3 text-[11px] text-[var(--ground-dim)]">
                NO GAPS REPORTED — CLAIM FULLY COVERED BY LINKED EVIDENCE
              </p>
            )}
          </div>
        ) : null}

        {/* ---------------- past reviews ---------------- */}
        <div className="mt-2">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="vvu-label">PAST REVIEWS</span>
            <span className="vvu-chip">{reviews.length} ON RECORD</span>
          </div>
          <div className="max-h-64 overflow-y-auto rounded-lg border border-[var(--ground-line)] vvu-scroll">
            {reviews.length === 0 ? (
              <p className="mono px-3 py-5 text-center text-[11px] text-[var(--ground-dim)]">
                NO REVIEWS YET — RUN AN EIS REVIEW ABOVE
              </p>
            ) : (
              reviews.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-1.5 border-b border-[var(--ground-line)] px-3 py-2.5 last:border-b-0 sm:flex-row sm:items-center sm:gap-3"
                >
                  <span
                    className="mono min-w-0 flex-1 truncate text-[12px] text-[var(--ground-text)]"
                    title={r.claim || r.summary}
                  >
                    {truncate(r.claim || r.summary || r.id, 72)}
                  </span>
                  <span className={verdictChipClass(r.verdict)}>{r.verdict}</span>
                  <span className="mono shrink-0 text-[10.5px] text-[var(--ground-text2)]">
                    {confidencePct(r.confidence)}%
                  </span>
                  <span className="mono shrink-0 text-[10.5px] text-[var(--ground-text2)]">
                    {r.gaps.length} GAPS
                  </span>
                  <span className="mono shrink-0 text-[10px] text-[var(--ground-dim)]">
                    {zaTime(r.created_at)}
                  </span>
                  <button
                    className="vvu-chip vvu-chip-lime shrink-0 cursor-pointer"
                    onClick={() => setReview(r)}
                    aria-label={`load review ${r.id}`}
                  >
                    VIEW
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

export default ReviewCard;
