"use client";

import { useMemo } from "react";
import { ArrowRight, Fingerprint } from "lucide-react";

import { useChainData } from "@/components/estate/command/use-chain-data";
import {
  EmptyState,
  MonoStat,
  OfflineState,
  PulseDot,
  SectionHead,
  StatTile,
} from "@/components/estate/command/bits";
import {
  MODALITY_KEYS,
  confidencePct,
  fmtTime,
  formatKindValue,
  integrityChipClass,
  shortHash,
  verdictChipClass,
  type ChainIntegrity,
} from "@/components/estate/command/types";

const MODALITY_LABELS: Record<string, string> = {
  acoustic_db: "ACOUSTIC.DB",
  flow_lpm: "FLOW.LPM",
  vibration_hz: "VIBRATION.HZ",
  device_gps: "DEVICE.GPS",
  operator_notes: "OPERATOR.NOTES",
};

const BRIEFING: { head: string; body: string }[] = [
  {
    head: "FAIL-CLOSED CAPTURE",
    body: "Missing sensors are sealed as SENSOR_ABSENT states — never synthesized, interpolated or backfilled.",
  },
  {
    head: "DETERMINISTIC EIS VERDICTS",
    body: "Gap-review verdicts derive from sealed readings only. Same inputs, same verdict — no stochastic re-runs.",
  },
  {
    head: "WORM EXPORT",
    body: "Write-once audit receipts and certificates bind to the terminal chain hash; tampering is detectable.",
  },
  {
    head: "GQEBERHA PRECINCTS",
    body: "Struandale Industrial Corridor & Bird Street Campus — press telemetry, flow skids, perimeter fences.",
  },
  {
    head: "JURISDICTION",
    body: "ZA-EC-NMB — Nelson Mandela Bay, Eastern Cape, South Africa. POPIA + ISO/IEC 27037 aligned.",
  },
];

function integrityChip(integrity: ChainIntegrity | null, offline: boolean) {
  if (offline) {
    return <span className="vvu-chip vvu-chip-amber">OFFLINE</span>;
  }
  const label =
    integrity === "EMPTY"
      ? "AWAITING GENESIS"
      : integrity === "VERIFIED_UNBROKEN"
        ? "VERIFIED_UNBROKEN"
        : integrity === "TAMPER_DETECTED"
          ? "TAMPER_DETECTED"
          : "UNKNOWN";
  return <span className={integrityChipClass(integrity)}>{label}</span>;
}

function verdictAccent(verdict: string): string {
  if (verdict === "SUPPORTED") return "var(--ground-lime)";
  if (verdict === "UNSUPPORTED") return "var(--ground-red)";
  if (verdict === "PARTIAL") return "var(--ground-amber)";
  return "var(--ground-dim)";
}

