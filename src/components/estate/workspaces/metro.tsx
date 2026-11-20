"use client";

/**
 * #/metro - METRO MASSING workspace.
 *
 * Struandale corridor massing on the left, estate-wide comparison table,
 * rational Q50 stormwater panel and the category legend on the right.
 * All figures reference the PARAMETRIC_FIXTURE datasets and the ground
 * civil audit - not live telemetry.
 */

import dynamic from "next/dynamic";
import {
  HYDROLOGY,
  PRECINCTS,
  precinctStats,
} from "@/lib/estate/gqeberha";

const GqeberhaTwin = dynamic(() => import("@/components/estate/twin/gqeberha-twin"), {
  ssr: false,
  loading: () => (
    <div className="vvu-panel flex h-[520px] items-center justify-center">
      <span className="vvu-label">initializing webgl engine…</span>
    </div>
  ),
});

/**
 * Mirrors the twin engine's category palette (kept local so the THREE
 * bundle is not pulled into this surface).
 */
const CATEGORY_LEGEND: { label: string; color: string }[] = [
  { label: "Academic", color: "#87d69b" },
  { label: "Cultural", color: "#63c7d6" },
  { label: "Heritage", color: "#e8b954" },
  { label: "Civic", color: "#c7f0f7" },
  { label: "Commercial", color: "#94a8b0" },
  { label: "Residential", color: "#7f9e8e" },
  { label: "Mixed-Use", color: "#a8c5b8" },
  { label: "Industrial", color: "#f08c70" },
  { label: "Logistics", color: "#d4a373" },
  { label: "Infrastructure", color: "#c586c0" },
  { label: "Civil", color: "#4ec9b0" },
];

const COVERAGE_LABELS: Record<string, string> = {
  struandale: "Struandale",
  "deal-party": "Deal Party",
  markman: "Markman",
  "coega-idz": "Coega IDZ",
};

export default function MetroWorkspace() {
  const rows = PRECINCTS.map((p) => ({ precinct: p, stats: precinctStats(p) }));
  const coverage = Object.entries(HYDROLOGY.siteCoverage) as [string, number][];

  return (
    <div className="vvu-scroll max-w-[1200px] mx-auto space-y-6 px-4 py-6 pb-28 md:pb-10">
      {/* header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mono text-[18px] font-semibold tracking-[0.2em] text-[var(--ground-lime)]">
            METRO MASSING
          </h1>
          <div className="vvu-label mt-1">
            struandale industrial corridor · rational q50 stormwater · cadastre overlay
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="vvu-chip">{HYDROLOGY.runoffCoefficients.min}-{HYDROLOGY.runoffCoefficients.max} RUNOFF C</span>
          <span className="vvu-chip">SITE COVERAGE 0.42-0.55</span>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* left: struandale twin */}
        <div className="space-y-4">
          <GqeberhaTwin
            precinctId="struandale"
            heightM={520}
            showRunoff
            showCadastre
          />
          <p className="mono text-[10.5px] leading-relaxed text-[var(--ground-dim)]">
            Edge Node Rack Room (TPM 2.0) and the Struandale Stormwater
            Retention Basin are landmarked in the fixture set: they are the two
            structures a sensor binding must anchor to first.
          </p>
        </div>

        {/* right column */}
        <div className="space-y-4">
          {/* per-precinct comparison */}
          <section className="vvu-panel p-4">
            <div className="vvu-label mb-3">PRECINCT MASSING COMPARISON</div>
            <div className="vvu-scroll max-h-96 overflow-y-auto">
              <table className="mono w-full text-[11px]">
                <thead>
                  <tr className="vvu-label border-b border-[var(--ground-line)] text-left">
                    <th className="py-1.5 pr-2">precinct</th>
                    <th className="py-1.5 pr-2 text-right">blds</th>
                    <th className="py-1.5 pr-2 text-right">fp m2</th>
                    <th className="py-1.5 pr-2 text-right">vol m3</th>
                    <th className="py-1.5 pr-2 text-right">lmk</th>
                    <th className="py-1.5 pr-2 text-right">lvls</th>
                    <th className="py-1.5 text-right">h m</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ precinct, stats }) => {
                    const highlight =
                      precinct.id === "struandale" || precinct.id === "gqeberha";
                    return (
                      <tr
                        key={precinct.id}
                        className={`border-b border-[var(--ground-line)]/60 ${
                          highlight
                            ? "bg-[rgba(200,255,0,0.06)] text-[var(--ground-lime)]"
                            : "text-[var(--ground-text2)]"
                        }`}
                      >
                        <td className="py-1.5 pr-2">{precinct.precinct}</td>
                        <td className="py-1.5 pr-2 text-right">{stats.buildings}</td>
                        <td className="py-1.5 pr-2 text-right">{stats.footprintM2.toLocaleString()}</td>
                        <td className="py-1.5 pr-2 text-right">{stats.enclosedVolumeM3.toLocaleString()}</td>
                        <td className="py-1.5 pr-2 text-right">{stats.landmarks}</td>
                        <td className="py-1.5 pr-2 text-right">{stats.maxLevels}</td>
                        <td className="py-1.5 text-right">{stats.maxHeightM}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mono mt-2 text-[9.5px] leading-relaxed text-[var(--ground-dim)]">
              Struandale and Gqeberha rows highlighted: the two precincts wired
              to the estate ingest boundary.
            </p>
          </section>

          {/* runoff coefficients */}
          <section className="vvu-panel p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="vvu-label">RATIONAL Q50 STORMWATER</div>
              <span className="vvu-chip vvu-chip-amber">
                reference civil audit · not live telemetry
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {coverage.map(([key, value]) => (
                <div key={key} className="flex items-center gap-3">
                  <span className="mono w-28 shrink-0 text-[11px] text-[var(--ground-text2)]">
                    {COVERAGE_LABELS[key] ?? key}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded bg-[var(--ground-panel2)]">
                    <div
                      className="h-full bg-[var(--ground-lime)] opacity-80"
                      style={{ width: `${Math.round(value * 100)}%` }}
                    />
                  </div>
                  <span className="mono w-10 shrink-0 text-right text-[11px] text-[var(--ground-text)]">
                    {value.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
            <div className="mono mt-3 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">
              Runoff coefficient C = {HYDROLOGY.runoffCoefficients.min}-{HYDROLOGY.runoffCoefficients.max}{" "}
              · {HYDROLOGY.q50Note}.
            </div>
          </section>

          {/* category legend */}
          <section className="vvu-panel p-4">
            <div className="vvu-label mb-3">CATEGORY LEGEND</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {CATEGORY_LEGEND.map((c) => (
                <div key={c.label} className="flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ background: c.color }}
                    aria-hidden
                  />
                  <span className="mono text-[10.5px] text-[var(--ground-text2)]">{c.label}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
