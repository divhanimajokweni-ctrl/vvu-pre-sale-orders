"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileCheck2,
  ListChecks,
  RefreshCw,
  Stamp,
} from "lucide-react";

import { patchWorkflow } from "@/components/estate/command/api";
import { EmptyState, OfflineState, SectionHead } from "@/components/estate/command/bits";
import { useChainData } from "@/components/estate/command/use-chain-data";
import {
  STAGE_ORDER,
  fmtTime,
  itemLinkedSeqs,
  itemNotes,
  itemUpdatedAt,
  itemVerdict,
  stageChipClass,
  verdictChipClass,
  type WorkflowNote,
  type WorkflowStage,
} from "@/components/estate/command/types";

const STAGE_ACCENT: Record<string, string> = {
  INGESTED: "var(--ground-cyan)",
  GAP_REVIEW_PENDING: "var(--ground-amber)",
  REMEDIATION_REQUIRED: "var(--ground-red)",
  SEALED: "var(--ground-lime)",
};

const VERDICTS = ["SUPPORTED", "PARTIAL", "UNSUPPORTED"] as const;

function seqChips(seqs: number[]): { chips: string[]; overflow: number } {
  const shown = seqs.slice(0, 4).map((s) => `SEQ ${s}`);
  return { chips: shown, overflow: Math.max(0, seqs.length - 4) };
}

interface RowForms {
  verdict: string;
  reviewId: string;
  gapsJson: string;
  note: string;
  author: string;
}

