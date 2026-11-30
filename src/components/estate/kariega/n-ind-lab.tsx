"use client";

/**
 * N_ind lab — Participation Ratio calculator.
 *
 * Model: k channels with equicorrelation ρ. The evidence correlation matrix
 * has known eigenvalues: one shared component λ₁ = 1+(k−1)ρ and k−1
 * independent residuals λᵢ = 1−ρ. The participation ratio
 * N_ind = (Σλᵢ)² / Σλᵢ²  (trace = k) then reads directly:
 *   N_ind = k² / (λ₁² + (k−1)·λᵣ²)
 *
 * Calibration anchors (from the transfer analysis): 5 channels at ρ≈0.90 →
 * N_ind ≈ 1.2 (single-source artifact); 5 channels at ρ≈0.10 → N_ind ≈ 4.8
 * (independent confirmation). Thresholds: ≥2 verified · <1.5 operator review.
 */

import { useMemo, useState } from "react";
import { Sigma } from "lucide-react";

import { Slider } from "@/components/ui/slider";
import { ZoneBar } from "@/components/estate/command/bits";
import { NIND_THRESHOLDS } from "@/lib/estate/kariega";

const LIME = "var(--ground-lime)";
const AMBER = "var(--ground-amber)";
const RED = "var(--ground-red)";

const PRESETS = [
  { label: "INDEPENDENT CONFIRMATION", k: 5, rho: 0.1 },
  { label: "GREY ZONE", k: 4, rho: 0.72 },
  { label: "CORRELATED ARTIFACT", k: 5, rho: 0.9 },
];

interface Verdict {
  verdict: string;
  action: string;
  color: string;
}

function judge(nInd: number): Verdict {
  if (nInd >= 2) {
    const t = NIND_THRESHOLDS[0];
    return { verdict: t.verdict, action: t.action, color: LIME };
  }
  if (nInd >= 1.5) {
    const t = NIND_THRESHOLDS[1];
    return { verdict: t.verdict, action: t.action, color: AMBER };
  }
  const t = NIND_THRESHOLDS[2];
  return { verdict: t.verdict, action: t.action, color: RED };
}

