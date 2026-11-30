"use client";

import { Boxes, ExternalLink } from "lucide-react";

import { SectionCard } from "./section-card";

const FACTS: { label: string; value: string }[] = [
  { label: "PRECINCT", value: "Bird Street Campus & Central" },
  { label: "COORDS", value: "33.9581° S, 25.6192° E" },
  { label: "FOOTPRINT", value: "22,270 m²" },
  { label: "ENCLOSED VOLUME", value: "179,612 m³" },
  { label: "RUNOFF COEFFICIENT", value: "C 0.82–0.88" },
];

/**
 * Section 05 — reference digital-twin pointer. Compact, iframe-free:
 * static mini-facts + sovereign twin handoff. Epistemically decoupled
 * from the evidentiary sensor chain (PARAMETRIC_FIXTURE, not evidence).
 */
export function TwinCard() {
  return (
    <SectionCard
      num="05"
      title="GQEBERHA REFERENCE TWIN (NOT SENSOR EVIDENCE)"
      aside={<span className="vvu-chip">PARAMETRIC FIXTURE</span>}
    >
      <span className="vvu-chip vvu-chip-amber max-w-full whitespace-normal">
        REFERENCE MODEL — DECOUPLED FROM EVIDENTIARY SENSOR TRUTH UNLESS BOUND
        TO SEALED EDGEEVENTS
      </span>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-4">
          <div className="vvu-label mb-3">SITE FACTS</div>
          <dl className="grid gap-2">
            {FACTS.map((f) => (
              <div
                key={f.label}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ground-line)] pb-2 last:border-b-0 last:pb-0"
              >
                <dt className="vvu-label">{f.label}</dt>
                <dd className="mono text-[12.5px] text-[var(--ground-text)]">
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="vvu-panel vvu-scan flex flex-col justify-between gap-4 p-4">
          <div>
            <div className="flex items-center gap-2">
              <Boxes className="h-3.5 w-3.5 text-[var(--ground-lime)]" />
              <span className="vvu-label">EPISTEMIC LABEL</span>
            </div>
            <p className="mono mt-2 text-[11px] leading-relaxed text-[var(--ground-text2)]">
              SOURCE_TYPE: PARAMETRIC_FIXTURE. This twin is a planning and
              massing reference only. It carries zero evidentiary weight in the
              WORM ledger unless a claim is explicitly bound to sealed
              EdgeEvents captured in section 01.
            </p>
            <p className="mono mt-2 text-[11px] leading-relaxed text-[var(--ground-dim)]">
              Fire never emits proven. Sensors measure; models at best predict.
            </p>
          </div>
          <button
            className="vvu-btn vvu-btn-primary self-start"
            onClick={() => {
              window.location.hash = "#/twin";
            }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            OPEN SOVEREIGN TWIN →
          </button>
        </div>
      </div>
    </SectionCard>
  );
}

export default TwinCard;
