"use client";

import { useRef, useState } from "react";
import { Eye, Loader2, NotebookPen, ScanLine } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";

import { SectionCard } from "./section-card";
import {
  ApiError,
  candidateNode,
  candidateSampledAt,
  postJson,
  sealEvent,
} from "./api";
import type {
  ExtractRequest,
  ExtractResponse,
  ExtractedCandidate,
} from "./types";

interface SealProgress {
  done: number;
  total: number;
}

interface SealSummary {
  sealed: number;
  rejected: number;
}

export function ExtractCard({ onMutate }: { onMutate: () => void }) {
  const [note, setNote] = useState("");
  const [nodeId, setNodeId] = useState("");
  const [sampledAt, setSampledAt] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ExtractedCandidate[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [sealing, setSealing] = useState(false);
  const [progress, setProgress] = useState<SealProgress | null>(null);
  const [summary, setSummary] = useState<SealSummary | null>(null);
  const [sealError, setSealError] = useState<string | null>(null);

  // VLM image extraction state
  const fileRef = useRef<HTMLInputElement>(null);
  const [vlmImage, setVlmImage] = useState<string | null>(null);
  const [vlmName, setVlmName] = useState<string>("");
  const [vlmExtracting, setVlmExtracting] = useState(false);
  const [vlmResult, setVlmResult] = useState<{
    title?: string | null;
    source?: string | null;
    category?: string | null;
    summary?: string | null;
    key_terms?: string[] | null;
    raw?: string;
  } | null>(null);
  const [vlmError, setVlmError] = useState<string | null>(null);
  const [vlmSealing, setVlmSealing] = useState(false);
  const [vlmSealed, setVlmSealed] = useState<string | null>(null);

  function toggle(index: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(candidates.map((_, i) => i)));
  }

  function clearAll() {
    setSelected(new Set());
  }

  function onPickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setVlmName(file.name);
    setVlmResult(null);
    setVlmError(null);
    setVlmSealed(null);
    const reader = new FileReader();
    reader.onload = () => {
      setVlmImage(typeof reader.result === "string" ? reader.result : null);
    };
    reader.readAsDataURL(file);
  }

  async function runVlmExtract() {
    if (!vlmImage) {
      setVlmError("select a field-note image first");
      return;
    }
    setVlmExtracting(true);
    setVlmError(null);
    setVlmResult(null);
    setVlmSealed(null);
    try {
      const res = await postJson<{
        ok: boolean;
        error?: string;
        detail?: string;
        structured?: {
          title?: string | null;
          source?: string | null;
          category?: string | null;
          summary?: string | null;
          key_terms?: string[] | null;
        } | null;
        raw?: string;
      }>("/api/evidence/extract/vlm", { image: vlmImage });
      if (!res.ok) {
        setVlmError(
          `${res.error ?? "VLM_ERROR"}${res.detail ? " — " + res.detail.slice(0, 120) : ""}`
        );
        return;
      }
      setVlmResult({ ...(res.structured ?? {}), raw: res.raw });
    } catch (err) {
      if (err instanceof ApiError) {
        setVlmError(err.reason ? `${err.code} — ${err.reason}` : err.code);
      } else {
        setVlmError("NETWORK_UNREACHABLE — VLM service offline");
      }
    } finally {
      setVlmExtracting(false);
    }
  }

  async function sealVlmAsNote() {
    if (!vlmResult) return;
    setVlmSealing(true);
    setVlmSealed(null);
    try {
      const title = vlmResult.title ?? "(unparsed VLM extraction)";
      const terms = Array.isArray(vlmResult.key_terms)
        ? vlmResult.key_terms.filter(Boolean).slice(0, 8).join(", ")
        : "";
      const note = [
        `VLM field-note extraction — ${vlmName || "image"}`,
        `title: ${title}`,
        vlmResult.source ? `source: ${vlmResult.source}` : "",
        vlmResult.category ? `category: ${vlmResult.category}` : "",
        terms ? `key_terms: ${terms}` : "",
        vlmResult.summary ? `summary: ${vlmResult.summary}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      await sealEvent({
        node_id: nodeId.trim() || "OPERATOR-01",
        kind: "operator.note",
        payload: { note },
        source: "operator-extracted-note",
      });
      setVlmSealed("SEALED");
      onMutate();
    } catch (err) {
      if (err instanceof ApiError) {
        setVlmSealed(`REJECTED — ${err.code}`);
      } else {
        setVlmSealed("REJECTED — NETWORK_ERROR");
      }
    } finally {
      setVlmSealing(false);
    }
  }

  async function runExtract() {
    setExtractError(null);
    setCandidates([]);
    setSelected(new Set());
    setSummary(null);
    setSealError(null);
    if (!note.trim()) {
      setExtractError("paste operator shift notes first — extraction runs on real text only");
      return;
    }
    setExtracting(true);
    try {
      const body: ExtractRequest = { note };
      const trimmedNode = nodeId.trim();
      const trimmedSampled = sampledAt.trim();
      if (trimmedNode) body.node_id = trimmedNode;
      if (trimmedSampled) body.sampled_at = trimmedSampled;
      const res = await postJson<ExtractResponse>(
        "/api/evidence/notes/extract",
        body
      );
      const extracted = Array.isArray(res.extracted) ? res.extracted : [];
      setCandidates(extracted);
      setSelected(new Set());
    } catch (err) {
      if (err instanceof ApiError) {
        setExtractError(err.reason ? `${err.code} — ${err.reason}` : err.code);
      } else {
        setExtractError("NETWORK_UNREACHABLE — extraction service offline");
      }
    } finally {
      setExtracting(false);
    }
  }

  async function sealSelected() {
    const order = [...selected].sort((a, b) => a - b);
    if (order.length === 0) return;
    setSealing(true);
    setSealError(null);
    setSummary(null);
    let sealedCount = 0;
    let rejected = 0;
    const rejectedCodes: string[] = [];
    for (let i = 0; i < order.length; i++) {
      setProgress({ done: i, total: order.length });
      const c = candidates[order[i]];
      if (!c) {
        rejected++;
        continue;
      }
      const sampled = candidateSampledAt(c);
      try {
        await sealEvent({
          node_id: candidateNode(c) || nodeId.trim() || "OPERATOR-01",
          kind: c.kind,
          payload: c.payload ?? {},
          ...(sampled ? { sampled_at: sampled } : {}),
          source: "operator-extracted-note",
        });
        sealedCount++;
      } catch (err) {
        rejected++;
        if (err instanceof ApiError) {
          rejectedCodes.push(`${c.kind}:${err.code}`);
        } else {
          rejectedCodes.push(`${c.kind}:NETWORK_ERROR`);
        }
      }
      setProgress({ done: i + 1, total: order.length });
    }
    setSealing(false);
    setProgress(null);
    setSummary({ sealed: sealedCount, rejected });
    if (rejectedCodes.length > 0) {
      setSealError(rejectedCodes.join(" · "));
    }
    onMutate();
  }

  return (
    <SectionCard
      num="02"
      title="NOTE EXTRACTION"
      aside={
        <span className="vvu-chip vvu-chip-amber">OPERATOR-EXTRACTED-NOTE</span>
      }
    >
      <div className="grid gap-3">
        <div>
          <label htmlFor="ext-note" className="vvu-label mb-1 block">
            OPERATOR SHIFT NOTES
          </label>
          <textarea
            id="ext-note"
            className="vvu-input mono min-h-[110px] resize-y"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Paste operator shift notes… e.g. Shift 06:00-14:00. Pump B flow gauge 102 lpm at 08:15. Acoustic panel reads 76 dB near compressor 2. No cavitation heard. GPS tag near bay 4."
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ext-node" className="vvu-label mb-1 block">
              NODE ID (optional)
            </label>
            <input
              id="ext-node"
              className="vvu-input mono"
              value={nodeId}
              onChange={(e) => setNodeId(e.target.value)}
              placeholder="OPERATOR-01"
              autoComplete="off"
            />
          </div>
          <div>
            <label htmlFor="ext-sampled" className="vvu-label mb-1 block">
              SAMPLED AT (optional — ISO 8601)
            </label>
            <input
              id="ext-sampled"
              className="vvu-input mono"
              value={sampledAt}
              onChange={(e) => setSampledAt(e.target.value)}
              placeholder="2025-07-04T08:15:00+02:00"
              autoComplete="off"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            className="vvu-btn vvu-btn-primary"
            onClick={() => void runExtract()}
            disabled={extracting}
          >
            {extracting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ScanLine className="h-3.5 w-3.5" />
            )}
            EXTRACT CANDIDATE READINGS
          </button>
          <button
            className="vvu-btn"
            onClick={selectAll}
            disabled={extracting || sealing || candidates.length === 0}
          >
            SELECT ALL
          </button>
          <button
            className="vvu-btn"
            onClick={clearAll}
            disabled={extracting || sealing || selected.size === 0}
          >
            CLEAR
          </button>
          <button
            className="vvu-btn vvu-btn-primary"
            onClick={() => void sealSelected()}
            disabled={extracting || sealing || selected.size === 0}
          >
            {sealing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <NotebookPen className="h-3.5 w-3.5" />
            )}
            SEAL SELECTED INTO CHAIN
            {selected.size > 0 && !sealing ? ` (${selected.size})` : ""}
          </button>

          {sealing && progress ? (
            <span className="mono text-[11px] text-[var(--ground-lime)]">
              Sealing {progress.done}/{progress.total}…
            </span>
          ) : null}
        </div>

        {extractError ? (
          <div className="rounded-md border border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.06)] px-3 py-2">
            <span className="vvu-chip vvu-chip-red">EXTRACTION ERROR</span>
            <p className="mono mt-1.5 text-[11px] text-[var(--ground-text2)]">
              {extractError}
            </p>
          </div>
        ) : null}

        {summary ? (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-[rgba(200,255,0,0.3)] bg-[rgba(200,255,0,0.05)] px-3 py-2">
            <span
              className={
                summary.rejected === 0
                  ? "vvu-chip vvu-chip-lime"
                  : "vvu-chip vvu-chip-amber"
              }
            >
              {summary.sealed} SEALED · {summary.rejected} REJECTED (FAIL-CLOSED)
            </span>
            {sealError ? (
              <span className="mono text-[10px] text-[var(--ground-dim)]">
                {sealError}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* candidate rows */}
        {candidates.length === 0 ? (
          <p className="mono text-[11px] text-[var(--ground-dim)]">
            {extracting
              ? "SCANNING NOTE FOR PHYSICAL QUANTITIES…"
              : "no extraction run yet — or zero physical quantities detected; nothing synthesized"}
          </p>
        ) : (
          <div className="max-h-80 space-y-2 overflow-y-auto rounded-lg border border-[var(--ground-line)] p-2 vvu-scroll">
            {candidates.map((c, i) => {
              const isSel = selected.has(i);
              return (
                <div
                  key={`${c.kind}-${i}`}
                  role="checkbox"
                  aria-checked={isSel}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault();
                      toggle(i);
                    }
                  }}
                  onClick={() => toggle(i)}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-md border px-3 py-2.5 transition-colors sm:flex-row sm:items-center sm:gap-3 ${
                    isSel
                      ? "border-[rgba(200,255,0,0.45)] bg-[rgba(200,255,0,0.06)]"
                      : "border-[var(--ground-line)] bg-[var(--ground-panel2)] hover:border-[var(--ground-line2)]"
                  }`}
                >
                  <Checkbox
                    checked={isSel}
                    onCheckedChange={() => toggle(i)}
                    onClick={(e) => e.stopPropagation()}
                    className="border-[var(--ground-line2)] bg-[var(--ground-panel)] data-[state=checked]:border-[var(--ground-lime)] data-[state=checked]:bg-[var(--ground-lime)] data-[state=checked]:text-[var(--ground)]"
                    aria-label={`select candidate ${c.kind}`}
                  />
                  <span className="vvu-chip shrink-0">{c.kind}</span>
                  <span className="mono shrink-0 text-[13px] font-semibold text-[var(--ground-text)]">
                    {c.value} {c.unit}
                  </span>
                  <span className="mono min-w-0 flex-1 truncate text-[10.5px] text-[var(--ground-dim)]">
                    {c.snippet}
                  </span>
                  <span className="mono shrink-0 text-[10px] text-[var(--ground-text2)]">
                    {candidateNode(c) || "—"}
                  </span>
                  <span className="vvu-chip vvu-chip-amber shrink-0">
                    {c.source || "operator-extracted-note"}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* VLM image extraction */}
        <div className="mt-2 rounded-lg border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="vvu-label">VLM IMAGE EXTRACT</span>
            <span className="vvu-chip vvu-chip-cyan">z-ai-web-dev-sdk</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
              onChange={onPickImage}
              className="hidden"
              aria-label="select field-note image"
            />
            <button
              type="button"
              className="vvu-btn"
              onClick={() => fileRef.current?.click()}
              disabled={vlmExtracting || vlmSealing}
            >
              <Eye className="h-3.5 w-3.5" />
              {vlmImage ? "CHANGE IMAGE" : "SELECT IMAGE"}
            </button>
            {vlmName ? (
              <span className="mono text-[11px] text-[var(--ground-text2)]">
                {vlmName}
              </span>
            ) : null}
            <button
              type="button"
              className="vvu-btn vvu-btn-primary"
              onClick={() => void runVlmExtract()}
              disabled={!vlmImage || vlmExtracting}
            >
              {vlmExtracting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ScanLine className="h-3.5 w-3.5" />
              )}
              VLM EXTRACT
            </button>
            {vlmResult ? (
              <button
                type="button"
                className="vvu-btn vvu-btn-primary"
                onClick={() => void sealVlmAsNote()}
                disabled={vlmSealing}
              >
                {vlmSealing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <NotebookPen className="h-3.5 w-3.5" />
                )}
                SEAL AS NOTE
              </button>
            ) : null}
          </div>

          {vlmError ? (
            <div className="mt-2 rounded-md border border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.06)] px-3 py-2">
              <span className="vvu-chip vvu-chip-red">VLM ERROR</span>
              <p className="mono mt-1.5 text-[11px] text-[var(--ground-text2)]">
                {vlmError}
              </p>
            </div>
          ) : null}

          {vlmResult ? (
            <div className="mt-2 space-y-1 rounded-md border border-[var(--ground-line)] bg-[var(--ground-panel)] px-3 py-2">
              <div className="mono text-[12px] font-semibold text-[var(--ground-text)]">
                {vlmResult.title ?? "(no title extracted)"}
              </div>
              {vlmResult.source ? (
                <div className="mono text-[10.5px] text-[var(--ground-dim)]">
                  source: {vlmResult.source}
                </div>
              ) : null}
              {vlmResult.category ? (
                <div className="mono text-[10.5px] text-[var(--ground-dim)]">
                  category: {vlmResult.category}
                </div>
              ) : null}
              {Array.isArray(vlmResult.key_terms) && vlmResult.key_terms.length ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {vlmResult.key_terms.slice(0, 10).map((t, i) => (
                    <span key={`${t}-${i}`} className="vvu-chip vvu-chip-amber">
                      {t}
                    </span>
                  ))}
                </div>
              ) : null}
              {vlmResult.summary ? (
                <p className="mono pt-1 text-[11px] leading-relaxed text-[var(--ground-text2)]">
                  {vlmResult.summary}
                </p>
              ) : null}
              {vlmSealed ? (
                <div className="pt-1">
                  <span
                    className={
                      vlmSealed.startsWith("SEALED")
                        ? "vvu-chip vvu-chip-lime"
                        : "vvu-chip vvu-chip-red"
                    }
                  >
                    {vlmSealed}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          <p className="mono mt-2 text-[10px] leading-relaxed text-[var(--ground-dim)]">
            VLM extraction runs server-side via z-ai-web-dev-sdk. The model output
            is operator-extracted, not hardware-attested — sealing it records the
            extraction itself as evidence of an operator reading, never as a
            sensor reading.
          </p>
        </div>

        <p className="mono text-[10px] leading-relaxed text-[var(--ground-dim)]">
          Extraction only detects quantities physically present in the note text.
          Candidates are sealed verbatim with source operator-extracted-note —
          the epistemic chain never invents readings.
        </p>
      </div>
    </SectionCard>
  );
}

export default ExtractCard;