function WorkflowRow({
  id,
  stage,
  claim,
  linked,
  verdict,
  noteLog,
  updatedAt,
  refresh,
}: {
  id: string;
  stage: string;
  claim: string;
  linked: number[];
  verdict: string | null;
  noteLog: WorkflowNote[];
  updatedAt: string;
  refresh: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [sealBlocked, setSealBlocked] = useState<string | null>(null);
  const [showVerdictForm, setShowVerdictForm] = useState(false);
  const [forms, setForms] = useState<RowForms>({
    verdict: "SUPPORTED",
    reviewId: "",
    gapsJson: "",
    note: "",
    author: "OPS-01",
  });

  const seqs = useMemo(() => seqChips(linked), [linked]);

  const run = async (body: Record<string, unknown>, successMsg: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    setOkMsg(null);
    setSealBlocked(null);
    const res = await patchWorkflow({ id, ...body });
    setBusy(false);
    if (!res.ok) {
      if (body.action === "seal" && res.status === 409) {
        setSealBlocked(res.error ?? "SEAL_BLOCKED — precondition failed");
      } else {
        setError(`${res.error} — action not applied`);
      }
      return false;
    }
    setOkMsg(successMsg);
    await refresh();
    return true;
  };

  const applyVerdict = async () => {
    let gaps: unknown[] = [];
    const raw = forms.gapsJson.trim();
    if (raw.length > 0) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
          setError("gaps JSON must be an array of gap objects");
          return;
        }
        gaps = parsed;
      } catch {
        setError("gaps JSON parse failed — paste a valid JSON array");
        return;
      }
    }
    await run(
      {
        action: "apply_verdict",
        review_id: forms.reviewId.trim() || null,
        verdict: forms.verdict,
        gaps,
      },
      `VERDICT ${forms.verdict} APPLIED`
    );
  };

  const logRemediation = async () => {
    if (forms.note.trim().length === 0) {
      setError("remediation note is required before logging");
      return;
    }
    await run(
      {
        action: "add_note",
        note: forms.note.trim(),
        author: forms.author.trim() || "OPS-01",
      },
      "REMEDIATION LOGGED"
    );
  };

  const seal = async () => {
    await run({ action: "seal" }, "WORKFLOW SEALED");
  };

  return (
    <div className="vvu-panel overflow-hidden">
      {/* Row header — collapsed summary */}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-2 px-3.5 py-3 text-left transition-colors hover:bg-[var(--ground-panel2)]"
      >
        {open ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-[var(--ground-dim)]" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ground-dim)]" />
        )}
        <span className="mono min-w-0 flex-1 truncate text-[12px] text-[var(--ground-text)]" title={claim}>
          {claim || "(untitled claim)"}
        </span>
        <span className={stageChipClass(stage)}>{stage}</span>
        {verdict ? <span className={verdictChipClass(verdict)}>{verdict}</span> : null}
        <span className="mono shrink-0 text-[9.5px] text-[var(--ground-dim)]">{fmtTime(updatedAt)}</span>
      </button>

      {open ? (
        <div className="border-t border-[var(--ground-line)] bg-[var(--ground-panel2)] px-3.5 py-3">
          {/* Meta line */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="vvu-chip">ID {id}</span>
            {seqs.chips.map((c) => (
              <span key={c} className="vvu-chip vvu-chip-cyan">
                {c}
              </span>
            ))}
            {seqs.overflow > 0 ? <span className="vvu-chip">+{seqs.overflow} MORE</span> : null}
            {seqs.chips.length === 0 && seqs.overflow === 0 ? (
              <span className="vvu-chip vvu-chip-amber">NO LINKED SEQS</span>
            ) : null}
          </div>

          {/* Notes log */}
          <div className="mt-3">
            <div className="vvu-label mb-1.5">REMEDIATION NOTES LOG</div>
            {noteLog.length === 0 ? (
              <div className="mono text-[10.5px] text-[var(--ground-dim)]">NO REMEDIATION NOTES</div>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1 vvu-scroll">
                {noteLog.map((n, i) => (
                  <div
                    key={`${n.at}-${i}`}
                    className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel)] px-2.5 py-1.5"
                  >
                    <div className="mono flex flex-wrap items-center gap-2 text-[9.5px] text-[var(--ground-dim)]">
                      <span>{fmtTime(n.at)}</span>
                      <span className="text-[var(--ground-cyan)]">{n.author}</span>
                    </div>
                    <div className="mono mt-0.5 text-[11px] leading-relaxed text-[var(--ground-text2)]">{n.note}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Actions by stage */}
          <div className="mt-3 space-y-3">
            {stage === "INGESTED" ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  className="vvu-btn vvu-btn-primary"
                  disabled={busy}
                  onClick={() => void run({ action: "submit_review" }, "SUBMITTED FOR GAP REVIEW")}
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  SUBMIT FOR REVIEW
                </button>
                <span className="mono text-[10px] text-[var(--ground-dim)]">
                  routes claim into GAP_REVIEW_PENDING for EIS evaluation
                </span>
              </div>
            ) : null}

            {stage === "GAP_REVIEW_PENDING" ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    className="vvu-btn"
                    disabled={busy}
                    onClick={() => {
                      window.location.hash = "#/evidence";
                    }}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    RUN EIS REVIEW IN EVIDENCE
                  </button>
                  <button
                    className="vvu-btn vvu-btn-primary"
                    disabled={busy}
                    onClick={() => setShowVerdictForm((s) => !s)}
                    aria-expanded={showVerdictForm}
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    {showVerdictForm ? "HIDE VERDICT FORM" : "APPLY VERDICT"}
                  </button>
                </div>
                {/* Apply verdict mini-form */}
                {showVerdictForm ? (
                <div className="rounded border border-[var(--ground-line2)] bg-[var(--ground-panel)] p-3">
                  <div className="vvu-label mb-2">APPLY VERDICT — MANUAL OPERATOR ACTION</div>
                  <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
                    <select
                      aria-label="Verdict"
                      className="vvu-input mono text-[11px]"
                      value={forms.verdict}
                      onChange={(e) => setForms((f) => ({ ...f, verdict: e.target.value }))}
                    >
                      {VERDICTS.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="Review id"
                      className="vvu-input mono text-[11px]"
                      placeholder="review_id (e.g. rev_…)"
                      value={forms.reviewId}
                      onChange={(e) => setForms((f) => ({ ...f, reviewId: e.target.value }))}
                    />
                  </div>
                  <textarea
                    aria-label="Gaps JSON"
                    className="vvu-input mono mt-2 min-h-[72px] text-[10.5px]"
                    placeholder='paste gaps JSON array — [{"gap_id":"…","severity":"HIGH","domain":"…","description":"…","action":"…","status":"OPEN"}]'
                    value={forms.gapsJson}
                    onChange={(e) => setForms((f) => ({ ...f, gapsJson: e.target.value }))}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      className="vvu-btn vvu-btn-primary"
                      disabled={busy}
                      onClick={() => void applyVerdict()}
                    >
                      COMMIT VERDICT
                    </button>
                    <span className="mono text-[9.5px] text-[var(--ground-dim)]">
                      PATCH action=apply_verdict · gaps parsed client-side, empty array allowed
                    </span>
                  </div>
                </div>
                ) : null}
              </div>
            ) : null}

            {stage === "REMEDIATION_REQUIRED" ? (
              <div className="space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
                  <input
                    aria-label="Remediation author"
                    className="vvu-input mono text-[11px]"
                    placeholder="author (e.g. OPS-01)"
                    value={forms.author}
                    onChange={(e) => setForms((f) => ({ ...f, author: e.target.value }))}
                  />
                  <input
                    aria-label="Remediation note"
                    className="vvu-input mono text-[11px]"
                    placeholder="remediation note — what was corrected on site"
                    value={forms.note}
                    onChange={(e) => setForms((f) => ({ ...f, note: e.target.value }))}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button className="vvu-btn" disabled={busy} onClick={() => void logRemediation()}>
                    LOG REMEDIATION
                  </button>
                  <button className="vvu-btn vvu-btn-primary" disabled={busy} onClick={() => void seal()}>
                    <Stamp className="h-3.5 w-3.5" />
                    SEAL
                  </button>
                  <span className="mono text-[9.5px] text-[var(--ground-dim)]">
                    seal requires explicit operator sign-off — human-in-the-loop
                  </span>
                </div>
                {sealBlocked ? (
                  <div className="mono rounded border border-[rgba(248,113,113,0.5)] bg-[rgba(248,113,113,0.08)] px-2.5 py-2 text-[11px] text-[var(--ground-red)]">
                    SEAL_BLOCKED — {sealBlocked}
                  </div>
                ) : null}
              </div>
            ) : null}

            {stage === "SEALED" ? (
              <div className="flex flex-wrap items-center gap-2 rounded border border-[rgba(200,255,0,0.4)] bg-[rgba(200,255,0,0.08)] px-3 py-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--ground-lime)]" />
                <span className="mono text-[11px] tracking-[0.08em] text-[var(--ground-lime)]">
                  VERIFIED AND SEALED — audit certificate
                </span>
                <a
                  href="/api/evidence/audit/certificate"
                  target="_blank"
                  rel="noreferrer"
                  className="vvu-link mono ml-auto inline-flex items-center gap-1 text-[11px]"
                >
                  OPEN AUDIT CERTIFICATE
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ) : null}

            {/* Action feedback */}
            {busy ? (
              <div className="mono text-[10px] text-[var(--ground-dim)]">APPLYING ACTION — PATCH /api/evidence/workflow…</div>
            ) : null}
            {error ? (
              <div className="mono rounded border border-[rgba(248,113,113,0.5)] bg-[rgba(248,113,113,0.08)] px-2.5 py-2 text-[11px] text-[var(--ground-red)]">
                {error}
              </div>
            ) : null}
            {okMsg && !error && !sealBlocked ? (
              <div className="mono rounded border border-[rgba(200,255,0,0.4)] bg-[rgba(200,255,0,0.08)] px-2.5 py-2 text-[11px] text-[var(--ground-lime)]">
                {okMsg}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function OpsWorkspace() {
  const { workflow, loading, refreshing, refresh, lastSweepAt } = useChainData();

  const counts = useMemo(() => {
    const base: Record<string, number> = {
      INGESTED: 0,
      GAP_REVIEW_PENDING: 0,
      REMEDIATION_REQUIRED: 0,
      SEALED: 0,
    };
    for (const item of workflow ?? []) {
      base[item.stage] = (base[item.stage] ?? 0) + 1;
    }
    return base;
  }, [workflow]);

  const queue = useMemo(() => {
    if (!workflow) return [];
    const rank: Record<string, number> = { REMEDIATION_REQUIRED: 0, GAP_REVIEW_PENDING: 1, INGESTED: 2, SEALED: 3 };
    return [...workflow].sort((a, b) => (rank[a.stage] ?? 9) - (rank[b.stage] ?? 9));
  }, [workflow]);

  const openCount = counts.INGESTED + counts.GAP_REVIEW_PENDING + counts.REMEDIATION_REQUIRED;

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-6 pb-28 md:pb-10 space-y-6">
      <SectionHead
        label="OPS SWEEP"
        title="EVIDENCE WORKFLOW LIFECYCLE"
        chips={
          <>
            <span className="vvu-chip vvu-chip-amber">HUMAN-IN-THE-LOOP</span>
            <span className="vvu-chip">PATCH /api/evidence/workflow</span>
          </>
        }
      />

      {/* Stage pipeline strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {STAGE_ORDER.map((stage: WorkflowStage, i) => {
          const accent = STAGE_ACCENT[stage];
          return (
            <div key={stage} className="vvu-panel relative p-3.5">
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: accent }} />
                <span className="vvu-label">{stage.replace(/_/g, " ")}</span>
                {i < STAGE_ORDER.length - 1 ? (
                  <ChevronRight
                    aria-hidden
                    className="absolute right-1.5 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-[var(--ground-dim)] md:block"
                  />
                ) : null}
              </div>
              <div className="mono mt-1.5 text-[24px] font-semibold leading-none" style={{ color: accent }}>
                {workflow ? counts[stage] : "—"}
              </div>
              <div className="mono mt-1 text-[9.5px] text-[var(--ground-dim)]">
                {stage === "SEALED" ? "audit certified" : "awaiting transition"}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* WORKFLOW QUEUE */}
        <section className="vvu-panel p-4" aria-label="Workflow queue">
          <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
            WORKFLOW QUEUE — EXPAND A CLAIM TO ACT
          </div>
          {workflow === null ? (
            <OfflineState what="workflow lifecycle" />
          ) : queue.length === 0 ? (
            <EmptyState
              title={loading ? "SYNCING WORKFLOW…" : "NO WORKFLOW ITEMS"}
              hint="claims enter the pipeline from EVIDENCE capture — submit them for gap review to populate this queue"
            />
          ) : (
            <div className="max-h-[620px] space-y-2.5 overflow-y-auto pr-1 vvu-scroll">
              {queue.map((item) => (
                <WorkflowRow
                  key={item.id}
                  id={item.id}
                  stage={item.stage}
                  claim={item.claim}
                  linked={itemLinkedSeqs(item)}
                  verdict={itemVerdict(item)}
                  noteLog={itemNotes(item)}
                  updatedAt={itemUpdatedAt(item)}
                  refresh={refresh}
                />
              ))}
            </div>
          )}
        </section>

        {/* RIGHT RAIL */}
        <div className="space-y-4">
          <section className="vvu-panel p-4" aria-label="Sweep summary">
            <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
              SWEEP SUMMARY
            </div>
            <div className="space-y-2">
              {STAGE_ORDER.map((stage) => (
                <div key={stage} className="flex items-center justify-between gap-2">
                  <span className="mono text-[10.5px] tracking-[0.08em] text-[var(--ground-text2)]">
                    {stage.replace(/_/g, " ")}
                  </span>
                  <span className="mono text-[12px]" style={{ color: STAGE_ACCENT[stage] }}>
                    {workflow ? counts[stage] : "—"}
                  </span>
                </div>
              ))}
              <div className="border-t border-[var(--ground-line)] pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="mono text-[10.5px] tracking-[0.08em] text-[var(--ground-text)]">OPEN TOTAL</span>
                  <span className="mono text-[12px] text-[var(--ground-lime)]">{workflow ? openCount : "—"}</span>
                </div>
              </div>
            </div>
            <div className="mono mt-3 text-[9.5px] text-[var(--ground-dim)]">
              LAST SWEEP {lastSweepAt ? fmtTime(lastSweepAt) : "—"}
            </div>
            <button className="vvu-btn mt-3 w-full" disabled={refreshing} onClick={() => void refresh()}>
              <RefreshCw className={`h-3.5 w-3.5${refreshing ? " animate-spin" : ""}`} />
              {refreshing ? "SWEEPING…" : "RUN SWEEP NOW"}
            </button>
          </section>

          <section className="vvu-panel p-4" aria-label="Doctrine note">
            <div className="vvu-label mb-2">DOCTRINE NOTE</div>
            <p className="mono text-[10.5px] leading-relaxed text-[var(--ground-text2)]">
              safety-critical transitions require explicit operator sign-off (human-in-the-loop). No stage advances
              autonomously — seal, verdict-apply and remediation are operator actions, logged with author + timestamp
              in the remediation notes.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
