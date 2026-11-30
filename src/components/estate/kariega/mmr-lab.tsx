"use client";

/**
 * MMR lab — step 9 of the acceptance pipeline, live.
 *
 * Builds a real Merkle Mountain Range over synthetic event leaves (sync
 * SHA-256, deterministic), generates inclusion proofs and verifies them
 * against the bagged root — then contrasts proof length with linear chain
 * replay at audit scale (up to 1,000,000 events, analytic bound).
 *
 * Doctrine note: leaves are `kariega-mmr-lab:event:<i>` digests — a
 * demonstration structure, clearly labelled, never fed into the real ledger.
 */

import { useMemo, useState } from "react";
import { Blocks, RefreshCw, ShieldX, TriangleAlert } from "lucide-react";

import { Slider } from "@/components/ui/slider";
import { sha256Hex } from "./crypto";
import { buildMmr, inclusionProof, verifyProof, leafHash, maxProofLength } from "./mmr";

const LIME = "var(--ground-lime)";
const RED = "var(--ground-red)";
const AMBER = "var(--ground-amber)";

const SIZES = [8, 64, 256, 1024];
const PROJECTION = [1_000, 10_000, 100_000, 250_000, 1_000_000];

function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

export function MmrLab() {
  const [size, setSize] = useState(64);
  const [proofIdx, setProofIdx] = useState(63);
  const [tampered, setTampered] = useState(false);
  const [projIdx, setProjIdx] = useState(3); // 250,000

  const mmr = useMemo(() => buildMmr(size), [size]);
  const idx = Math.min(proofIdx, size - 1);

  const proof = useMemo(() => inclusionProof(mmr, idx), [mmr, idx]);

  const verified = useMemo(() => {
    const entries = tampered
      ? proof.entries.map((e, i) => (i === 0 ? { ...e, hash: "0" + e.hash.slice(1) } : e))
      : proof.entries;
    return verifyProof(leafHash(idx), entries, mmr.root);
  }, [proof, mmr.root, idx, tampered]);

  const projN = PROJECTION[projIdx];
  const projProof = maxProofLength(projN);

  const siblingCount = proof.entries.filter((e) => e.kind === "sibling").length;
  const leftCount = proof.entries.filter((e) => e.kind === "left-peak").length;
  const rightCount = proof.entries.filter((e) => e.kind === "right-peak").length;

  return (
    <section className="vvu-panel p-4" aria-label="Merkle Mountain Range lab" data-testid="mmr-lab">
      <div className="flex flex-wrap items-center gap-2">
        <Blocks className="h-3.5 w-3.5" style={{ color: LIME }} />
        <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
          MMR LAB — INCLUSION PROOF vs LINEAR REPLAY
        </span>
        <span className="vvu-chip ml-auto">DEMO LEAVES — NOT THE LIVE LEDGER</span>
      </div>

      {/* chain size presets */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="vvu-label">CHAIN SIZE</span>
        {SIZES.map((s) => (
          <button
            key={s}
            className={`vvu-btn min-h-[36px] ${s === size ? "vvu-btn-primary" : ""}`}
            onClick={() => {
              setSize(s);
              setProofIdx(s - 1);
              setTampered(false);
            }}
          >
            {fmt(s)}
          </button>
        ))}
        <span className="mono ml-auto text-[10px] text-[var(--ground-dim)]">
          {fmt(mmr.leafCount)} leaves · {mmr.peaks.length} peak{mmr.peaks.length === 1 ? "" : "s"} · {fmt(mmr.nodeCount)} nodes
        </span>
      </div>

      {/* root */}
      <div className="mt-3 rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
        <div className="vvu-label mb-1">BAGGED ROOT — WHAT THE AUDITOR PINS</div>
        <div className="vvu-hash" data-testid="mmr-root">{mmr.root}</div>
      </div>

      {/* proof target */}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="vvu-label">VERIFY EVENT #</span>
            <span className="mono text-[12px] font-semibold" style={{ color: LIME }}>{fmt(idx + 1)}</span>
          </div>
          <Slider
            className="mt-3"
            min={0}
            max={size - 1}
            step={1}
            value={[idx]}
            onValueChange={(vals) => {
              setProofIdx(vals[0]);
              setTampered(false);
            }}
            aria-label="Event index to verify"
          />
          <div className="mono mt-1 text-[9px] text-[var(--ground-dim)]">
            leaf {idx} · mountain height {mmr.peaks[proof.peakIndex].height} · containing peak #{proof.peakIndex + 1}
          </div>
        </div>

        <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="vvu-label">PROOF COMPOSITION</span>
            <span
              className={`vvu-chip ${verified ? "vvu-chip-lime" : "vvu-chip-red"}`}
              data-testid="mmr-verify"
            >
              {verified ? "VERIFIED — ROOT MATCH" : tampered ? "TAMPER_DETECTED" : "ROOT MISMATCH"}
            </span>
          </div>
          <div className="mono mt-2 text-[11px] text-[var(--ground-text2)]" data-testid="mmr-proof-len">
            {proof.entries.length} hashes: {siblingCount} sibling · {leftCount} left-peak · {rightCount} right-peak
          </div>
          <div className="mono mt-1.5 text-[9.5px] leading-relaxed text-[var(--ground-dim)]">
            replay order: bag left peaks → climb mountain (bottom-up) → fold right peaks
          </div>
          <button
            className={`vvu-btn mt-2 min-h-[36px] ${tampered ? "" : "vvu-btn-primary"}`}
            onClick={() => setTampered((t) => !t)}
          >
            {tampered ? <RefreshCw className="h-3.5 w-3.5" /> : <ShieldX className="h-3.5 w-3.5" />}
            {tampered ? "RESTORE PROOF" : "TAMPER FIRST HASH BIT"}
          </button>
        </div>
      </div>

      {/* linear vs MMR comparison */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
          <div className="vvu-label mb-1">LINEAR CHAIN REPLAY</div>
          <div className="mono text-[22px] font-semibold" style={{ color: RED }}>
            {fmt(idx + 1)}
          </div>
          <div className="mono text-[9.5px] text-[var(--ground-dim)]">
            hashes recomputed from genesis — O(n), grows with every event sealed
          </div>
        </div>
        <div className="rounded border border-[rgba(200,255,0,0.35)] bg-[rgba(200,255,0,0.06)] p-3">
          <div className="vvu-label mb-1" style={{ color: "var(--ground-lime-dim)" }}>MMR INCLUSION PROOF</div>
          <div className="mono text-[22px] font-semibold" style={{ color: LIME }}>
            {proof.entries.length}
          </div>
          <div className="mono text-[9.5px] text-[var(--ground-dim)]">
            hashes checked against the pinned root — O(log n), bounded for any chain length
          </div>
        </div>
      </div>

      {/* audit-scale projection */}
      <div className="mt-4 rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="vvu-label">AUDIT-SCALE PROJECTION — WORST-CASE PROOF LENGTH</span>
          <TriangleAlert className="h-3 w-3" style={{ color: AMBER }} />
        </div>
        <Slider
          className="mt-3"
          min={0}
          max={PROJECTION.length - 1}
          step={1}
          value={[projIdx]}
          onValueChange={(vals) => setProjIdx(vals[0])}
          aria-label="Projected chain size"
        />
        <div className="mono mt-1 flex justify-between text-[9px] text-[var(--ground-dim)]">
          {PROJECTION.map((p, i) => (
            <span key={p} style={{ color: i === projIdx ? LIME : undefined }}>
              {p >= 1_000_000 ? "1M" : `${Math.round(p / 1000)}K`}
            </span>
          ))}
        </div>
        <div className="mono mt-2 text-[11px] leading-relaxed text-[var(--ground-text2)]" data-testid="mmr-projection">
          chain of {fmt(projN)} events → auditor checks ≤ {projProof} hashes ({fmt(projN)} for linear replay) —{" "}
          {Math.round(projN / Math.max(projProof, 1)).toLocaleString("en-US")}× fewer, and the gap widens with every site onboarded
        </div>
        <div className="mono mt-1 text-[9px] text-[var(--ground-dim)]">
          bound = ⌊log₂ n⌋ + popcount(n) − 1 — mountain height plus peak folds
        </div>
      </div>

      {/* structural hash note */}
      <div className="mono mt-3 text-[9.5px] leading-relaxed text-[var(--ground-dim)]">
        parent = SHA-256(left ‖ right) · append merges equal-height peaks immediately · bagged root = sequential fold
        over peaks — the same acceptance-pipeline semantics the memo specifies for step 9 (mmr insert) and step 10
        (proof generation). sha256Hex(leaf) here = <span style={{ color: "var(--ground-cyan)" }}>{sha256Hex("kariega-mmr-lab:event:0").slice(0, 16)}…</span>
      </div>
    </section>
  );
}
