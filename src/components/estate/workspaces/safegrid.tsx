"use client";

import { useMemo } from "react";
import {
  Activity,
  AudioLines,
  Eye,
  Fence,
  ShieldAlert,
  ShieldCheck,
  Vibrate,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { useChainData } from "@/components/estate/command/use-chain-data";
import {
  EmptyState,
  OfflineState,
  PulseDot,
  SectionHead,
  Sparkline,
  ZoneBar,
} from "@/components/estate/command/bits";
import {
  fmtNum,
  fmtTime,
  payloadAccuracy,
  payloadChannel,
  payloadValue,
  type LedgerEvent,
} from "@/components/estate/command/types";

// ── Threshold constants (sealed-ledger derived monitors) ─────────────────────

const CYAN = "var(--ground-cyan)";
const AMBER = "var(--ground-amber)";
const RED = "var(--ground-red)";

const ACOUSTIC = { baseline: 64, alert: 88, critical: 91.8, barMin: 55, barMax: 100 };
const FLOW = { floor: 98.4, nominalMin: 100, nominalMax: 130, barMin: 80, barMax: 140 };
const PUMP = { resonance: 300, barMin: 0, barMax: 500 };
const FENCE = { cut: 400, breach: 430, barMin: 300, barMax: 470 };

interface GaugeState {
  label: string;
  chip: string;
  color: string;
}

function acousticState(v: number): GaugeState {
  if (v >= ACOUSTIC.critical) return { label: "GPIO TRIP ZONE", chip: "vvu-chip vvu-chip-red", color: RED };
  if (v >= ACOUSTIC.alert) return { label: "CAVITATION SPIKE", chip: "vvu-chip vvu-chip-amber", color: AMBER };
  return { label: "NOMINAL", chip: "vvu-chip vvu-chip-cyan", color: CYAN };
}

function flowState(v: number): GaugeState {
  if (v < FLOW.floor) return { label: "BELOW CONTRACT FLOOR 98.4 LPM", chip: "vvu-chip vvu-chip-red", color: RED };
  if (v < FLOW.nominalMin) return { label: "PRESSURE DROP", chip: "vvu-chip vvu-chip-amber", color: AMBER };
  if (v > FLOW.nominalMax) return { label: "ABOVE NOMINAL BAND", chip: "vvu-chip vvu-chip-amber", color: AMBER };
  return { label: "NOMINAL", chip: "vvu-chip vvu-chip-cyan", color: CYAN };
}

function pumpState(v: number): GaugeState {
  if (v > PUMP.resonance) return { label: "PUMP RESONANCE", chip: "vvu-chip vvu-chip-amber", color: AMBER };
  return { label: "NOMINAL", chip: "vvu-chip vvu-chip-cyan", color: CYAN };
}

function fenceState(v: number): GaugeState {
  if (v >= FENCE.breach) return { label: "BREACH CONFIDENCE ≥96%", chip: "vvu-chip vvu-chip-red", color: RED };
  if (v >= FENCE.cut) return { label: "CUT SIGNATURE", chip: "vvu-chip vvu-chip-amber", color: AMBER };
  return { label: "NOMINAL", chip: "vvu-chip vvu-chip-cyan", color: CYAN };
}

const acousticColor = (v: number) => (v >= ACOUSTIC.critical ? RED : v >= ACOUSTIC.alert ? AMBER : CYAN);
const flowColor = (v: number) => (v < FLOW.floor ? RED : v < FLOW.nominalMin ? AMBER : v > FLOW.nominalMax ? AMBER : CYAN);
const fenceColor = (v: number) => (v >= FENCE.breach ? RED : v >= FENCE.cut ? AMBER : CYAN);

// ── Event selection helpers ──────────────────────────────────────────────────

function bySeqDesc(a: LedgerEvent, b: LedgerEvent): number {
  return b.seq - a.seq;
}

function latestOf(list: LedgerEvent[], kind: string): LedgerEvent | null {
  const hits = list.filter((e) => e.kind === kind).sort(bySeqDesc);
  return hits[0] ?? null;
}

/** Last `limit` numeric readings of `kind`, oldest -> newest (reversed feed). */
function numericSeries(list: LedgerEvent[], kind: string, limit = 30): number[] {
  return list
    .filter((e) => e.kind === kind)
    .sort(bySeqDesc)
    .slice(0, limit)
    .map((e) => payloadValue(e.payload))
    .filter((v): v is number => v !== null)
    .reverse();
}

// ── UI primitives ────────────────────────────────────────────────────────────

function GaugeCard({
  label,
  icon: Icon,
  value,
  unit,
  state,
  zones,
  barMin,
  barMax,
  meta,
  lastTime,
  lastSeq,
}: {
  label: string;
  icon: LucideIcon;
  value: number | null;
  unit: string;
  state: GaugeState | null;
  zones: { from: number; to: number; color: string }[];
  barMin: number;
  barMax: number;
  meta: string;
  lastTime: string | null;
  lastSeq: number | null;
}) {
  return (
    <div className="vvu-panel p-4">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4" style={{ color: state?.color ?? "var(--ground-dim)" }} />
        <span className="vvu-label">{label}</span>
        {value !== null && state ? (
          <span className={`${state.chip} ml-auto`}>{state.label}</span>
        ) : (
          <span className="vvu-chip ml-auto">SENSOR_ABSENT</span>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span
          className="mono text-[30px] font-semibold leading-none"
          style={{ color: value !== null && state ? state.color : "var(--ground-dim)" }}
        >
          {value !== null ? fmtNum(value) : "—"}
        </span>
        <span className="mono text-[11px] text-[var(--ground-dim)]">{unit}</span>
      </div>
      <div className="mt-3">
        <ZoneBar
          value={value ?? barMin}
          min={barMin}
          max={barMax}
          zones={zones}
          markerColor={value !== null && state ? state.color : "var(--ground-dim)"}
        />
      </div>
      <div className="mono mt-2 text-[9.5px] leading-relaxed text-[var(--ground-dim)]">{meta}</div>
      <div className="mono mt-1.5 text-[10px] text-[var(--ground-dim)]">
        {value !== null ? `SEQ ${lastSeq ?? "—"} · ${fmtTime(lastTime)}` : "no sealed reading on ledger"}
      </div>
    </div>
  );
}

function SparklinePanel({
  title,
  values,
  colorFor,
  legend,
}: {
  title: string;
  values: number[];
  colorFor: (v: number) => string;
  legend: { label: string; color: string }[];
}) {
  const min = values.length > 0 ? Math.min(...values) : null;
  const max = values.length > 0 ? Math.max(...values) : null;
  return (
    <div className="vvu-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="vvu-label">{title}</span>
        <span className="mono ml-auto text-[9.5px] text-[var(--ground-dim)]">
          {min !== null && max !== null ? `RANGE ${fmtNum(min)}–${fmtNum(max)}` : "NO SAMPLES"}
        </span>
      </div>
      <div className="mt-3">
        <Sparkline values={values} colorFor={colorFor} height={64} ariaLabel={title} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {legend.map((l) => (
          <span key={l.label} className="vvu-chip" style={{ borderColor: `${l.color}55`, color: l.color }}>
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function TabEmpty({ offline, empty }: { offline: boolean; empty: boolean }) {
  if (offline) return <OfflineState what="sealed telemetry feed" />;
  if (empty) {
    return (
      <EmptyState
        title="NO SEALED TELEMETRY YET — awaiting edge ingest"
        hint="monitors derive exclusively from sealed ledger events; nothing synthetic is rendered here"
      />
    );
  }
  return null;
}

// ── Workspace ────────────────────────────────────────────────────────────────

export default function SafegridWorkspace() {
  const { events } = useChainData();

  const struandaleEvents = useMemo(() => {
    if (!events) return [];
    return events.filter(
      (e) => e.nodeId.startsWith("GQ-STRUANDALE") || e.kind === "acoustic.db" || e.kind === "flow.lpm"
    );
  }, [events]);

  const perimeterEvents = useMemo(() => {
    if (!events) return [];
    const vib = events.filter((e) => e.kind === "vibration.hz");
    const hinted = vib.filter((e) => {
      const ch = payloadChannel(e.payload).toLowerCase();
      const blob = JSON.stringify(e.payload ?? {}).toLowerCase();
      const node = e.nodeId.toUpperCase();
      return (
        ch.includes("perimeter") ||
        ch.includes("fence") ||
        blob.includes("perimeter") ||
        node.includes("WALMER") ||
        node.includes("PERIM")
      );
    });
    return hinted.length > 0 ? hinted : vib;
  }, [events]);

  const gpsEvents = useMemo(() => {
    if (!events) return [];
    return events.filter((e) => e.kind === "device.gps").sort(bySeqDesc).slice(0, 6);
  }, [events]);

  // Struandale latest values
  const latestAcoustic = useMemo(() => latestOf(struandaleEvents, "acoustic.db"), [struandaleEvents]);
  const latestFlow = useMemo(() => latestOf(struandaleEvents, "flow.lpm"), [struandaleEvents]);
  const latestPump = useMemo(() => latestOf(struandaleEvents, "vibration.hz"), [struandaleEvents]);
  const acousticVal = latestAcoustic ? payloadValue(latestAcoustic.payload) : null;
  const flowVal = latestFlow ? payloadValue(latestFlow.payload) : null;
  const pumpVal = latestPump ? payloadValue(latestPump.payload) : null;

  const acousticSeries = useMemo(() => numericSeries(struandaleEvents, "acoustic.db"), [struandaleEvents]);
  const flowSeries = useMemo(() => numericSeries(struandaleEvents, "flow.lpm"), [struandaleEvents]);

  // Walmer fence
  const latestFence = useMemo(() => latestOf(perimeterEvents, "vibration.hz"), [perimeterEvents]);
  const fenceVal = latestFence ? payloadValue(latestFence.payload) : null;
  const fenceSeries = useMemo(() => numericSeries(perimeterEvents, "vibration.hz"), [perimeterEvents]);

  // GPIO interlock: tripped if latest acoustic ≥ 91.8 or latest flow < 98.4
  const hasInterlockInput = acousticVal !== null || flowVal !== null;
  const tripped =
    (acousticVal !== null && acousticVal >= ACOUSTIC.critical) ||
    (flowVal !== null && flowVal < FLOW.floor);

  const struandaleEmpty = events !== null && struandaleEvents.length === 0;
  const perimeterEmpty = events !== null && perimeterEvents.length === 0;
  const feedOffline = events === null;

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-6 pb-28 md:pb-10 space-y-6">
      <SectionHead
        label="SAFEGRID DEFENSE"
        title="INDUSTRIAL MONITORING — SEALED TELEMETRY"
        chips={
          <>
            <span className="vvu-chip">FAIL-CLOSED</span>
            <span className="vvu-chip vvu-chip-lime">
              <PulseDot />
              DERIVED MONITORS
            </span>
          </>
        }
      />

      <Tabs defaultValue="struandale">
        <TabsList className="flex h-auto w-full flex-wrap justify-start rounded-md border border-[var(--ground-line)] bg-[var(--ground-panel)] p-1 sm:w-auto">
          <TabsTrigger
            value="struandale"
            className="mono min-h-[36px] gap-2 rounded border border-transparent px-3 py-2 text-[10.5px] uppercase tracking-[0.12em] text-[var(--ground-text2)] data-[state=active]:border-[rgba(200,255,0,0.4)] data-[state=active]:bg-[rgba(200,255,0,0.12)] data-[state=active]:text-[var(--ground-lime)]"
          >
            <Activity className="h-3.5 w-3.5" />
            STRUANDALE PRESS LINE
          </TabsTrigger>
          <TabsTrigger
            value="walmer"
            className="mono min-h-[36px] gap-2 rounded border border-transparent px-3 py-2 text-[10.5px] uppercase tracking-[0.12em] text-[var(--ground-text2)] data-[state=active]:border-[rgba(200,255,0,0.4)] data-[state=active]:bg-[rgba(200,255,0,0.12)] data-[state=active]:text-[var(--ground-lime)]"
          >
            <Fence className="h-3.5 w-3.5" />
            WALMER PERIMETER
          </TabsTrigger>
        </TabsList>

        {/* ── STRUANDALE PRESS LINE ─────────────────────────────────────── */}
        <TabsContent value="struandale" className="space-y-4 pt-3">
          {feedOffline || struandaleEmpty ? (
            <TabEmpty offline={feedOffline} empty={struandaleEmpty} />
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                <GaugeCard
                  label="ACOUSTIC — PRESS LINE"
                  icon={AudioLines}
                  value={acousticVal}
                  unit="dB"
                  state={acousticVal !== null ? acousticState(acousticVal) : null}
                  zones={[
                    { from: ACOUSTIC.barMin, to: ACOUSTIC.alert, color: CYAN },
                    { from: ACOUSTIC.alert, to: ACOUSTIC.critical, color: AMBER },
                    { from: ACOUSTIC.critical, to: ACOUSTIC.barMax, color: RED },
                  ]}
                  barMin={ACOUSTIC.barMin}
                  barMax={ACOUSTIC.barMax}
                  meta={`baseline ${ACOUSTIC.baseline} dB · cavitation alert ≥ ${ACOUSTIC.alert} dB · critical ≥ ${ACOUSTIC.critical} dB`}
                  lastTime={latestAcoustic?.receivedAt ?? null}
                  lastSeq={latestAcoustic?.seq ?? null}
                />
                <GaugeCard
                  label="FLOW — HYDRAULIC SKID"
                  icon={Waves}
                  value={flowVal}
                  unit="lpm"
                  state={flowVal !== null ? flowState(flowVal) : null}
                  zones={[
                    { from: FLOW.barMin, to: FLOW.floor, color: RED },
                    { from: FLOW.floor, to: FLOW.nominalMin, color: AMBER },
                    { from: FLOW.nominalMin, to: FLOW.nominalMax, color: CYAN },
                    { from: FLOW.nominalMax, to: FLOW.barMax, color: AMBER },
                  ]}
                  barMin={FLOW.barMin}
                  barMax={FLOW.barMax}
                  meta={`nominal ${FLOW.nominalMin}–${FLOW.nominalMax} lpm · contract floor ${FLOW.floor} lpm`}
                  lastTime={latestFlow?.receivedAt ?? null}
                  lastSeq={latestFlow?.seq ?? null}
                />
                <GaugeCard
                  label="VIBRATION — PUMP HOUSE"
                  icon={Vibrate}
                  value={pumpVal}
                  unit="hz"
                  state={pumpVal !== null ? pumpState(pumpVal) : null}
                  zones={[
                    { from: PUMP.barMin, to: PUMP.resonance, color: CYAN },
                    { from: PUMP.resonance, to: PUMP.barMax, color: AMBER },
                  ]}
                  barMin={PUMP.barMin}
                  barMax={PUMP.barMax}
                  meta={`resonance alert > ${PUMP.resonance} hz on pump-rail accelerometers`}
                  lastTime={latestPump?.receivedAt ?? null}
                  lastSeq={latestPump?.seq ?? null}
                />
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <SparklinePanel
                  title="ACOUSTIC — LAST 30 SEALED READINGS"
                  values={acousticSeries}
                  colorFor={acousticColor}
                  legend={[
                    { label: "NOMINAL", color: CYAN },
                    { label: "CAVITATION SPIKE ≥88", color: AMBER },
                    { label: "TRIP ≥91.8", color: RED },
                  ]}
                />
                <SparklinePanel
                  title="FLOW — LAST 30 SEALED READINGS"
                  values={flowSeries}
                  colorFor={flowColor}
                  legend={[
                    { label: "NOMINAL", color: CYAN },
                    { label: "PRESSURE DROP", color: AMBER },
                    { label: "CONTRACT FLOOR 98.4", color: RED },
                  ]}
                />
              </div>

              {/* GPIO INTERLOCK */}
              <div className="vvu-panel p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                    GPIO INTERLOCK
                  </span>
                  {!hasInterlockInput ? (
                    <span className="vvu-chip ml-auto">STANDBY — NO SEALED INPUT</span>
                  ) : tripped ? (
                    <span className="vvu-chip vvu-chip-red ml-auto">
                      <ShieldAlert className="h-3 w-3" />
                      TRIPPED
                    </span>
                  ) : (
                    <span className="vvu-chip vvu-chip-lime ml-auto">
                      <ShieldCheck className="h-3 w-3" />
                      ARMED
                    </span>
                  )}
                </div>
                <div className="mono mt-3 grid gap-2 text-[11px] leading-relaxed sm:grid-cols-2">
                  <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2.5">
                    <span className="text-[var(--ground-dim)]">TRIP CONDITIONS</span>
                    <div className="mt-1 text-[var(--ground-text2)]">
                      acoustic ≥ {ACOUSTIC.critical} dB OR flow &lt; {FLOW.floor} lpm — latest sealed values evaluated
                      on every poll
                    </div>
                  </div>
                  <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2.5">
                    <span className="text-[var(--ground-dim)]">HARDWARE PATH</span>
                    <div className="mt-1 text-[var(--ground-text2)]">
                      sub-40ms hardware trip path — breaker interlock signal simulated at console level (no physical
                      relay bound)
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </TabsContent>

        {/* ── WALMER PERIMETER ──────────────────────────────────────────── */}
        <TabsContent value="walmer" className="space-y-4 pt-3">
          {feedOffline || perimeterEmpty ? (
            <TabEmpty offline={feedOffline} empty={perimeterEmpty} />
          ) : (
            <>
              <div className="grid gap-3 lg:grid-cols-2">
                <GaugeCard
                  label="FENCE VIBRATION — WALMER PERIMETER"
                  icon={Fence}
                  value={fenceVal}
                  unit="hz"
                  state={fenceVal !== null ? fenceState(fenceVal) : null}
                  zones={[
                    { from: FENCE.barMin, to: FENCE.cut, color: CYAN },
                    { from: FENCE.cut, to: FENCE.breach, color: AMBER },
                    { from: FENCE.breach, to: FENCE.barMax, color: RED },
                  ]}
                  barMin={FENCE.barMin}
                  barMax={FENCE.barMax}
                  meta={`cut signature band ${FENCE.cut}–${FENCE.breach} hz · breach confidence ≥96% at ≥ ${FENCE.breach} hz`}
                  lastTime={latestFence?.receivedAt ?? null}
                  lastSeq={latestFence?.seq ?? null}
                />
                <SparklinePanel
                  title="FENCE VIBRATION — LAST 30 SEALED READINGS"
                  values={fenceSeries}
                  colorFor={fenceColor}
                  legend={[
                    { label: "NOMINAL", color: CYAN },
                    { label: "CUT SIGNATURE 400–430", color: AMBER },
                    { label: "BREACH ≥430", color: RED },
                  ]}
                />
              </div>

              {/* OPTICAL CROSS-CHECK */}
              <div className="vvu-panel p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                    OPTICAL CROSS-CHECK — PATROL POSITIONS
                  </span>
                  <span className="vvu-chip vvu-chip-amber ml-auto">SENSOR_ABSENT UNTIL ATTESTED</span>
                </div>
                {gpsEvents.length === 0 ? (
                  <div className="mono mt-3 text-[11px] text-[var(--ground-dim)]">
                    NO SEALED device.gps EVENTS — patrol positions cannot be rendered
                  </div>
                ) : (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {gpsEvents.map((e) => {
                      const lat = e.payload?.lat;
                      const lon = e.payload?.lon;
                      const acc = payloadAccuracy(e.payload);
                      return (
                        <div
                          key={e.seq}
                          className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2.5"
                        >
                          <div className="mono flex items-center gap-2 text-[11px] text-[var(--ground-text)]">
                            <Eye className="h-3.5 w-3.5 text-[var(--ground-cyan)]" />
                            {typeof lat === "number" && typeof lon === "number"
                              ? `${lat.toFixed(4)}, ${lon.toFixed(4)}`
                              : "—"}
                          </div>
                          <div className="mono mt-1 text-[9.5px] text-[var(--ground-dim)]">
                            accuracy {acc !== null ? `±${fmtNum(acc)} m` : "—"} · SEQ {e.seq} ·{" "}
                            {fmtTime(e.receivedAt)}
                          </div>
                          <div className="mono mt-0.5 truncate text-[9.5px] text-[var(--ground-dim)]">{e.nodeId}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="mono mt-3 text-[10px] leading-relaxed text-[var(--ground-dim)]">
                  optical bounding vectors pending camera integration — SENSOR_ABSENT until attested; GPS below is
                  sealed operator-device positioning, not optical verification
                </div>
              </div>

              {/* TRIPWIRE LOG */}
              <div className="vvu-panel p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                    TRIPWIRE LOG — LAST 10 PERIMETER EVENTS
                  </span>
                  <span className="mono ml-auto text-[9.5px] text-[var(--ground-dim)]">
                    {perimeterEvents.length} sealed sample(s) in window
                  </span>
                </div>
                <div className="mt-3 max-h-[280px] overflow-auto vvu-scroll">
                  <table className="w-full border-collapse">
                    <thead className="sticky top-0 bg-[var(--ground-panel)]">
                      <tr>
                        {["TIME", "SEQ", "NODE", "VALUE", "ZONE"].map((h) => (
                          <th key={h} className="vvu-label pb-1.5 pr-3 text-left">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[...perimeterEvents]
                        .sort(bySeqDesc)
                        .slice(0, 10)
                        .map((e) => {
                          const v = payloadValue(e.payload);
                          const st = v !== null ? fenceState(v) : null;
                          return (
                            <tr key={e.seq} className="border-t border-[var(--ground-line)]">
                              <td className="mono whitespace-nowrap py-1.5 pr-3 text-[10px] text-[var(--ground-dim)]">
                                {fmtTime(e.receivedAt)}
                              </td>
                              <td className="mono py-1.5 pr-3 text-[11px] text-[var(--ground-lime)]">{e.seq}</td>
                              <td className="mono max-w-[150px] truncate py-1.5 pr-3 text-[11px] text-[var(--ground-text)]">
                                {e.nodeId}
                              </td>
                              <td className="mono py-1.5 pr-3 text-[11px]" style={{ color: st?.color ?? "var(--ground-text2)" }}>
                                {v !== null ? `${fmtNum(v)} hz` : "—"}
                              </td>
                              <td className="py-1.5">
                                <span className={st ? st.chip : "vvu-chip"}>{st?.label ?? "SENSOR_ABSENT"}</span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* FOOTER — doctrine chip */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="vvu-chip vvu-chip-amber max-w-full whitespace-normal">
          MONITOR DERIVATIONS READ ONLY FROM SEALED LEDGER — no synthetic telemetry
        </span>
        <span className="mono text-[9.5px] text-[var(--ground-dim)]">
          thresholds: acoustic 88/91.8 dB · flow 98.4 lpm floor · fence 400/430 hz
        </span>
      </div>
    </div>
  );
}
