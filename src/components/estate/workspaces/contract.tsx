"use client";

/**
 * #/contract — PHASE 0 GATE: EDGE DATA CONTRACT workspace.
 *
 * The single surface where vvu.edge-event v1 is inspected, rehearsed and
 * enforced. Everything on this screen derives from the same registries the
 * runtime enforces (src/lib/estate/contract.ts) — the UI cannot drift from
 * the boundary because it renders the boundary.
 *
 * Panels: contract identity + schema distribution, envelope field matrix,
 * kind registry, live validation console (dry-run + real seal), the 12-vector
 * golden suite (run + commit), the verdict observability log, and the error
 * taxonomy.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Braces,
  Check,
  Copy,
  Download,
  FlaskConical,
  Play,
  ScrollText,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";

import {
  ALLOWED_ENVELOPE_FIELDS,
  CONTRACT_HASH_FORMULA,
  CONTRACT_ID,
  CONTRACT_PHASE,
  CONTRACT_RATIFIED_AT,
  CONTRACT_SCHEMA_DIALECT,
  CONTRACT_SCHEMA_URI,
  CONTRACT_VERSION_STRING,
  ENVELOPE_FIELDS,
  ERROR_CODES,
  KIND_REGISTRY,
  type ContractIssue,
} from "@/lib/estate/contract";
import { judgeVector, type GoldenVector, type SuiteRow } from "@/lib/estate/golden-vectors";

// ── shared types ─────────────────────────────────────────────────────────

interface DryValid {
  valid: true;
  contract: string;
  event: Record<string, unknown>;
  warnings: string[];
  packet_hash: string;
}
interface DryInvalid {
  valid: false;
  code: string;
  reason: string;
  issues: ContractIssue[];
  http_status: number;
  contract: string;
  packet_hash: string;
}
type DryResponse = DryValid | DryInvalid;

interface SealOk {
  status: "sealed";
  seq: number;
  chain_hash: string;
  prev_hash: string;
  received_at: string;
  contract: string;
}
interface SealErr {
  error: string;
  reason?: string;
  issues?: ContractIssue[];
}
type SealResponse = SealOk | SealErr;

interface LogEntry {
  id: string;
  verdict: string;
  codes: unknown[];
  nodeId: string | null;
  kind: string | null;
  issues: ContractIssue[];
  packetHash: string;
  dryRun: boolean;
  createdAt: string;
}

// ── helpers ──────────────────────────────────────────────────────────────

function formatJhb(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const date = d.toLocaleDateString("en-GB", { timeZone: "Africa/Johannesburg", day: "2-digit", month: "short" });
  const time = d.toLocaleTimeString("en-GB", {
    timeZone: "Africa/Johannesburg",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${date} ${time} SAST`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CopyChipButton({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="vvu-btn h-8 min-h-8 px-2.5 text-[10px]"
      onClick={async () => {
        const ok = await copyText(text);
        if (ok) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }
      }}
      aria-label={`Copy ${label}`}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? "COPIED" : label}
    </button>
  );
}

const VERDICT_CHIP: Record<string, string> = {
  SEALED: "vvu-chip vvu-chip-lime",
  REJECTED: "vvu-chip vvu-chip-red",
  DRY_VALID: "vvu-chip",
  DRY_REJECTED: "vvu-chip vvu-chip-amber",
};

// ── component ────────────────────────────────────────────────────────────

export default function ContractWorkspace() {
  // console
  const [packetText, setPacketText] = useState<string>("");
  const [consoleBusy, setConsoleBusy] = useState<"dry" | "seal" | null>(null);
  const [consoleDry, setConsoleDry] = useState<DryResponse | null>(null);
  const [consoleSeal, setConsoleSeal] = useState<SealResponse | null>(null);
  const [consoleError, setConsoleError] = useState<string | null>(null);

  // golden suite
  const [vectors, setVectors] = useState<GoldenVector[] | null>(null);
  const [suiteRows, setSuiteRows] = useState<SuiteRow[] | null>(null);
  const [suiteBusy, setSuiteBusy] = useState(false);
  const [suiteProgress, setSuiteProgress] = useState<string>("");
  const [sealValidBusy, setSealValidBusy] = useState(false);
  const [sealValidResults, setSealValidResults] = useState<{ id: string; seq?: number; hash?: string; error?: string }[]>([]);

  // verdict log
  const [logEntries, setLogEntries] = useState<LogEntry[] | null>(null);
  const [logCounters, setLogCounters] = useState<{ sealed: number; rejected: number } | null>(null);
  const [logOnline, setLogOnline] = useState<boolean | null>(null);

  const keyRef = useRef<string | null>(null);

  const loadVectors = useCallback(async () => {
    try {
      const res = await fetch("/api/contracts/golden-vectors", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { vectors: GoldenVector[] };
      setVectors(data.vectors);
    } catch {
      setVectors(null);
    }
  }, []);

  const loadLog = useCallback(async () => {
    try {
      const res = await fetch("/api/contracts/log?limit=25", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { entries: LogEntry[]; lifetime_sealed: number; lifetime_rejected: number };
      setLogEntries(data.entries);
      setLogCounters({ sealed: data.lifetime_sealed, rejected: data.lifetime_rejected });
      setLogOnline(true);
    } catch {
      setLogEntries(null);
      setLogOnline(false);
    }
  }, []);

  useEffect(() => {
    void loadVectors();
    void loadLog();
    const iv = setInterval(() => void loadLog(), 8000);
    return () => clearInterval(iv);
  }, [loadVectors, loadLog]);

  // ── console actions ───────────────────────────────────────────────────

  const loadSample = (v: GoldenVector) => {
    setPacketText(JSON.stringify(v.packet, null, 2));
    setConsoleDry(null);
    setConsoleSeal(null);
    setConsoleError(null);
  };

  const parseConsolePacket = (): { ok: true; value: unknown } | { ok: false; message: string } => {
    const trimmed = packetText.trim();
    if (trimmed.length === 0) return { ok: false, message: "console is empty — load a golden vector or paste a packet" };
    try {
      return { ok: true, value: JSON.parse(trimmed) };
    } catch (e) {
      return { ok: false, message: `JSON parse failed: ${e instanceof Error ? e.message : "invalid"}` };
    }
  };

  const runDry = async () => {
    const parsed = parseConsolePacket();
    if (!parsed.ok) {
      setConsoleError(parsed.message);
      setConsoleDry(null);
      setConsoleSeal(null);
      return;
    }
    setConsoleError(null);
    setConsoleSeal(null);
    setConsoleBusy("dry");
    try {
      const res = await fetch("/api/contracts/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packet: parsed.value }),
      });
      const data = (await res.json()) as DryResponse;
      setConsoleDry(data);
    } catch (e) {
      setConsoleError(e instanceof Error ? e.message : "validate call failed");
    } finally {
      setConsoleBusy(null);
    }
  };

  const ensureKey = async (): Promise<string | null> => {
    if (keyRef.current) return keyRef.current;
    const res = await fetch("/api/estate/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reveal" }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { edge_key?: string };
    if (!data.edge_key) return null;
    keyRef.current = data.edge_key;
    return data.edge_key;
  };

  const runSeal = async () => {
    const parsed = parseConsolePacket();
    if (!parsed.ok) {
      setConsoleError(parsed.message);
      setConsoleSeal(null);
      setConsoleDry(null);
      return;
    }
    setConsoleError(null);
    setConsoleDry(null);
    setConsoleBusy("seal");
    try {
      const key = await ensureKey();
      if (!key) throw new Error("could not obtain ingest key");
      const res = await fetch("/api/edge/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-edge-key": key },
        body: JSON.stringify(parsed.value),
      });
      const data = (await res.json()) as SealResponse;
      setConsoleSeal(data);
      void loadLog();
    } catch (e) {
      setConsoleError(e instanceof Error ? e.message : "ingest call failed");
    } finally {
      setConsoleBusy(null);
    }
  };

  // ── golden suite ──────────────────────────────────────────────────────

  const runSuite = async () => {
    if (!vectors || vectors.length === 0) return;
    setSuiteBusy(true);
    setSuiteRows(null);
    setSealValidResults([]);
    const rows: SuiteRow[] = [];
    for (let i = 0; i < vectors.length; i++) {
      const v = vectors[i];
      setSuiteProgress(`RUNNING ${i + 1}/${vectors.length} · ${v.id}`);
      try {
        const res = await fetch("/api/contracts/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ packet: v.packet }),
        });
        const data = (await res.json()) as DryResponse;
        const judged = judgeVector(v, { valid: data.valid, code: data.valid ? null : data.code });
        rows.push({
          id: v.id,
          name: v.name,
          expect: v.expect,
          pass: judged.pass,
          detail: judged.detail,
          issues: data.valid ? [] : data.issues,
        });
      } catch {
        rows.push({ id: v.id, name: v.name, expect: v.expect, pass: false, detail: "validator unreachable", issues: [] });
      }
      setSuiteRows([...rows]);
    }
    setSuiteProgress("");
    setSuiteBusy(false);
    void loadLog();
  };

  const sealValidVectors = async () => {
    if (!vectors) return;
    setSealValidBusy(true);
    setSealValidResults([]);
    try {
      const key = await ensureKey();
      if (!key) throw new Error("could not obtain ingest key");
      const results: { id: string; seq?: number; hash?: string; error?: string }[] = [];
      for (const v of vectors.filter((x) => x.expect === "seal")) {
        try {
          const res = await fetch("/api/edge/ingest", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-edge-key": key },
            body: JSON.stringify(v.packet),
          });
          const data = (await res.json()) as SealResponse;
          if ("status" in data) {
            results.push({ id: v.id, seq: data.seq, hash: data.chain_hash });
          } else {
            results.push({ id: v.id, error: data.error });
          }
        } catch (e) {
          results.push({ id: v.id, error: e instanceof Error ? e.message : "ingest failed" });
        }
        setSealValidResults([...results]);
      }
      void loadLog();
    } catch (e) {
      setSealValidResults([{ id: "-", error: e instanceof Error ? e.message : "seal failed" }]);
    } finally {
      setSealValidBusy(false);
    }
  };

  // ── derived ───────────────────────────────────────────────────────────

  const suiteSummary = useMemo(() => {
    if (!suiteRows) return null;
    const passed = suiteRows.filter((r) => r.pass).length;
    return { passed, total: suiteRows.length, gatePass: passed === suiteRows.length };
  }, [suiteRows]);

  const curlSchema = `curl -s "${typeof window !== "undefined" ? window.location.origin : ""}/api/contracts/edge-event-v1" -o vvu.edge-event.v1.schema.json`;

  return (
    <div className="vvu-scroll max-w-[1200px] mx-auto space-y-6 px-4 py-6 pb-28 md:pb-10">
      {/* header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mono text-[18px] font-semibold tracking-[0.2em] text-[var(--ground-lime)]">
            EDGE DATA CONTRACT
          </h1>
          <div className="vvu-label mt-1">phase 0 gate · the one validation path edge and cloud share</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="vvu-chip vvu-chip-lime">
            <ShieldCheck className="h-3 w-3" />
            RATIFIED {CONTRACT_RATIFIED_AT}
          </span>
          <span className="vvu-chip">{CONTRACT_ID} · v{CONTRACT_VERSION_STRING}</span>
          <span className="vvu-chip">{CONTRACT_PHASE}</span>
        </div>
      </header>

      {/* a) identity + distribution */}
      <section className="vvu-panel p-6">
        <div className="vvu-label mb-3">CONTRACT IDENTITY + SCHEMA DISTRIBUTION</div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
              <div className="vvu-label mb-1.5">HASH-CHAIN FORMULA (SEALED OUTPUT)</div>
              <code className="mono block break-all text-[10.5px] leading-relaxed text-[var(--ground-text)]">
                {CONTRACT_HASH_FORMULA}
              </code>
            </div>
            <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
              <div className="vvu-label mb-1.5">SCHEMA DOCUMENT</div>
              <p className="mono text-[10.5px] leading-relaxed text-[var(--ground-text2)]">
                dialect {CONTRACT_SCHEMA_DIALECT.replace("https://", "")} · nodes pin this document at boot · CI gates run against it
              </p>
              <p className="mono mt-1 break-all text-[10px] text-[var(--ground-dim)]">{CONTRACT_SCHEMA_URI}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                className="vvu-btn h-8 min-h-8 px-2.5 text-[10px]"
                href="/api/contracts/edge-event-v1"
                target="_blank"
                rel="noreferrer"
                data-testid="btn-open-schema"
              >
                <Download className="h-3 w-3" />
                OPEN SCHEMA
              </a>
              <CopyChipButton label="COPY CURL" text={curlSchema} />
              <CopyChipButton label="COPY $ID" text={CONTRACT_SCHEMA_URI} />
            </div>
          </div>
          <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
            <div className="vvu-label mb-2">PHASE 0 EXIT CRITERIA</div>
            <ul className="space-y-1.5">
              {[
                "One schema, one validator: ingest, batch and the dry-run gate share validateEdgeEventV1 — no second path.",
                "Machine-readable distribution: /api/contracts/edge-event-v1 serves JSON Schema 2020-12 built from the enforced registries.",
                "The 12-vector golden suite pins the boundary; a firmware build that fails one vector cannot ship.",
                "Fail-closed holds: GV-06 proves a missing sensor is refused, never synthesized.",
              ].map((t) => (
                <li key={t} className="mono flex gap-2 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-[var(--ground-lime)]" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* b) envelope matrix + kind registry */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="vvu-panel p-6">
          <div className="vvu-label mb-3">ENVELOPE FIELD MATRIX ({ENVELOPE_FIELDS.length} FIELDS · CLOSED)</div>
          <div className="vvu-scroll max-h-96 overflow-auto">
            <table className="mono w-full min-w-[520px] text-[10.5px]">
              <thead>
                <tr className="vvu-label border-b border-[var(--ground-line)] text-left">
                  <th className="py-1.5 pr-3">field</th>
                  <th className="py-1.5 pr-3">type</th>
                  <th className="py-1.5 pr-3">req</th>
                  <th className="py-1.5">constraint</th>
                </tr>
              </thead>
              <tbody>
                {ENVELOPE_FIELDS.map((f) => (
                  <tr key={f.field} className="border-b border-[var(--ground-line)]/60 align-top">
                    <td className="py-2 pr-3 text-[var(--ground-lime)]">{f.field}</td>
                    <td className="py-2 pr-3 text-[var(--ground-text2)]">{f.type}</td>
                    <td className="py-2 pr-3">
                      {f.required ? (
                        <span className="text-[var(--ground-red)]">YES</span>
                      ) : (
                        <span className="text-[var(--ground-dim)]">no</span>
                      )}
                    </td>
                    <td className="py-2 text-[var(--ground-text2)]">{f.constraint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mono mt-3 text-[10px] leading-relaxed text-[var(--ground-dim)]">
            additionalProperties: false — any envelope field outside this matrix is REJECTED_UNKNOWN_FIELD. Allowed set: {ALLOWED_ENVELOPE_FIELDS.join(" · ")}
          </p>
        </div>

        <div className="vvu-panel p-6">
          <div className="vvu-label mb-3">KIND REGISTRY ({KIND_REGISTRY.length} MODALITIES)</div>
          <div className="vvu-scroll max-h-96 space-y-2 overflow-y-auto pr-1">
            {KIND_REGISTRY.map((k) => (
              <div key={k.kind} className="vvu-panel bg-[var(--ground-panel2)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="mono text-[11.5px] font-semibold text-[var(--ground-lime)]">{k.kind}</span>
                  <span className="mono text-[10px] text-[var(--ground-text2)]">
                    requires {k.requires.join(" + ")}
                    {k.unit ? ` · unit ${k.unit}` : ""}
                    {k.valueRange ? ` · range [${k.valueRange[0]}, ${k.valueRange[1]}]` : ""}
                  </span>
                </div>
                <p className="mono mt-1.5 text-[10px] leading-relaxed text-[var(--ground-dim)]">{k.doctrine}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* c) validation console */}
      <section className="vvu-panel p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Braces className="h-4 w-4 text-[var(--ground-lime)]" />
            <span className="vvu-label">VALIDATION CONSOLE</span>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {vectors && (
              <select
                className="mono max-w-full rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] px-2 py-1.5 text-[10.5px] text-[var(--ground-text)] outline-none"
                value=""
                onChange={(e) => {
                  const v = vectors.find((x) => x.id === e.target.value);
                  if (v) loadSample(v);
                }}
                aria-label="Load golden vector sample"
                data-testid="vector-select"
              >
                <option value="" disabled>
                  LOAD GOLDEN VECTOR…
                </option>
                {vectors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} · {v.name}
                  </option>
                ))}
              </select>
            )}
            <button className="vvu-btn h-8 min-h-8 px-3 text-[10px]" onClick={() => void runDry()} disabled={consoleBusy !== null} data-testid="btn-dry-run">
              <Play className="h-3 w-3" />
              {consoleBusy === "dry" ? "VALIDATING…" : "DRY-RUN VALIDATE"}
            </button>
            <button className="vvu-btn h-8 min-h-8 px-3 text-[10px]" onClick={() => void runSeal()} disabled={consoleBusy !== null} data-testid="btn-seal">
              <ShieldCheck className="h-3 w-3" />
              {consoleBusy === "seal" ? "SEALING…" : "SEAL VIA /ingest"}
            </button>
          </div>
        </div>

        <textarea
          className="mono vvu-scroll w-full rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3 text-[11px] leading-relaxed text-[var(--ground-text)] outline-none focus:border-[var(--ground-lime-dim)]"
          rows={9}
          spellCheck={false}
          placeholder='{"node_id": "GQ-STRUANDALE-01", "kind": "acoustic.db", "payload": {"value": 91.8, "calibrated": true}}'
          value={packetText}
          onChange={(e) => setPacketText(e.target.value)}
          data-testid="contract-console-input"
        />

        {consoleError && (
          <div className="vvu-panel mt-3 border-[var(--ground-red)]/40 bg-[var(--ground-panel2)] p-3">
            <div className="mono flex items-center gap-2 text-[11px] text-[var(--ground-red)]">
              <TriangleAlert className="h-3.5 w-3.5" />
              {consoleError}
            </div>
          </div>
        )}

        {consoleDry && (
          <div className="mt-3" data-testid="console-result">
            {consoleDry.valid ? (
              <div className="vvu-panel border-[var(--ground-lime)]/40 bg-[var(--ground-panel2)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="mono text-[11.5px] font-semibold text-[var(--ground-lime)]">CONTRACT PASS</span>
                  <span className="mono text-[10px] text-[var(--ground-dim)]">packet {consoleDry.packet_hash.slice(0, 16)}…</span>
                </div>
                <pre className="mono vvu-scroll mt-2 overflow-x-auto text-[10.5px] leading-relaxed text-[var(--ground-text)]">
                  {JSON.stringify(consoleDry.event, null, 2)}
                </pre>
                {consoleDry.warnings.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {consoleDry.warnings.map((w) => (
                      <span key={w} className="vvu-chip vvu-chip-amber">{w}</span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="vvu-panel border-[var(--ground-red)]/40 bg-[var(--ground-panel2)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="mono text-[11.5px] font-semibold text-[var(--ground-red)]">
                    CONTRACT FAIL · {consoleDry.code} · HTTP {consoleDry.http_status}
                  </span>
                  <span className="mono text-[10px] text-[var(--ground-dim)]">packet {consoleDry.packet_hash.slice(0, 16)}…</span>
                </div>
                <p className="mono mt-1.5 text-[10.5px] text-[var(--ground-text2)]">{consoleDry.reason}</p>
                {consoleDry.issues.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {consoleDry.issues.map((iss, i) => (
                      <div key={`${iss.field}-${i}`} className="mono flex flex-wrap gap-x-3 text-[10.5px]">
                        <span className="text-[var(--ground-lime)]">{iss.field}</span>
                        <span className="text-[var(--ground-red)]">{iss.code}</span>
                        <span className="text-[var(--ground-text2)]">{iss.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {consoleSeal && (
          <div className="mt-3" data-testid="console-seal-result">
            {"status" in consoleSeal ? (
              <div className="vvu-panel border-[var(--ground-lime)]/40 bg-[var(--ground-panel2)] p-3">
                <div className="mono flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold text-[var(--ground-lime)]">SEALED INTO WORM CHAIN</span>
                  <span className="text-[10px] text-[var(--ground-dim)]">{formatJhb(consoleSeal.received_at)}</span>
                </div>
                <div className="mono mt-2 space-y-1 text-[10.5px] text-[var(--ground-text2)]">
                  <div>
                    SEQ <span className="text-[var(--ground-lime)]">{consoleSeal.seq}</span> · PREV {consoleSeal.prev_hash.slice(0, 14)}…
                  </div>
                  <div className="break-all">
                    CHAIN_HASH <span className="vvu-hash">{consoleSeal.chain_hash}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="vvu-panel border-[var(--ground-red)]/40 bg-[var(--ground-panel2)] p-3">
                <div className="mono text-[11.5px] font-semibold text-[var(--ground-red)]">
                  INGEST REJECTED · {consoleSeal.error}
                </div>
                {consoleSeal.reason && <p className="mono mt-1 text-[10.5px] text-[var(--ground-text2)]">{consoleSeal.reason}</p>}
                {(consoleSeal.issues ?? []).map((iss, i) => (
                  <div key={`${iss.field}-${i}`} className="mono mt-1 flex flex-wrap gap-x-3 text-[10.5px]">
                    <span className="text-[var(--ground-lime)]">{iss.field}</span>
                    <span className="text-[var(--ground-red)]">{iss.code}</span>
                    <span className="text-[var(--ground-text2)]">{iss.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <p className="mono mt-3 text-[10px] leading-relaxed text-[var(--ground-dim)]">
          DRY-RUN validates against the contract without touching the ledger (logged as DRY_*). SEAL posts the same
          bytes to /api/edge/ingest with the estate key — a pass here lands in the WORM chain with a chain_hash.
        </p>
      </section>

      {/* d) golden vector suite */}
      <section className="vvu-panel p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-[var(--ground-lime)]" />
            <span className="vvu-label">GOLDEN VECTOR SUITE · {vectors ? `${vectors.length} FIXTURES` : "LOADING"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="vvu-btn h-8 min-h-8 px-3 text-[10px]" onClick={() => void runSuite()} disabled={suiteBusy || !vectors} data-testid="btn-run-suite">
              <Play className="h-3 w-3" />
              {suiteBusy ? suiteProgress || "RUNNING…" : "RUN SUITE"}
            </button>
            <button
              className="vvu-btn h-8 min-h-8 px-3 text-[10px]"
              onClick={() => void sealValidVectors()}
              disabled={sealValidBusy || !vectors}
              data-testid="btn-seal-valid"
            >
              <ShieldCheck className="h-3 w-3" />
              {sealValidBusy ? "SEALING…" : "SEAL VALID VECTORS → CHAIN"}
            </button>
          </div>
        </div>

        {suiteSummary && (
          <div className="mb-3" data-testid="suite-summary">
            {suiteSummary.gatePass ? (
              <span className="vvu-chip vvu-chip-lime">
                <Check className="h-3 w-3" />
                CONTRACT GATE PASS · {suiteSummary.passed}/{suiteSummary.total}
              </span>
            ) : (
              <span className="vvu-chip vvu-chip-red">
                <X className="h-3 w-3" />
                CONTRACT GATE FAIL · {suiteSummary.passed}/{suiteSummary.total} — A FIRMWARE BUILD THAT FAILS ONE VECTOR CANNOT SHIP
              </span>
            )}
          </div>
        )}

        {suiteRows && (
          <div className="vvu-scroll max-h-96 overflow-auto">
            <table className="mono w-full min-w-[680px] text-[10.5px]">
              <thead>
                <tr className="vvu-label border-b border-[var(--ground-line)] text-left">
                  <th className="py-1.5 pr-3">id</th>
                  <th className="py-1.5 pr-3">fixture</th>
                  <th className="py-1.5 pr-3">expect</th>
                  <th className="py-1.5 pr-3">engine verdict</th>
                  <th className="py-1.5">gate</th>
                </tr>
              </thead>
              <tbody data-testid="suite-rows">
                {suiteRows.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--ground-line)]/60 align-top">
                    <td className="py-2 pr-3 text-[var(--ground-lime)]">{r.id}</td>
                    <td className="py-2 pr-3 text-[var(--ground-text2)]">{r.name}</td>
                    <td className="py-2 pr-3">
                      <span className={r.expect === "seal" ? "text-[var(--ground-text2)]" : "text-[var(--ground-amber)]"}>
                        {r.expect.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-[var(--ground-text2)]">{r.detail}</td>
                    <td className="py-2">
                      {r.pass ? (
                        <span className="mono text-[10px] font-semibold text-[var(--ground-lime)]">PASS</span>
                      ) : (
                        <span className="mono text-[10px] font-semibold text-[var(--ground-red)]">FAIL</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {sealValidResults.length > 0 && (
          <div className="mt-3 space-y-1.5" data-testid="seal-valid-results">
            <div className="vvu-label">COMMITTED TO WORM CHAIN</div>
            {sealValidResults.map((r) => (
              <div key={r.id} className="mono flex flex-wrap items-center gap-x-3 text-[10.5px]">
                <span className="text-[var(--ground-lime)]">{r.id}</span>
                {r.seq !== undefined ? (
                  <>
                    <span className="text-[var(--ground-text2)]">SEQ {r.seq}</span>
                    <span className="vvu-hash">{r.hash?.slice(0, 24)}…</span>
                  </>
                ) : (
                  <span className="text-[var(--ground-red)]">{r.error}</span>
                )}
              </div>
            ))}
          </div>
        )}

        <p className="mono mt-3 text-[10px] leading-relaxed text-[var(--ground-dim)]">
          RUN SUITE rehearses all fixtures through the dry-run gate and judges expected-vs-actual codes. SEAL VALID
          VECTORS commits the five seal fixtures — Struandale 91.8 dB, Walmer 415 Hz, the 98.4 LPM collapse, an operator
          note and a patrol GPS fix — into the real ledger.
        </p>
      </section>

      {/* e) verdict log */}
      <section className="vvu-panel p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-[var(--ground-lime)]" />
            <span className="vvu-label">CONTRACT VERDICT LOG · OBSERVABILITY PLANE</span>
          </div>
          {logCounters && (
            <div className="flex gap-2">
              <span className="vvu-chip vvu-chip-lime">{logCounters.sealed} SEALED</span>
              <span className="vvu-chip vvu-chip-red">{logCounters.rejected} REJECTED</span>
            </div>
          )}
        </div>
        {logOnline === false ? (
          <div className="vvu-panel bg-[var(--ground-panel2)] p-4">
            <span className="mono text-[11px] text-[var(--ground-amber)]">LOG OFFLINE</span>
            <p className="mono mt-1.5 text-[10.5px] text-[var(--ground-dim)]">
              /api/contracts/log unreachable — the observability plane is polling every 8 s; no local state is synthesized meanwhile.
            </p>
          </div>
        ) : logEntries && logEntries.length > 0 ? (
          <div className="vvu-scroll max-h-80 overflow-auto">
            <table className="mono w-full min-w-[640px] text-[10.5px]">
              <thead>
                <tr className="vvu-label border-b border-[var(--ground-line)] text-left">
                  <th className="py-1.5 pr-3">time (SAST)</th>
                  <th className="py-1.5 pr-3">verdict</th>
                  <th className="py-1.5 pr-3">codes</th>
                  <th className="py-1.5 pr-3">node / kind</th>
                  <th className="py-1.5">mode</th>
                </tr>
              </thead>
              <tbody data-testid="verdict-log">
                {logEntries.map((e) => (
                  <tr key={e.id} className="border-b border-[var(--ground-line)]/60 align-top">
                    <td className="py-2 pr-3 text-[var(--ground-dim)]">{formatJhb(e.createdAt)}</td>
                    <td className="py-2 pr-3">
                      <span className={VERDICT_CHIP[e.verdict] ?? "vvu-chip"}>{e.verdict}</span>
                    </td>
                    <td className="py-2 pr-3 text-[var(--ground-text2)]">
                      {(e.codes as string[]).join(" · ")}
                    </td>
                    <td className="py-2 pr-3 text-[var(--ground-text2)]">
                      {e.nodeId ?? "-"} {e.kind ? `· ${e.kind}` : ""}
                    </td>
                    <td className="py-2">
                      <span className={e.dryRun ? "text-[var(--ground-dim)]" : "text-[var(--ground-lime)]"}>
                        {e.dryRun ? "DRY-RUN" : "BOUNDARY"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="vvu-panel bg-[var(--ground-panel2)] p-4 text-center">
            <span className="vvu-label">NO VERDICTS YET — RUN THE SUITE OR SEAL A PACKET</span>
          </div>
        )}
      </section>

      {/* f) error taxonomy */}
      <section className="vvu-panel p-6">
        <div className="vvu-label mb-3">ERROR TAXONOMY ({ERROR_CODES.length} CODES · TERMINAL AT THE BOUNDARY)</div>
        <div className="vvu-scroll max-h-96 overflow-auto">
          <table className="mono w-full min-w-[680px] text-[10.5px]">
            <thead>
              <tr className="vvu-label border-b border-[var(--ground-line)] text-left">
                <th className="py-1.5 pr-3">code</th>
                <th className="py-1.5 pr-3">http</th>
                <th className="py-1.5 pr-3">meaning</th>
                <th className="py-1.5">operator action</th>
              </tr>
            </thead>
            <tbody>
              {ERROR_CODES.map((c) => (
                <tr key={c.code} className="border-b border-[var(--ground-line)]/60 align-top">
                  <td className="py-2 pr-3 text-[var(--ground-red)]">{c.code}</td>
                  <td className="py-2 pr-3 text-[var(--ground-amber)]">{c.http}</td>
                  <td className="py-2 pr-3 text-[var(--ground-text2)]">{c.meaning}</td>
                  <td className="py-2 text-[var(--ground-text2)]">{c.operatorAction}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mono mt-3 text-[10px] leading-relaxed text-[var(--ground-dim)]">
          Doctrine: rejections are terminal. A rejected packet is dropped and logged on the node — it is never retried
          into validity, and missing sensors are sealed as explicit absence states, never synthesized.
        </p>
      </section>
    </div>
  );
}
