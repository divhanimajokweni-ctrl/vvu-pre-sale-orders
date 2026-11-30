"use client";

/**
 * #/fieldkit - FIELDKIT workspace.
 *
 * Edge node onboarding surface: ingest key provisioning (reveal/rotate),
 * live ingest status polling, copyable store-and-forward quickstart
 * snippets, and the fail-closed rejection matrix. All backend calls
 * degrade gracefully to a CHAIN OFFLINE state while the ingest boundary
 * is still deploying.
 */

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Eye, KeyRound, RefreshCw } from "lucide-react";

interface ChainStats {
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

type KeyState = "loading" | "offline" | "provisioned" | "revealed" | "rotated" | "error";

// ── defensive parsing for the settings endpoint ─────────────────────────
function pickString(o: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.length > 0) return v;
  }
  return null;
}

function extractPreview(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const direct = pickString(o, ["edgeKeyPreview", "keyPreview", "maskedKey", "edge_key_preview", "preview", "masked"]);
  if (direct) return direct;
  for (const k of ["settings", "data", "result"]) {
    const nested = o[k];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      const found = extractPreview(nested);
      if (found) return found;
    }
  }
  return null;
}

function extractFullKey(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const direct = pickString(o, ["edgeKey", "key", "edge_key", "value", "secret"]);
  if (direct) return direct;
  for (const k of ["settings", "data", "result"]) {
    const nested = o[k];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      const found = extractFullKey(nested);
      if (found) return found;
    }
  }
  return null;
}

