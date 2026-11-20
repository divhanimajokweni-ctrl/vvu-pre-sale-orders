"use client";

/**
 * VVU ESTATE — Struandale Industrial Hall workspace component.
 *
 * Replaces the Gqeberha parametric extrusion twin when the Struandale
 * precinct is selected. Hosts the dynamic WebGL hall scene plus a
 * Decision Ledger (perimeter breach events + status actions),
 * theme switcher (LIME / BLUE / REAL / CAD), camera coverage toggle,
 * perimeter breach simulator, and GLB city-context loader.
 *
 * All geometry is PARAMETRIC_FIXTURE — never sensor evidence.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  Camera,
  CheckCircle2,
  Eye,
  MapPin,
  RadioTower,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  Boxes,
  EyeOff,
  RotateCcw,
  Building2,
  Sun,
  PencilRuler,
  Leaf,
  Loader2,
} from "lucide-react";

import {
  THEMES,
  type BreachMarker,
  type ThemeId,
  type ThemeConfig,
} from "@/components/estate/twin/struandale-scene";

const StruandaleScene = dynamic(
  () => import("@/components/estate/twin/struandale-scene"),
  {
    ssr: false,
    loading: () => (
      <div className="vvu-panel flex h-full items-center justify-center">
        <div className="flex items-center gap-3">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--ground-lime)]" />
          <span className="vvu-label">initializing webgl hall engine…</span>
        </div>
      </div>
    ),
  },
);

// ── ledger event model ──────────────────────────────────────────────────────

type EventStatus = "MONITORING" | "ESCALATED" | "RESOLVED";
type EventKind = "PERIMETER_BREACH" | "CAMERA_MOTION" | "DOCK_ACTIVITY";

interface LedgerEvent {
  id: string;
  kind: EventKind;
  zone: string;
  ts: number;
  status: EventStatus;
}

let eventIdSeq = 100;
function nextId(): string {
  eventIdSeq += 1;
  return `EVT-${eventIdSeq.toString().padStart(4, "0")}`;
}

const ZONE_NAMES = [
  "FENCE-NORTH",
  "FENCE-SOUTH",
  "FENCE-EAST",
  "FENCE-WEST",
  "DOCK-BAY-1",
  "DOCK-BAY-2",
  "DOCK-BAY-3",
  "YARD-LANE-A",
  "YARD-LANE-B",
];

function nowIso(): string {
  return new Date().toISOString();
}

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const hh = d.getHours().toString().padStart(2, "0");
  const mm = d.getMinutes().toString().padStart(2, "0");
  const ss = d.getSeconds().toString().padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function pickPerimeterPoint(): { pos: [number, number, number]; zone: string } {
  const side = Math.floor(Math.random() * 4);
  const t = (Math.random() * 2 - 1) * 0.85;
  const r = 26;
  if (side === 0) return { pos: [t * r, 0, r], zone: "FENCE-NORTH" };
  if (side === 1) return { pos: [t * r, 0, -r], zone: "FENCE-SOUTH" };
  if (side === 2) return { pos: [r, 0, t * r], zone: "FENCE-EAST" };
  return { pos: [-r, 0, t * r], zone: "FENCE-WEST" };
}

// ── seed events ──────────────────────────────────────────────────────────────

function seedEvents(): LedgerEvent[] {
  const baseTs = Date.now();
  return [
    {
      id: nextId(),
      kind: "CAMERA_MOTION",
      zone: "YARD-LANE-A",
      ts: baseTs - 1000 * 60 * 7,
      status: "MONITORING",
    },
    {
      id: nextId(),
      kind: "CAMERA_MOTION",
      zone: "DOCK-BAY-2",
      ts: baseTs - 1000 * 60 * 14,
      status: "MONITORING",
    },
  ];
}

// ── theme button config ──────────────────────────────────────────────────────

const THEME_BUTTONS: { id: ThemeId; label: string; icon: typeof Leaf }[] = [
  { id: "LIME", label: "LIME", icon: Leaf },
  { id: "BLUE", label: "BLUE", icon: RadioTower },
  { id: "REAL", label: "REAL", icon: Sun },
  { id: "CAD", label: "CAD", icon: PencilRuler },
];

// ── status badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: EventStatus }) {
  const map: Record<EventStatus, { cls: string; label: string }> = {
    MONITORING: { cls: "vvu-chip-amber", label: "MONITORING" },
    ESCALATED: { cls: "vvu-chip-red", label: "ESCALATED" },
    RESOLVED: { cls: "vvu-chip-lime", label: "RESOLVED" },
  };
  const s = map[status];
  return <span className={`vvu-chip ${s.cls}`}>{s.label}</span>;
}

// ── kind icon ────────────────────────────────────────────────────────────────

function KindIcon({ kind }: { kind: EventKind }) {
  if (kind === "PERIMETER_BREACH")
    return <ShieldAlert className="h-3.5 w-3.5 text-[var(--ground-amber)]" />;
  if (kind === "CAMERA_MOTION")
    return <Camera className="h-3.5 w-3.5 text-[var(--ground-cyan)]" />;
  return <Eye className="h-3.5 w-3.5 text-[var(--ground-text2)]" />;
}

// ── main component ───────────────────────────────────────────────────────────

export default function StruandaleHall() {
  const [themeId, setThemeId] = useState<ThemeId>("LIME");
  const [showCoverage, setShowCoverage] = useState(false);
  const [showCity, setShowCity] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [events, setEvents] = useState<LedgerEvent[]>(() => seedEvents());
  const [breaches, setBreaches] = useState<BreachMarker[]>([]);
  const [pingKey, setPingKey] = useState(0);
  const [bellPing, setBellPing] = useState(0);

  const theme: ThemeConfig = THEMES[themeId];

  // purge expired breach markers from local state
  useEffect(() => {
    if (breaches.length === 0) return;
    const iv = setInterval(() => {
      const now = Date.now();
      setBreaches((prev) => {
        const next = prev.filter((b) => now - b.startedAt < 6500);
        return next.length === prev.length ? prev : next;
      });
    }, 800);
    return () => clearInterval(iv);
  }, [breaches.length]);

  const addEvent = useCallback(
    (kind: EventKind, zone: string, status: EventStatus = "MONITORING") => {
      const ev: LedgerEvent = {
        id: nextId(),
        kind,
        zone,
        ts: Date.now(),
        status,
      };
      setEvents((prev) => [ev, ...prev]);
      setPingKey((k) => k + 1);
      setBellPing((p) => p + 1);
    },
    [],
  );

  const handleSimulateBreach = useCallback(() => {
    const p = pickPerimeterPoint();
    const marker: BreachMarker = {
      id: `BR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      pos: p.pos,
      startedAt: Date.now(),
    };
    setBreaches((prev) => [...prev, marker]);
    addEvent("PERIMETER_BREACH", p.zone, "MONITORING");
  }, [addEvent]);

  const handleStatusChange = useCallback(
    (id: string, status: EventStatus) => {
      setEvents((prev) =>
        prev.map((e) => (e.id === id ? { ...e, status } : e)),
      );
    },
    [],
  );

  const handleClearResolved = useCallback(() => {
    setEvents((prev) => prev.filter((e) => e.status !== "RESOLVED"));
  }, []);

  const handleReset = useCallback(() => {
    setResetSignal((s) => s + 1);
  }, []);

  // active (non-resolved) count for the bell badge
  const activeCount = useMemo(
    () => events.filter((e) => e.status !== "RESOLVED").length,
    [events],
  );

  return (
    <div className="space-y-4">
      {/* header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mono text-[18px] font-semibold tracking-[0.2em] text-[var(--ground-lime)]">
            SOVEREIGN TWIN / STRUANDALE INDUSTRIAL HALL
          </h1>
          <div className="vvu-label mt-1">
            struandale · pe industrial · epsg:4326 → local meters · parametric fixture
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="vvu-chip">HALL · 24×16×8 m</span>
          <span className="vvu-chip vvu-chip-amber">PARAMETRIC_FIXTURE</span>
          <span className="vvu-chip vvu-chip-cyan">PTZ × {4 + 2}</span>
        </div>
      </header>

      {/* control bar */}
      <nav
        aria-label="Hall controls"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="vvu-label mr-1">THEME</span>
        {THEME_BUTTONS.map((tb) => {
          const active = tb.id === themeId;
          const TbIcon = tb.icon;
          return (
            <button
              key={tb.id}
              onClick={() => setThemeId(tb.id)}
              aria-pressed={active}
              className={`vvu-chip ${active ? "vvu-chip-lime" : "hover:text-[var(--ground-text)]"}`}
            >
              <TbIcon className="h-3 w-3" />
              {tb.label}
            </button>
          );
        })}

        <span className="mx-1 hidden h-4 w-px bg-[var(--ground-line2)] sm:inline-block" />

        <button
          onClick={handleReset}
          className="vvu-btn"
          aria-label="Reset camera framing"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          RESET
        </button>
        <button
          onClick={() => setShowCoverage((v) => !v)}
          aria-pressed={showCoverage}
          className={`vvu-btn ${showCoverage ? "vvu-btn-primary" : ""}`}
        >
          {showCoverage ? (
            <Eye className="h-3.5 w-3.5" />
          ) : (
            <EyeOff className="h-3.5 w-3.5" />
          )}
          COVERAGE UNION
        </button>
        <button
          onClick={() => setShowCity((v) => !v)}
          aria-pressed={showCity}
          className={`vvu-btn ${showCity ? "vvu-btn-primary" : ""}`}
          title="Loads the 30MB city_test.glb as surrounding context"
        >
          <Building2 className="h-3.5 w-3.5" />
          LOAD CITY CONTEXT {showCity ? "(30MB)" : "(30MB)"}
        </button>
      </nav>

      {/* main grid: canvas + ledger */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* canvas + overlays */}
        <div className="relative">
          <div className="vvu-panel relative h-[560px] overflow-hidden p-0 md:h-[640px]">
            <StruandaleScene
              theme={theme}
              showCoverage={showCoverage}
              showCity={showCity}
              breaches={breaches}
              resetSignal={resetSignal}
            />

            {/* SIMULATE PERIMETER BREACH button — bottom-left overlay */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
              <button
                onClick={handleSimulateBreach}
                className="vvu-btn vvu-btn-primary pointer-events-auto"
                aria-label="Simulate perimeter breach"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                SIMULATE PERIMETER BREACH
              </button>

              {/* legend — bottom-right */}
              <div className="vvu-panel pointer-events-none hidden bg-[var(--ground-panel2)]/90 p-2 sm:block">
                <div className="vvu-label mb-1">LEGEND</div>
                <ul className="mono space-y-0.5 text-[10px] text-[var(--ground-text2)]">
                  <li className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-sm bg-[var(--ground-lime)]" />
                    PTZ FOV CONE
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-sm bg-[var(--ground-amber)]" />
                    BREACH MARKER
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-sm bg-[var(--ground-cyan)]" />
                    DOCK DOOR
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-sm bg-[#7a5538]" />
                    PALLET
                  </li>
                </ul>
              </div>
            </div>

            {/* top-left mode overlay */}
            <div className="pointer-events-none absolute left-3 top-3">
              <div className="vvu-panel bg-[var(--ground-panel2)]/90 px-3 py-1.5">
                <div className="mono text-[10px] tracking-[0.18em] text-[var(--ground-lime)]">
                  MODE: 3D INDUSTRIAL HALL · THEME {themeId}
                </div>
                <div className="mono text-[9px] text-[var(--ground-dim)]">
                  DRAG · ROTATE — WHEEL · DOLLY — SHIFT-DRAG · PAN
                </div>
              </div>
            </div>
          </div>

          {/* quick KPI strip below canvas */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <KpiTile label="RACKING ROWS" value={`${4}`} />
            <KpiTile label="DOCK BAYS" value={`${4}`} />
            <KpiTile label="PTZ CAMERAS" value={`${6}`} />
            <KpiTile
              label="ACTIVE EVENTS"
              value={`${activeCount}`}
              accent="amber"
            />
          </div>
        </div>

        {/* DECISION LEDGER */}
        <aside className="vvu-panel flex max-h-[640px] flex-col p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellPing key={pingKey} count={activeCount} ping={bellPing} />
              <div>
                <div className="mono text-[13px] font-semibold tracking-[0.12em] text-[var(--ground-text)]">
                  DECISION LEDGER
                </div>
                <div className="vvu-label">struandale · perimeter + ptz</div>
              </div>
            </div>
            <button
              onClick={handleClearResolved}
              className="vvu-btn"
              aria-label="Clear resolved events"
              title="Remove all RESOLVED events"
            >
              <Trash2 className="h-3.5 w-3.5" />
              CLEAR RESOLVED
            </button>
          </div>

          <div className="mt-3 flex items-center gap-1.5">
            <span className="vvu-chip">
              TOTAL {events.length}
            </span>
            <span className="vvu-chip vvu-chip-amber">
              {events.filter((e) => e.status === "MONITORING").length} MON
            </span>
            <span className="vvu-chip vvu-chip-red">
              {events.filter((e) => e.status === "ESCALATED").length} ESC
            </span>
            <span className="vvu-chip vvu-chip-lime">
              {events.filter((e) => e.status === "RESOLVED").length} RES
            </span>
          </div>

          {/* scrollable list */}
          <div className="vvu-scroll mt-3 max-h-96 flex-1 space-y-2 overflow-y-auto pr-1">
            <AnimatePresence initial={false}>
              {events.length === 0 ? (
                <div className="mono p-4 text-center text-[11px] text-[var(--ground-dim)]">
                  LEDGER EMPTY · SIMULATE A BREACH OR AWAIT SEED EVENTS
                </div>
              ) : (
                events.map((ev) => (
                  <motion.div
                    key={ev.id}
                    layout
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.18 }}
                    className="vvu-panel bg-[var(--ground-panel2)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <KindIcon kind={ev.kind} />
                        <span className="mono text-[11px] font-semibold text-[var(--ground-text)]">
                          {ev.id}
                        </span>
                      </div>
                      <StatusBadge status={ev.status} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="mono flex items-center gap-1 text-[10px] text-[var(--ground-text2)]">
                        <MapPin className="h-3 w-3 text-[var(--ground-dim)]" />
                        {ev.zone}
                      </span>
                      <span className="mono flex items-center gap-1 text-[10px] text-[var(--ground-text2)]">
                        <TriangleAlert className="h-3 w-3 text-[var(--ground-dim)]" />
                        {ev.kind.replace(/_/g, " ")}
                      </span>
                      <span className="mono text-[10px] text-[var(--ground-dim)]">
                        {fmtTime(ev.ts)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-1">
                      <ActionButton
                        active={ev.status === "MONITORING"}
                        onClick={() => handleStatusChange(ev.id, "MONITORING")}
                        label="MONITOR"
                        variant="amber"
                      />
                      <ActionButton
                        active={ev.status === "ESCALATED"}
                        onClick={() => handleStatusChange(ev.id, "ESCALATED")}
                        label="ESCALATE"
                        variant="red"
                      />
                      <ActionButton
                        active={ev.status === "RESOLVED"}
                        onClick={() => handleStatusChange(ev.id, "RESOLVED")}
                        label="RESOLVE"
                        variant="lime"
                        icon={<CheckCircle2 className="h-3 w-3" />}
                      />
                    </div>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>

          {/* footer note inside ledger */}
          <div className="mt-3 border-t border-[var(--ground-line)] pt-2">
            <p className="mono text-[9.5px] leading-relaxed text-[var(--ground-dim)]">
              Events are session-only and carry source_type PARAMETRIC_FIXTURE.
              Binding them to sealed EdgeEvents in the WORM ledger is the next
              epistemic step.
            </p>
          </div>
        </aside>
      </div>

      {/* footer disclaimer */}
      <section className="vvu-panel p-4">
        <div className="vvu-label mb-1">PARAMETRIC_FIXTURE DISCLAIMER</div>
        <p className="mono text-[10.5px] leading-relaxed text-[var(--ground-text2)]">
          The Struandale Industrial Hall is a reference parametric model. Every
          polygon (walls, racking, dock doors, fence, PTZ cones, breach rings)
          carries source_type <span className="text-[var(--ground-amber)]">PARAMETRIC_FIXTURE</span>{" "}
          and stands outside the WORM ledger. Breach markers fire on demand for
          simulation; nothing rendered here may be cited as sensor evidence
          until bound to a sealed EdgeEvent.
        </p>
      </section>
    </div>
  );
}

// ── bell ping with framer-motion ─────────────────────────────────────────────

function BellPing({ count, ping }: { count: number; ping: number }) {
  // `ping` increments on every new event; we animate via `key`-driven motion.
  return (
    <motion.div
      key={`ping-${ping}`}
      initial={ping === 0 ? false : { rotate: -25, scale: 0.7 }}
      animate={{ rotate: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 280, damping: 12 }}
      className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--ground-line2)] bg-[var(--ground-panel2)]"
      aria-label={`Bell · ${count} active events`}
    >
      <Bell className="h-4 w-4 text-[var(--ground-lime)]" />
      {count > 0 && (
        <span className="absolute -right-1 -top-1 inline-flex min-w-[16px] items-center justify-center rounded-full bg-[var(--ground-amber)] px-1 mono text-[9px] font-bold text-[var(--ground-panel)]">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </motion.div>
  );
}

// ── small KPI tile ──────────────────────────────────────────────────────────

function KpiTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "lime" | "amber";
}) {
  const color =
    accent === "amber"
      ? "var(--ground-amber)"
      : accent === "lime"
        ? "var(--ground-lime)"
        : "var(--ground-text)";
  return (
    <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
      <div className="vvu-label">{label}</div>
      <div className="mono mt-1 text-[16px]" style={{ color }}>
        {value}
      </div>
    </div>
  );
}

// ── action button ───────────────────────────────────────────────────────────

function ActionButton({
  active,
  onClick,
  label,
  variant,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  variant: "amber" | "red" | "lime";
  icon?: React.ReactNode;
}) {
  const cls =
    variant === "amber"
      ? "vvu-chip-amber"
      : variant === "red"
        ? "vvu-chip-red"
        : "vvu-chip-lime";
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`vvu-btn flex-1 ${active ? cls : ""}`}
    >
      {icon}
      {label}
    </button>
  );
}