export function NIndLab() {
  const [k, setK] = useState(5);
  const [rho, setRho] = useState(0.1);

  const model = useMemo(() => {
    const lambdaShared = 1 + (k - 1) * rho;
    const lambdaResidual = 1 - rho;
    const sumSq = lambdaShared * lambdaShared + (k - 1) * lambdaResidual * lambdaResidual;
    const nInd = (k * k) / sumSq;
    const sharedShare = lambdaShared / k;
    const residualShare = ((k - 1) * lambdaResidual) / k;
    return { lambdaShared, lambdaResidual, nInd, sharedShare, residualShare };
  }, [k, rho]);

  const v = judge(model.nInd);

  return (
    <section className="vvu-panel p-4" aria-label="Participation ratio calculator" data-testid="nind-lab">
      <div className="flex flex-wrap items-center gap-2">
        <Sigma className="h-3.5 w-3.5" style={{ color: LIME }} />
        <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
          N_IND LAB — CONTINUOUS MULTI-SOURCE CONFIDENCE
        </span>
        <span className="vvu-chip vvu-chip-cyan ml-auto">EQUICORRELATION MODEL · λ SPECTRUM EXACT</span>
      </div>

      {/* verdict readout */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <div className="vvu-label">N_IND — LATENT INDEPENDENT SOURCES</div>
          <div
            className="mono text-[38px] font-semibold leading-none tracking-tight"
            style={{ color: v.color }}
            data-testid="nind-value"
          >
            {model.nInd.toFixed(2)}
          </div>
          <div className="mono mt-1 text-[10px] text-[var(--ground-dim)]">
            {k} channel{k === 1 ? "" : "s"} · pairwise correlation ρ = {rho.toFixed(2)}
          </div>
        </div>
        <div className="sm:text-right">
          <span
            className="vvu-chip"
            style={{ borderColor: `${v.color}55`, color: v.color, background: "transparent" }}
            data-testid="nind-verdict"
          >
            {v.verdict}
          </span>
          <div className="mono mt-1.5 max-w-[260px] text-[10px] leading-relaxed text-[var(--ground-text2)] sm:ml-auto">
            {v.action}
          </div>
        </div>
      </div>

      {/* zone bar */}
      <div className="mt-4">
        <ZoneBar
          value={model.nInd}
          min={1}
          max={k}
          zones={[
            { from: 1, to: 1.5, color: RED },
            { from: 1.5, to: 2, color: AMBER },
            { from: 2, to: k, color: LIME },
          ]}
          markerColor={v.color}
        />
        <div className="mono mt-1 flex justify-between text-[9px] text-[var(--ground-dim)]">
          <span>1.0</span>
          <span>1.5 · ARTIFACT BOUNDARY</span>
          <span>2.0 · DUAL-WITNESS GATE</span>
          <span>{k}.0</span>
        </div>
      </div>

      {/* controls */}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="vvu-label">CHANNELS k</span>
            <span className="mono text-[12px] font-semibold" style={{ color: LIME }}>{k}</span>
          </div>
          <Slider
            className="mt-3"
            min={2}
            max={8}
            step={1}
            value={[k]}
            onValueChange={(vals) => setK(vals[0])}
            aria-label="Number of sensor channels"
          />
          <div className="mono mt-1 text-[9px] text-[var(--ground-dim)]">sensor modalities feeding the site aggregator</div>
        </div>
        <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="vvu-label">PAIRWISE CORRELATION ρ</span>
            <span className="mono text-[12px] font-semibold" style={{ color: LIME }}>{rho.toFixed(2)}</span>
          </div>
          <Slider
            className="mt-3"
            min={0}
            max={0.95}
            step={0.01}
            value={[rho]}
            onValueChange={(vals) => setRho(vals[0])}
            aria-label="Pairwise correlation between channels"
          />
          <div className="mono mt-1 text-[9px] text-[var(--ground-dim)]">0 = fully independent · 0.95 = one event, many wires</div>
        </div>
      </div>

      {/* presets */}
      <div className="mt-3 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            className="vvu-btn min-h-[36px]"
            onClick={() => {
              setK(p.k);
              setRho(p.rho);
            }}
          >
            {p.label}
            <span className="text-[9px] text-[var(--ground-dim)]">{p.k}CH · ρ{p.rho.toFixed(2)}</span>
          </button>
        ))}
      </div>

      {/* eigenvalue spectrum breakdown */}
      <div className="mt-4 rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
        <div className="vvu-label mb-2">EIGENVALUE SPECTRUM — WHO IS ACTUALLY TALKING</div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <div>
            <div className="mono flex justify-between text-[10px] text-[var(--ground-text2)]">
              <span>λ₁ shared component</span>
              <span>{model.lambdaShared.toFixed(2)} · {(model.sharedShare * 100).toFixed(0)}% of variance</span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-sm bg-[var(--ground-panel)]">
              <div
                className="h-full"
                style={{ width: `${model.sharedShare * 100}%`, background: RED, opacity: 0.55 }}
              />
            </div>
            <div className="mono mt-1 text-[9px] text-[var(--ground-dim)]">
              1 + (k−1)·ρ — one physical event wired through every channel
            </div>
          </div>
          <div>
            <div className="mono flex justify-between text-[10px] text-[var(--ground-text2)]">
              <span>λ₂…λ{k} independent residuals</span>
              <span>{model.lambdaResidual.toFixed(2)} each · {(model.residualShare * 100).toFixed(0)}% of variance</span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-sm bg-[var(--ground-panel)]">
              <div
                className="h-full"
                style={{ width: `${model.residualShare * 100}%`, background: LIME, opacity: 0.55 }}
              />
            </div>
            <div className="mono mt-1 text-[9px] text-[var(--ground-dim)]">
              1 − ρ each — genuinely separate physical sources
            </div>
          </div>
        </div>
        <div className="mono mt-3 border-t border-[var(--ground-line)] pt-2 text-[10px] leading-relaxed text-[var(--ground-cyan)]">
          N_ind = (Σλᵢ)² / Σλᵢ² = k² / (λ₁² + (k−1)·λᵣ²) — trace invariant Σλᵢ = k
        </div>
      </div>
    </section>
  );
}
