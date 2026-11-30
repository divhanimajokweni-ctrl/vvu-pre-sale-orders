"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, Terminal } from "lucide-react";

import { WORKSPACES, parseHash } from "@/lib/estate/registry";
import { CommandPalette, useEstateRouter } from "@/components/estate/command-palette";

export interface ChainStats {
  total: number;
  seqEnd: number | null;
  genesisHash: string;
  terminalHash: string | null;
  lastReceivedAt: string | null;
  integrity: "EMPTY" | "VERIFIED_UNBROKEN" | "TAMPER_DETECTED" | "UNKNOWN";
  nodes: { nodeId: string; count: number; lastSeen: string | null }[];
  modalities: Record<string, number>;
  hardwareRatio: number | null;
}

const GROUPS = ["COMMAND", "GROUND TRUTH", "FIELD", "ESTATE"] as const;

export default function EstateShell() {
  const { active, navigate, hydrated } = useEstateRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [stats, setStats] = useState<ChainStats | null>(null);
  const [booted, setBooted] = useState(false);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const t = setTimeout(() => setBooted(true), 900);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/edge/stats", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as ChainStats;
        if (alive) setStats(data);
      } catch {
        if (alive) setStats(null);
      }
    };
    load();
    const iv = setInterval(load, 12000);
    return () => {
      alive = false;
      clearInterval(iv);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && /^[0-9]$/.test(e.key)) {
        e.preventDefault();
        const digit = e.key === "0" ? "0" : e.key;
        const target = WORKSPACES.find((w) => w.shortcut === digit);
        if (target) navigate(target.key);
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const nav = useCallback((key: string) => navigate(key), [navigate]);

  const WorkspaceComponent = useMemo(() => {
    const def = WORKSPACES.find((w) => w.key === active);
    return def ? def.component : WORKSPACES[0].component;
  }, [active]);

  const integrity = stats?.integrity ?? "UNKNOWN";
  const integrityColor =
    integrity === "VERIFIED_UNBROKEN"
      ? "var(--ground-lime)"
      : integrity === "TAMPER_DETECTED"
        ? "var(--ground-red)"
        : integrity === "EMPTY"
          ? "var(--ground-dim)"
          : "var(--ground-amber)";

  return (
    <div className="vvu-estate min-h-screen flex flex-col">
      {/* TOP BAR */}
      <header className="sticky top-0 z-40 border-b border-[var(--ground-line)] bg-[var(--ground-panel)]/95 backdrop-blur">
        <div className="flex h-12 items-center gap-3 px-3 sm:px-4">
          <button
            onClick={() => nav("mission")}
            className="mono flex items-center gap-2 text-[13px] font-semibold tracking-[0.18em] text-[var(--ground-lime)] hover:opacity-80"
            aria-label="VVU Estate home"
          >
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--ground-lime)] vvu-pulse-dot" />
            VVU·ESTATE
          </button>
          <span className="vvu-chip hidden sm:inline-flex">GQ · ZA-EC-NMB</span>
          <div className="ml-auto flex items-center gap-2">
            <button className="vvu-btn hidden md:inline-flex" onClick={() => setPaletteOpen(true)}>
              <Terminal className="h-3.5 w-3.5" />
              CTRL+K
            </button>
            <div
              className="vvu-chip"
              style={{ borderColor: `${integrityColor}55`, color: integrityColor }}
              title={`Genesis ${stats?.genesisHash?.slice(0, 12)}… · Terminal ${stats?.terminalHash?.slice(0, 12)}…`}
              data-testid="chain-status"
            >
              <span
                className="inline-block h-1.5 w-1.5 rounded-full vvu-pulse-dot"
                style={{ background: integrityColor }}
              />
              CHAIN {integrity === "EMPTY" ? "AWAITING GENESIS" : integrity}
            </div>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* LEFT RAIL */}
        <nav
          aria-label="Estate workspaces"
          className="sticky top-12 hidden h-[calc(100vh-3rem)] w-[190px] shrink-0 flex-col overflow-y-auto border-r border-[var(--ground-line)] bg-[var(--ground-panel)] py-3 md:flex vvu-drawer"
        >
          {GROUPS.map((g) => (
            <div key={g} className="mb-3">
              <div className="vvu-label px-3 pb-1">{g}</div>
              {WORKSPACES.filter((w) => w.group === g).map((w) => {
                const isActive = w.key === active;
                return (
                  <button
                    key={w.key}
                    onClick={() => nav(w.key)}
                    aria-current={isActive ? "page" : undefined}
                    className={`mono flex w-full items-center gap-2 px-3 py-2 text-left text-[11.5px] tracking-[0.1em] uppercase transition-colors ${
                      isActive
                        ? "bg-[rgba(200,255,0,0.08)] text-[var(--ground-lime)]"
                        : "text-[var(--ground-text2)] hover:bg-[var(--ground-panel2)] hover:text-[var(--ground-text)]"
                    }`}
                    style={
                      isActive
                        ? { boxShadow: "inset 2px 0 0 var(--ground-lime)" }
                        : undefined
                    }
                  >
                    <w.icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{w.short}</span>
                    {w.shortcut && (
                      <span className="ml-auto text-[9px] text-[var(--ground-dim)]">⌃{w.shortcut}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
          <div className="mt-auto px-3 pb-2">
            <div className="vvu-panel p-2">
              <div className="vvu-label mb-1">DOCTRINE</div>
              <p className="mono text-[10px] leading-relaxed text-[var(--ground-dim)]">
                FAIL-CLOSED · NO SYNTHETIC DATA · FIRE NEVER EMITS PROVEN
              </p>
            </div>
          </div>
        </nav>

        {/* MOBILE NAV */}
        <div className="fixed inset-x-0 bottom-[calc(var(--ground-safe-bot)+2.75rem)] z-40 flex justify-center md:hidden no-print">
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-[var(--ground-line2)] bg-[var(--ground-panel)]/95 px-1.5 py-1.5 backdrop-blur vvu-drawer">
            {WORKSPACES.map((w) => (
              <button
                key={w.key}
                onClick={() => nav(w.key)}
                aria-label={w.title}
                className={`mono flex min-w-[44px] flex-col items-center gap-0.5 rounded px-2 py-1 text-[8.5px] tracking-[0.12em] uppercase ${
                  w.key === active ? "bg-[rgba(200,255,0,0.12)] text-[var(--ground-lime)]" : "text-[var(--ground-text2)]"
                }`}
              >
                <w.icon className="h-4 w-4" />
                {w.short.slice(0, 6)}
              </button>
            ))}
          </div>
        </div>

        {/* WORKSPACE */}
        <main className="min-w-0 flex-1">
          {!hydrated ? (
            <div className="flex h-[50vh] items-center justify-center text-[var(--ground-dim)]">
              <Activity className="h-5 w-5 animate-pulse" />
            </div>
          ) : (
            <WorkspaceComponent />
          )}
        </main>
      </div>

      {/* STATUS BAR — sticky footer */}
      <footer className="sticky bottom-0 z-40 border-t border-[var(--ground-line)] bg-[var(--ground-panel)]/95 backdrop-blur" style={{ paddingBottom: "var(--ground-safe-bot)" }}>
        <div className="mono flex h-11 items-center gap-3 overflow-x-auto px-3 text-[10px] tracking-[0.08em] text-[var(--ground-dim)] vvu-drawer" data-testid="status-bar">
          <span className="hidden sm:inline vvu-label">LEDGER</span>
          <span className="text-[var(--ground-text2)]" data-testid="status-seq">
            SEQ {stats?.seqEnd ?? "—"} · {stats?.total ?? 0} EVENTS
          </span>
          <span className="hidden md:inline text-[var(--ground-text2)]">
            GENESIS {stats?.genesisHash?.slice(0, 10) ?? "—"}…
          </span>
          <span className="hidden lg:inline text-[var(--ground-text2)]">
            TERMINAL {stats?.terminalHash ? `${stats.terminalHash.slice(0, 10)}…` : "—"}
          </span>
          <span className="hidden xl:inline">
            HW-ATTESTED {stats?.hardwareRatio != null ? `${Math.round(stats.hardwareRatio * 100)}%` : "—"}
          </span>
          <span className="ml-auto hidden sm:inline vvu-label">ESTATE VVU-GQ-01 · EDGE 0.1.0</span>
        </div>
      </footer>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} onNavigate={nav} />

      {/* BOOT SPLASH */}
      {!booted && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[var(--ground)]">
          <div className="mono text-[22px] font-semibold tracking-[0.3em] text-[var(--ground-lime)]">VVU·ESTATE</div>
          <div className="vvu-label">sealing ground truth · gqeberha · za-ec-nmb</div>
          <div className="h-px w-40 overflow-hidden bg-[var(--ground-line2)]">
            <div className="h-full w-1/2 animate-[vvu-pulse-dot_1s_ease-in-out_infinite] bg-[var(--ground-lime)]" />
          </div>
        </div>
      )}
    </div>
  );
}
