"use client";

/**
 * #/twin - SOVEREIGN TWIN workspace.
 *
 * Interactive parametric extrusion model over the Gqeberha precinct
 * fixtures, wired to a raycast detail card, ground-truth binding strip
 * and the reference civil audit hydrology facts. All geometry shown is
 * PARAMETRIC_FIXTURE data - binding it to sealed EdgeEvents is the next
 * epistemic step.
 */

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowUpRight, Landmark, MousePointerClick } from "lucide-react";
import {
  HYDROLOGY,
  PRECINCTS,
  type Precinct,
} from "@/lib/estate/gqeberha";
import type { TwinPick, TwinPrecinctId } from "@/components/estate/twin/gqeberha-twin";

const GqeberhaTwin = dynamic(() => import("@/components/estate/twin/gqeberha-twin"), {
  ssr: false,
  loading: () => (
    <div className="vvu-panel flex h-[520px] items-center justify-center">
      <span className="vvu-label">initializing webgl engine…</span>
    </div>
  ),
});

const StruandaleHall = dynamic(() => import("@/components/estate/twin/struandale-hall"), {
  ssr: false,
  loading: () => (
    <div className="vvu-panel flex h-[560px] items-center justify-center">
      <span className="vvu-label">initializing struandale hall engine…</span>
    </div>
  ),
});

const PRECINCT_CHIPS: { id: TwinPrecinctId; label: string }[] = [
  { id: "gqeberha", label: "GQEBERHA" },
  { id: "struandale", label: "STRUANDALE" },
  { id: "capetown", label: "CAPE TOWN" },
  { id: "johannesburg", label: "JOHANNESBURG" },
  { id: "durban", label: "DURBAN" },
];

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[var(--ground-line)]/60 py-1.5 last:border-b-0">
      <span className="vvu-label">{label}</span>
      <span className="mono text-[12px] text-[var(--ground-text)]">{value}</span>
    </div>
  );
}

