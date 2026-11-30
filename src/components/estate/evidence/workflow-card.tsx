"use client";

import { useState } from "react";
import { Loader2, Send } from "lucide-react";

import { ApiError, patchJson, postJson, shortHash } from "./api";
import type { ReviewRecord, WorkflowItem } from "./types";

/** Defensive stage extraction — PATCH returns {item} per contract. */
function stageOf(resp: unknown): string | null {
  if (typeof resp !== "object" || resp === null) return null;
  const r = resp as { item?: WorkflowItem; stage?: unknown };
  if (r.item && typeof r.item.stage === "string") return r.item.stage;
  if (typeof r.stage === "string") return r.stage;
  return null;
}

interface WorkflowResult {
  id: string | null;
  stage: string | null;
  warnings: string[];
  fatal: string | null;
}

/**
 * "SEND TO WORKFLOW" control rendered on the verdict banner.
 * POST create → PATCH submit_review → PATCH apply_verdict, inline result.
 */
export function WorkflowSendPanel({
  review,
  claim,
  linkedSeqs,
  onUpdated,
}: {
  review: ReviewRecord;
  claim: string;
  linkedSeqs: number[];
  onUpdated?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WorkflowResult | null>(null);

  async function send() {
    setBusy(true);
    setResult(null);
    try {
      const created = await postJson<WorkflowItem>("/api/evidence/workflow", {
        claim,
        linked_seqs: linkedSeqs,
      });
      const id = created.id;
      let stage = typeof created.stage === "string" ? created.stage : null;
      const warnings: string[] = [];

      try {
        const sub = await patchJson<unknown>("/api/evidence/workflow", {
          id,
          action: "submit_review",
        });
        stage = stageOf(sub) ?? stage;
      } catch (err) {
        warnings.push(
          `submit_review failed: ${
            err instanceof ApiError ? err.code : "NETWORK_ERROR"
          }`
        );
      }

      try {
        const applied = await patchJson<unknown>("/api/evidence/workflow", {
          id,
          action: "apply_verdict",
          review_id: review.id,
          verdict: review.verdict,
          gaps: review.gaps,
        });
        stage = stageOf(applied) ?? stage;
      } catch (err) {
        warnings.push(
          `apply_verdict failed: ${
            err instanceof ApiError
              ? `${err.code}${err.reason ? ` — ${err.reason}` : ""}`
              : "NETWORK_ERROR"
          }`
        );
      }

      setResult({ id, stage, warnings, fatal: null });
      onUpdated?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setResult({
          id: null,
          stage: null,
          warnings: [],
          fatal: err.reason ? `${err.code} — ${err.reason}` : err.code,
        });
      } else {
        setResult({
          id: null,
          stage: null,
          warnings: [],
          fatal: "NETWORK_UNREACHABLE — workflow service offline",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      <button className="vvu-btn" onClick={() => void send()} disabled={busy}>
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Send className="h-3.5 w-3.5" />
        )}
        SEND TO WORKFLOW
      </button>
      {result?.id && result.stage ? (
        <span className="vvu-chip vvu-chip-lime">
          WORKFLOW {shortHash(result.id, 10)} → STAGE {result.stage}
        </span>
      ) : null}
      {result?.warnings.map((w) => (
        <span key={w} className="vvu-chip vvu-chip-amber">
          {w}
        </span>
      ))}
      {result?.fatal ? (
        <span className="vvu-chip vvu-chip-red">{result.fatal}</span>
      ) : null}
    </span>
  );
}

export default WorkflowSendPanel;