export default function MissionWorkspace() {
  const { stats, events, reviews, workflow, loading } = useChainData();

  const offlineAll = stats === null && events === null;

  const sortedEvents = useMemo(() => {
    if (!events) return [];
    return [...events].sort((a, b) => b.seq - a.seq);
  }, [events]);

  const latestReviews = useMemo(() => {
    if (!reviews) return [];
    return [...reviews]
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .slice(0, 5);
  }, [reviews]);

  const openWorkflow = useMemo(() => {
    if (!workflow) return null;
    return workflow.filter((i) => i.stage !== "SEALED").length;
  }, [workflow]);

  const ledgerEmpty = events !== null && events.length === 0;
  const integrity = stats?.integrity ?? null;

  const maxModality = useMemo(() => {
    if (!stats) return 0;
    return Math.max(...MODALITY_KEYS.map((k) => stats.modalities?.[k] ?? 0), 0);
  }, [stats]);

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-6 pb-28 md:pb-10 space-y-6">
      {/* HEADER */}
      <SectionHead
        label="MISSION CONTROL"
        title="ESTATE EXECUTIVE BRIEFING"
        chips={
          <>
            <span className="vvu-chip">GQ · ZA-EC-NMB</span>
            <span className="vvu-chip vvu-chip-lime">
              <PulseDot />
              LIVE LEDGER
            </span>
          </>
        }
      />

      {loading && offlineAll ? (
        <EmptyState title="SYNCING ESTATE — polling sealed ledger, reviews and workflow" />
      ) : (
        <>
          {/* ROW 1 — KPI STRIP */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <StatTile
              label="LEDGER EVENTS"
              value={stats ? stats.total.toLocaleString("en-ZA") : "—"}
              pulse={!offlineAll}
            />
            <StatTile
              label="CHAIN SEQ"
              value={stats?.seqEnd ?? "—"}
              pulse={!offlineAll}
              sub={`terminal ${shortHash(stats?.terminalHash)}`}
            />
            <StatTile label="INTEGRITY" value={integrityChip(integrity, offlineAll)}>
              <span className="sr-only">Chain integrity verdict</span>
            </StatTile>
            <StatTile
              label="HW-ATTESTED RATIO"
              value={stats?.hardwareRatio != null ? `${Math.round(stats.hardwareRatio * 100)}%` : "—"}
              sub="TPM 2.0 signed source class"
            />
            <StatTile
              label="EPISTEMIC REVIEWS"
              value={reviews ? reviews.length.toLocaleString("en-ZA") : "—"}
              sub="EIS gap-review engine"
            />
            <StatTile
              label="OPEN WORKFLOW"
              value={openWorkflow !== null ? openWorkflow.toLocaleString("en-ZA") : "—"}
              sub="items not SEALED"
            />
          </div>

          {/* ROW 2 — BRIEFING + CHAIN PULSE */}
          <div className="grid gap-4 md:grid-cols-2">
            {/* LEFT — ESTATE BRIEFING */}
            <section className="vvu-panel p-4" aria-label="Estate briefing">
              <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
                ESTATE BRIEFING
              </div>
              <ul className="space-y-2.5">
                {BRIEFING.map((b) => (
                  <li key={b.head} className="flex gap-2.5">
                    <span
                      aria-hidden
                      className="mt-[6px] inline-block h-1.5 w-1.5 shrink-0 rounded-[1px]"
                      style={{ background: "var(--ground-lime)" }}
                    />
                    <div>
                      <span className="mono text-[11px] font-semibold tracking-[0.1em] text-[var(--ground-text)]">
                        {b.head}
                      </span>
                      <span className="mono ml-2 text-[11px] leading-relaxed text-[var(--ground-text2)]">
                        {b.body}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-1.5">
                <span className="vvu-chip vvu-chip-amber">PARAMETRIC TWIN = REFERENCE ONLY</span>
                <span className="vvu-chip">NO SYNTHETIC DATA</span>
              </div>
            </section>

            {/* RIGHT — CHAIN PULSE */}
            <section className="vvu-panel p-4" aria-label="Chain pulse">
              <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
                CHAIN PULSE
              </div>
              {ledgerEmpty ? (
                <EmptyState
                  title="LEDGER AWAITING GENESIS"
                  hint="seal the first reading in EVIDENCE to open the hash chain"
                  action={
                    <button
                      className="vvu-btn vvu-btn-primary"
                      onClick={() => {
                        window.location.hash = "#/evidence";
                      }}
                    >
                      GO TO EVIDENCE
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  }
                />
              ) : offlineAll ? (
                <OfflineState what="chain stats" />
              ) : (
                <div className="space-y-3">
                  <MonoStat label="GENESIS" value={<span className="vvu-hash">{shortHash(stats?.genesisHash)}</span>} />
                  <MonoStat label="TERMINAL" value={<span className="vvu-hash">{shortHash(stats?.terminalHash)}</span>} />
                  <MonoStat label="LAST EVENT" value={fmtTime(stats?.lastReceivedAt)} />
                  {events === null ? (
                    <div className="vvu-chip vvu-chip-amber">EVENT FEED OFFLINE</div>
                  ) : null}
                  <div>
                    <div className="vvu-label mb-2">NODE REPORTING</div>
                    {stats && stats.nodes.length > 0 ? (
                      <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1 vvu-scroll">
                        {stats.nodes.map((n) => (
                          <div
                            key={n.nodeId}
                            className="flex items-center gap-2 rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] px-2.5 py-1.5"
                          >
                            <PulseDot color="var(--ground-cyan)" />
                            <span className="mono truncate text-[11px] text-[var(--ground-text)]">{n.nodeId}</span>
                            <span className="mono ml-auto shrink-0 text-[11px] text-[var(--ground-lime)]">
                              {n.count}
                            </span>
                            <span className="mono shrink-0 text-[10px] text-[var(--ground-dim)]">
                              {fmtTime(n.lastSeen)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="mono text-[11px] text-[var(--ground-dim)]">NO NODES REPORTING</div>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* ROW 3 — MODALITY SPLIT */}
          <section className="vvu-panel p-4" aria-label="Modality split">
            <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
              MODALITY SPLIT — SEALED EVENT CLASSES
            </div>
            {offlineAll ? (
              <OfflineState what="modality histogram" />
            ) : (
              <div className="grid gap-x-6 gap-y-3 md:grid-cols-2 xl:grid-cols-5">
                {MODALITY_KEYS.map((k) => {
                  const v = stats?.modalities?.[k] ?? 0;
                  const pct = maxModality > 0 ? (v / maxModality) * 100 : 0;
                  return (
                    <div key={k}>
                      <div className="mono mb-1 flex items-baseline justify-between gap-2 text-[10px] tracking-[0.1em]">
                        <span className="text-[var(--ground-text2)]">{MODALITY_LABELS[k]}</span>
                        <span className="text-[var(--ground-lime)]">{v}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-sm bg-[var(--ground-panel2)]">
                        <div
                          className="h-full rounded-sm"
                          style={{
                            width: `${Math.max(pct, v > 0 ? 4 : 0)}%`,
                            background: "var(--ground-lime)",
                            opacity: v > 0 ? 0.85 : 0,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {stats && stats.total === 0 ? (
              <div className="mono mt-3 text-[10px] text-[var(--ground-dim)]">
                NO SEALED EVENTS YET — histogram fills as edge ingest lands
              </div>
            ) : null}
          </section>

          {/* ROW 4 — LATEST EVENTS + LATEST VERDICTS */}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            {/* LATEST EVENTS */}
            <section className="vvu-panel min-w-0 p-4" aria-label="Latest sealed events">
              <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
                LATEST EVENTS — LAST 12 SEALED
              </div>
              {events === null ? (
                <OfflineState what="event feed" />
              ) : sortedEvents.length === 0 ? (
                <EmptyState title="LEDGER AWAITING GENESIS — no sealed events yet" />
              ) : (
                <div className="max-h-[300px] overflow-auto vvu-scroll">
                  <table className="w-full border-collapse">
                    <thead className="sticky top-0 bg-[var(--ground-panel)]">
                      <tr>
                        {["SEQ", "NODE", "KIND", "VALUE", "RECEIVED"].map((h) => (
                          <th key={h} className="vvu-label pb-1.5 pr-3 text-left">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedEvents.slice(0, 12).map((e) => (
                        <tr key={e.seq} className="border-t border-[var(--ground-line)]">
                          <td className="mono py-1.5 pr-3 text-[11px] text-[var(--ground-lime)]">{e.seq}</td>
                          <td className="mono max-w-[150px] truncate py-1.5 pr-3 text-[11px] text-[var(--ground-text)]">
                            {e.nodeId}
                          </td>
                          <td className="mono py-1.5 pr-3 text-[10.5px] text-[var(--ground-cyan)]">{e.kind}</td>
                          <td className="mono max-w-[170px] truncate py-1.5 pr-3 text-[11px] text-[var(--ground-text2)]">
                            {formatKindValue(e.kind, e.payload)}
                          </td>
                          <td className="mono whitespace-nowrap py-1.5 text-[10px] text-[var(--ground-dim)]">
                            {fmtTime(e.receivedAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* LATEST VERDICTS */}
            <section className="vvu-panel min-w-0 p-4" aria-label="Latest epistemic verdicts">
              <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
                LATEST VERDICTS — EIS ENGINE
              </div>
              {reviews === null ? (
                <OfflineState what="review engine" />
              ) : latestReviews.length === 0 ? (
                <EmptyState
                  title="NO EPISTEMIC REVIEWS YET"
                  hint="run a gap review from the EVIDENCE workspace to generate verdicts"
                />
              ) : (
                <div className="space-y-2.5">
                  {latestReviews.map((r) => {
                    const pct = confidencePct(r.confidence);
                    const accent = verdictAccent(r.verdict);
                    return (
                      <div
                        key={r.id}
                        className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2.5"
                      >
                        <div className="flex items-center gap-2">
                          <span className={verdictChipClass(r.verdict)}>{r.verdict || "PENDING"}</span>
                          <span className="mono ml-auto text-[10px] text-[var(--ground-dim)]">
                            {r.engine || "EIS"} · {fmtTime(r.created_at)}
                          </span>
                        </div>
                        <div className="mono mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--ground-text)]">
                          {r.claim || "(untitled claim)"}
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-sm bg-[var(--ground-panel)]">
                            <div
                              className="h-full rounded-sm"
                              style={{ width: `${pct}%`, background: accent }}
                            />
                          </div>
                          <span className="mono w-9 text-right text-[10px]" style={{ color: accent }}>
                            {pct}%
                          </span>
                        </div>
                        <div className="mono mt-1 flex items-center gap-1 text-[9.5px] text-[var(--ground-dim)]">
                          <Fingerprint className="h-3 w-3" />
                          review {shortHash(r.id, 10)} · {r.gaps?.length ?? 0} gap(s)
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