export default function TwinWorkspace() {
  const [precinctId, setPrecinctId] = useState<TwinPrecinctId>("gqeberha");
  const [pick, setPick] = useState<TwinPick | null>(null);
  const precinct: Precinct = PRECINCTS.find((p) => p.id === precinctId) ?? PRECINCTS[0];

  const onSelect = useCallback((p: TwinPick | null) => setPick(p), []);

  const openEvidence = () => {
    window.location.hash = "#/evidence";
  };

  return (
    <div className="vvu-scroll max-w-[1200px] mx-auto space-y-6 px-4 py-6 pb-28 md:pb-10">
      {/* header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mono text-[18px] font-semibold tracking-[0.2em] text-[var(--ground-lime)]">
            SOVEREIGN TWIN
          </h1>
          <div className="vvu-label mt-1">
            gqeberha · pe central · epsg:4326 → local meters
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="vvu-chip">{precinct.terrainLabel}</span>
          <span className="vvu-chip">{precinct.terrainSubtitle}</span>
        </div>
      </header>

      {/* precinct selector */}
      <nav aria-label="Precinct selector" className="flex flex-wrap gap-1.5">
        {PRECINCT_CHIPS.map((chip) => {
          const active = chip.id === precinctId;
          return (
            <button
              key={chip.id}
              onClick={() => {
                setPrecinctId(chip.id);
                setPick(null);
              }}
              aria-pressed={active}
              className={`vvu-chip ${active ? "vvu-chip-lime" : "hover:text-[var(--ground-text)]"}`}
            >
              {chip.label}
            </button>
          );
        })}
      </nav>

      {/* canvas + detail card (Struandale renders its own full panel) OR (Struandale hall) */}
      {precinctId === "struandale" ? (
        <StruandaleHall />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <GqeberhaTwin precinctId={precinctId} heightM={560} onSelect={onSelect} />

          <aside className="vvu-panel p-4" aria-live="polite">
          <div className="vvu-label mb-3">RAYCAST DETAIL</div>
          {pick ? (
            <div className="space-y-3">
              <div>
                <div className="mono text-[13px] font-semibold leading-snug text-[var(--ground-text)]">
                  {pick.properties.name}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="vvu-chip vvu-chip-cyan">{pick.properties.category}</span>
                  {pick.properties.landmark && (
                    <span className="vvu-chip vvu-chip-lime">
                      <Landmark className="h-3 w-3" />
                      LANDMARK
                    </span>
                  )}
                  <span className="vvu-chip vvu-chip-amber">{pick.properties.source_type}</span>
                </div>
              </div>
              <div>
                <StatRow label="HEIGHT" value={`${pick.properties.height} m`} />
                <StatRow label="LEVELS" value={`${pick.properties["building:levels"]}`} />
                <StatRow label="HEIGHT MEAN" value={`${pick.properties.height_mean} m`} />
                <StatRow label="HEIGHT MAX" value={`${pick.properties.height_max} m`} />
                <StatRow label="MIN HEIGHT" value={`${pick.properties.min_height} m`} />
                <StatRow label="FOOTPRINT" value={`${pick.footprintM2.toLocaleString()} m2`} />
                <StatRow label="ENCLOSED VOLUME" value={`${pick.volumeM3.toLocaleString()} m3`} />
                <StatRow label="OSM ID" value={`${pick.properties.osm_id}`} />
              </div>
              <p className="mono text-[10px] leading-relaxed text-[var(--ground-dim)]">
                Dimensions derive from the parametric fixture polygon. No sealed
                EdgeEvent currently binds this footprint.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[var(--ground-text2)]">
                <MousePointerClick className="h-4 w-4 text-[var(--ground-lime)]" />
                <span className="mono text-[12px]">SELECT A BUILDING</span>
              </div>
              <p className="mono text-[11px] leading-relaxed text-[var(--ground-text2)]">
                Hover highlights a footprint in amber; pointerdown seals the
                selection in green and binds its fixture metrics to this card.
              </p>
              <div>
                <StatRow label="PRECINCT" value={precinct.precinct} />
                <StatRow label="CITY" value={precinct.city} />
                <StatRow label="CENTER" value={`${precinct.center[0]}, ${precinct.center[1]}`} />
                <StatRow label="FEATURES" value={`${precinct.features.length}`} />
              </div>
              <p className="mono text-[10px] leading-relaxed text-[var(--ground-dim)]">
                Drag orbits · wheel dollies · right-drag or shift-drag pans ·
                RESET restores the framed vantage.
              </p>
            </div>
          )}
        </aside>
      </div>
      )}

      {/* ground truth binding strip — hidden for Struandale (its hall renders its own disclaimer) */}
      {precinctId !== "struandale" && (
      <section className="vvu-panel flex flex-col gap-4 p-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-[720px]">
          <div className="vvu-label mb-2">GROUND TRUTH BINDING</div>
          <p className="mono text-[11.5px] leading-relaxed text-[var(--ground-text2)]">
            This twin is a reference model: every polygon carries
            source_type <span className="text-[var(--ground-amber)]">PARAMETRIC_FIXTURE</span> and
            stands outside the WORM ledger. The next epistemic step is to seal
            EdgeEvents whose payloads reference these fixture ids, binding live
            hardware-attested telemetry to parametric geometry so massing claims
            graduate from COMPUTED to VERIFIED. Until that binding is sealed,
            nothing rendered here may be cited as sensor evidence.
          </p>
        </div>
        <button className="vvu-btn vvu-btn-primary shrink-0" onClick={openEvidence}>
          OPEN EVIDENCE LEDGER
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </section>
      )}

      {/* hydrology facts — Struandale references the hall as PARAMETRIC_FIXTURE */}
      {precinctId === "struandale" ? (
      <section className="vvu-panel p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="vvu-label">STRUANDALE HALL · PARAMETRIC FIXTURE</span>
          <span className="vvu-chip vvu-chip-amber">PARAMETRIC_FIXTURE</span>
        </div>
        <p className="mono mt-3 text-[11px] leading-relaxed text-[var(--ground-text2)]">
          The Struandale Industrial Hall is a parametric warehouse model:
          24 m × 16 m × 8 m envelope, four racking rows, four dock bays, six
          PTZ cameras and a perimeter fence. All geometry, breach rings and
          coverage cones are PARAMETRIC_FIXTURE — outside the WORM ledger.
          Sealing EdgeEvents whose payloads reference these fixture ids is the
          next epistemic step.
        </p>
      </section>
      ) : (
      <section className="vvu-panel p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="vvu-label">HYDROLOGY FACTS</span>
          <span className="vvu-chip vvu-chip-amber">REFERENCE CIVIL AUDIT</span>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="vvu-panel bg-[var(--ground-panel2)] p-4">
            <div className="vvu-label">ENCLOSED VOLUME</div>
            <div className="mono mt-1 text-[18px] text-[var(--ground-lime)]">
              {HYDROLOGY.enclosedVolumeM3.toLocaleString()} m3
            </div>
          </div>
          <div className="vvu-panel bg-[var(--ground-panel2)] p-4">
            <div className="vvu-label">ACTIVE FOOTPRINT</div>
            <div className="mono mt-1 text-[18px] text-[var(--ground-lime)]">
              {HYDROLOGY.activeFootprintM2.toLocaleString()} m2
            </div>
          </div>
          <div className="vvu-panel bg-[var(--ground-panel2)] p-4">
            <div className="vvu-label">RUNOFF COEFFICIENT C</div>
            <div className="mono mt-1 text-[18px] text-[var(--ground-lime)]">
              {HYDROLOGY.runoffCoefficients.min}-{HYDROLOGY.runoffCoefficients.max}
            </div>
          </div>
        </div>
        <p className="mono mt-4 text-[10.5px] leading-relaxed text-[var(--ground-dim)]">
          {HYDROLOGY.q50Note} · Q50 rational method against industrial site
          coverages · figures are desk-audit references, not live telemetry.
        </p>
      </section>
      )}
    </div>
  );
}