function formatJhb(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const date = d.toLocaleDateString("en-GB", {
    timeZone: "Africa/Johannesburg",
    day: "2-digit",
    month: "short",
  });
  const time = d.toLocaleTimeString("en-GB", {
    timeZone: "Africa/Johannesburg",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${date} ${time} SAST`;
}

function SnippetBlock({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="vvu-label">{title}</span>
        <button className="vvu-btn h-7 min-h-7 px-2" onClick={copy} aria-label={`Copy ${title}`}>
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copied ? "COPIED" : "COPY"}
        </button>
      </div>
      <pre className="vvu-scroll mono overflow-x-auto text-[10.5px] leading-relaxed text-[var(--ground-text)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const REJECTION_MATRIX: { code: string; status: string; meaning: string; action: string }[] = [
  {
    code: "REJECTED_INVALID_EDGE_KEY",
    status: "403",
    meaning: "Key unknown, stale, or already rotated",
    action: "Rotate/provision via FieldKit, update daemon env, restart service",
  },
  {
    code: "REJECTED_UNKNOWN_KIND",
    status: "400",
    meaning: "kind outside the whitelisted modality set",
    action: "Use acoustic.db / flow.lpm / vibration.hz / device.gps / operator.note only",
  },
  {
    code: "SENSOR_ABSENT_REJECTED",
    status: "422",
    meaning: "Numeric modality without a finite value, or gps without coordinates",
    action: "Repair the sensor or seal an explicit absence state - never synthesize",
  },
  {
    code: "INVALID_PAYLOAD",
    status: "422",
    meaning: "Structurally invalid payload object (wrong types, empty note)",
    action: "Validate the event schema before queueing on the node",
  },
  {
    code: "REJECTED_EMPTY_BATCH",
    status: "400",
    meaning: "Batch endpoint called with zero events",
    action: "Skip the call when the local queue is empty",
  },
];

const SNIPPET_SINGLE = `curl -X POST "$VVU_ENDPOINT/api/edge/ingest" \\
  -H "Content-Type: application/json" \\
  -H "x-edge-key: <EDGE_KEY>" \\
  -d '{
    "node_id": "GQ-STRUANDALE-01",
    "kind": "acoustic.db",
    "payload": {"value": 74.2, "calibrated": true},
    "sampled_at": "2025-06-01T06:00:00Z",
    "source": "hardware-attested",
    "edge_seq": 1
  }'`;

const SNIPPET_BATCH = `curl -X POST "$VVU_ENDPOINT/api/edge/batch" \\
  -H "Content-Type: application/json" \\
  -H "x-edge-key: <EDGE_KEY>" \\
  -d '{"events":[
    {"node_id":"GQ-STRUANDALE-01","kind":"acoustic.db","payload":{"value":74.2,"calibrated":true},"sampled_at":"2025-06-01T06:00:00Z","source":"hardware-attested","edge_seq":1},
    {"node_id":"GQ-STRUANDALE-01","kind":"flow.lpm","payload":{"value":118.6,"calibrated":true},"sampled_at":"2025-06-01T06:00:01Z","source":"hardware-attested","edge_seq":2}
  ]}'`;

const SNIPPET_DAEMON = `export EDGE_INGEST_KEY=<EDGE_KEY>
export VVU_ENDPOINT=https://estate.vvu.internal
export NODE_ID=GQ-STRUANDALE-01
python3 vvu_edge_daemon.py`;

const SNIPPET_VERIFY = `curl -s "$VVU_ENDPOINT/api/edge/stats" \\
  | python3 -c "import json,sys; d=json.load(sys.stdin); \\
    print(d['integrity'], d['seqEnd'], d['terminalHash'])"`;

export default function FieldkitWorkspace() {
  // ingest key
  const [keyState, setKeyState] = useState<KeyState>("loading");
  const [keyPreview, setKeyPreview] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState<"reveal" | "rotate" | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);

  // live ingest status
  const [stats, setStats] = useState<ChainStats | null>(null);
  const [statsOnline, setStatsOnline] = useState<boolean | null>(null);

  const loadSettings = useCallback(async () => {
    setKeyState("loading");
    setKeyError(null);
    try {
      const res = await fetch("/api/estate/settings", { cache: "no-store" });
      if (!res.ok) throw new Error(`settings ${res.status}`);
      const data: unknown = await res.json();
      const preview = extractPreview(data);
      setKeyPreview(preview);
      setRevealedKey(null);
      setKeyState(preview ? "provisioned" : "offline");
    } catch {
      setKeyPreview(null);
      setRevealedKey(null);
      setKeyState("offline");
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch("/api/edge/stats", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as ChainStats;
      setStats(data);
      setStatsOnline(true);
    } catch {
      setStats(null);
      setStatsOnline(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
    const iv = setInterval(() => void loadStats(), 10000);
    return () => clearInterval(iv);
  }, [loadStats]);

  const postKeyAction = async (action: "reveal" | "rotate") => {
    setKeyBusy(action);
    setKeyError(null);
    try {
      const res = await fetch("/api/estate/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) throw new Error(`settings ${res.status}`);
      const full = extractFullKey(data);
      const preview = extractPreview(data);
      if (preview) setKeyPreview(preview);
      if (!full) throw new Error("response carried no key material");
      setRevealedKey(full);
      setKeyState(action === "rotate" ? "rotated" : "revealed");
      setKeyCopied(false);
    } catch (e) {
      setKeyError(e instanceof Error ? e.message : "key action failed");
      setKeyState("error");
    } finally {
      setKeyBusy(null);
    }
  };

  const copyKey = async () => {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey);
      setKeyCopied(true);
      setTimeout(() => setKeyCopied(false), 1600);
    } catch {
      setKeyCopied(false);
    }
  };

  const integrity = stats?.integrity ?? (statsOnline ? "EMPTY" : "UNKNOWN");
  const integrityChip =
    integrity === "VERIFIED_UNBROKEN"
      ? "vvu-chip-lime"
      : integrity === "TAMPER_DETECTED"
        ? "vvu-chip-red"
        : integrity === "EMPTY"
          ? ""
          : "vvu-chip-amber";
  const integrityLabel =
    statsOnline === false
      ? "CHAIN OFFLINE"
      : integrity === "EMPTY"
        ? "AWAITING FIRST EDGE EVENT"
        : integrity;

  return (
    <div className="vvu-scroll max-w-[1200px] mx-auto space-y-6 px-4 py-6 pb-28 md:pb-10">
      {/* header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mono text-[18px] font-semibold tracking-[0.2em] text-[var(--ground-lime)]">
            FIELDKIT
          </h1>
          <div className="vvu-label mt-1">edge node onboarding · store-and-forward</div>
        </div>
        <span className="vvu-chip max-w-full whitespace-normal">
          NODE PROFILE GQ-STRUANDALE-01 · RS-485/MODBUS RTU · TPM 2.0
        </span>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* a) ingest key */}
        <section className="vvu-panel p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--ground-lime)]" />
              <span className="vvu-label">INGEST KEY</span>
            </div>
            {keyState === "loading" && <span className="vvu-chip">PROVISIONING…</span>}
            {keyState === "offline" && <span className="vvu-chip vvu-chip-amber">CHAIN OFFLINE</span>}
            {(keyState === "provisioned" || keyState === "revealed" || keyState === "rotated") && (
              <span className="vvu-chip vvu-chip-lime">EDGE KEY PROVISIONED</span>
            )}
            {keyState === "error" && <span className="vvu-chip vvu-chip-red">KEY ACTION FAILED</span>}
          </div>

          <div className="mb-4">
            <div className="vvu-label mb-1.5">MASKED PREVIEW</div>
            <div className="vvu-panel bg-[var(--ground-panel2)] px-3 py-2">
              <span className="vvu-hash">
                {keyPreview ?? (keyState === "offline" ? "unavailable - chain offline" : "…")}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              className="vvu-btn"
              onClick={() => void postKeyAction("reveal")}
              disabled={keyBusy !== null || keyState === "loading" || keyState === "offline"}
            >
              <Eye className="h-3.5 w-3.5" />
              {keyBusy === "reveal" ? "REVEALING…" : "REVEAL KEY"}
            </button>
            <button
              className="vvu-btn"
              onClick={() => void postKeyAction("rotate")}
              disabled={keyBusy !== null || keyState === "loading" || keyState === "offline"}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {keyBusy === "rotate" ? "ROTATING…" : "ROTATE KEY"}
            </button>
            <button className="vvu-btn" onClick={() => void loadSettings()} disabled={keyBusy !== null}>
              RESYNC
            </button>
          </div>

          {revealedKey && (
            <div className="mt-4">
              <div className="vvu-label mb-1.5">
                {keyState === "rotated" ? "NEW KEY - COPY NOW" : "FULL KEY"}
              </div>
              <div className="vvu-panel flex items-center justify-between gap-3 bg-[var(--ground-panel2)] px-3 py-2">
                <span className="vvu-hash">{revealedKey}</span>
                <button className="vvu-btn h-7 min-h-7 shrink-0 px-2" onClick={() => void copyKey()}>
                  {keyCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {keyCopied ? "COPIED" : "COPY"}
                </button>
              </div>
              {keyState === "rotated" && (
                <div className="mt-2">
                  <span className="vvu-chip vvu-chip-amber max-w-full whitespace-normal">
                    PREVIOUS KEY INVALID IMMEDIATELY - UPDATE EDGE DAEMONS
                  </span>
                </div>
              )}
            </div>
          )}

          {keyError && (
            <p className="mono mt-4 text-[10.5px] leading-relaxed text-[var(--ground-red)]">
              {keyError} - the settings service may still be deploying; resync
              once the chain backend is up.
            </p>
          )}
          <p className="mono mt-4 text-[10px] leading-relaxed text-[var(--ground-dim)]">
            The key authenticates every POST to /api/edge/ingest and
            /api/edge/batch via the x-edge-key header. Rotation is immediate
            and irreversible; there is no grace window by doctrine.
          </p>
        </section>

        {/* b) live ingest status */}
        <section className="vvu-panel p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="vvu-label">LIVE INGEST STATUS</span>
            <span className={`vvu-chip ${integrityChip}`}>
              <span className="vvu-pulse-dot inline-block h-1.5 w-1.5 rounded-full bg-current" />
              {integrityLabel}
            </span>
          </div>

          {statsOnline === false ? (
            <div className="vvu-panel bg-[var(--ground-panel2)] p-4">
              <div className="mono text-[12px] text-[var(--ground-amber)]">CHAIN OFFLINE</div>
              <p className="mono mt-2 text-[10.5px] leading-relaxed text-[var(--ground-dim)]">
                /api/edge/stats unreachable. The ingest boundary may still be
                deploying. Fieldkit keeps polling every 10 s - no local state
                is synthesized in the meantime.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
                  <div className="vvu-label">TOTAL EVENTS</div>
                  <div className="mono mt-1 text-[16px] text-[var(--ground-lime)]">
                    {stats ? stats.total.toLocaleString() : "-"}
                  </div>
                </div>
                <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
                  <div className="vvu-label">LEDGER SEQ</div>
                  <div className="mono mt-1 text-[16px] text-[var(--ground-lime)]">
                    {stats?.seqEnd ?? "-"}
                  </div>
                </div>
                <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
                  <div className="vvu-label">HW-ATTESTED</div>
                  <div className="mono mt-1 text-[16px] text-[var(--ground-lime)]">
                    {stats?.hardwareRatio != null ? `${Math.round(stats.hardwareRatio * 100)}%` : "-"}
                  </div>
                </div>
              </div>

              <div>
                <div className="vvu-label mb-2">NODES REPORTING</div>
                {stats && stats.nodes.length > 0 ? (
                  <div className="vvu-scroll max-h-56 space-y-2 overflow-y-auto pr-1">
                    {stats.nodes.map((n) => (
                      <div
                        key={n.nodeId}
                        className="vvu-panel flex items-center justify-between gap-3 bg-[var(--ground-panel2)] px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="vvu-pulse-dot inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ground-lime)]" />
                          <span className="mono truncate text-[11.5px] text-[var(--ground-text)]">
                            {n.nodeId}
                          </span>
                        </div>
                        <div className="mono shrink-0 text-right text-[10.5px] text-[var(--ground-text2)]">
                          {n.count.toLocaleString()} EVT · {formatJhb(n.lastSeen)}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="vvu-panel bg-[var(--ground-panel2)] p-4 text-center">
                    <span className="vvu-label">AWAITING FIRST EDGE EVENT</span>
                  </div>
                )}
              </div>

              <p className="mono text-[10px] leading-relaxed text-[var(--ground-dim)]">
                Terminal hash {stats?.terminalHash ? `${stats.terminalHash.slice(0, 24)}…` : "-"} ·
                last received {formatJhb(stats?.lastReceivedAt ?? null)} · poll interval 10 s
              </p>
            </div>
          )}
        </section>
      </div>

      {/* c) quickstart */}
      <section className="vvu-panel p-6">
        <div className="vvu-label mb-3">QUICKSTART - STORE-AND-FORWARD</div>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <SnippetBlock title="1 - SINGLE INGEST" code={SNIPPET_SINGLE} />
          <SnippetBlock title="2 - BATCH SYNC (2 EVENTS)" code={SNIPPET_BATCH} />
          <SnippetBlock title="3 - DAEMON BOOT" code={SNIPPET_DAEMON} />
          <SnippetBlock title="4 - VERIFY CHAIN" code={SNIPPET_VERIFY} />
        </div>
        <p className="mono mt-3 text-[10px] leading-relaxed text-[var(--ground-dim)]">
          Replace &lt;EDGE_KEY&gt; with the provisioned key from the ingest key
          card. The full daemon reference lives in Estate Docs - Edge Device
          Daemon.
        </p>
      </section>

      {/* d) fail-closed matrix */}
      <section className="vvu-panel p-6">
        <div className="vvu-label mb-3">FAIL-CLOSED MATRIX</div>
        <div className="vvu-scroll max-h-96 overflow-y-auto">
          <table className="mono w-full min-w-[640px] text-[11px]">
            <thead>
              <tr className="vvu-label border-b border-[var(--ground-line)] text-left">
                <th className="py-1.5 pr-3">rejection code</th>
                <th className="py-1.5 pr-3">http</th>
                <th className="py-1.5 pr-3">meaning</th>
                <th className="py-1.5">operator action</th>
              </tr>
            </thead>
            <tbody>
              {REJECTION_MATRIX.map((r) => (
                <tr key={r.code} className="border-b border-[var(--ground-line)]/60 align-top">
                  <td className="py-2 pr-3 text-[var(--ground-red)]">{r.code}</td>
                  <td className="py-2 pr-3 text-[var(--ground-amber)]">{r.status}</td>
                  <td className="py-2 pr-3 text-[var(--ground-text2)]">{r.meaning}</td>
                  <td className="py-2 text-[var(--ground-text2)]">{r.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mono mt-3 text-[10px] leading-relaxed text-[var(--ground-dim)]">
          Doctrine: rejections are terminal at the ingest boundary. A rejected
          event is dropped and logged on the node - it is never retried into
          validity, and missing sensors are sealed as explicit absence states,
          never synthesized.
        </p>
      </section>
    </div>
  );
}
