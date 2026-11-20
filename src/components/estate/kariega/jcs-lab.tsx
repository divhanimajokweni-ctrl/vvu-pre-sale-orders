"use client";

/**
 * RFC 8785 lab — step 4 of the acceptance pipeline, live.
 *
 * Two edge nodes capture the SAME logical event but insert keys in different
 * orders (different firmware builds, different code paths). Naive
 * JSON.stringify() hashes DIVERGE — the chain breaks. RFC 8785 (JCS)
 * canonicalization produces identical bytes on both nodes — one hash, a
 * verifiable chain.
 *
 * JCS core implemented here: recursive key sort in UTF-16 code-unit order,
 * no whitespace, ES6 number serialization, minimal JSON string escaping —
 * per RFC 8785 §3.2.2.3. Event shape mirrors the vision.detection v1.1 plan:
 * confidence lives in payload (envelope whitelist — golden vector GV-12).
 */

import { useMemo, useState } from "react";
import { Braces, Copy, Check, X } from "lucide-react";

import { sha256Hex } from "./crypto";
import { copyText } from "./clipboard";

const LIME = "var(--ground-lime)";
const RED = "var(--ground-red)";

const LABELS = ["person", "vehicle", "fence_line"] as const;

/** RFC 8785 canonicalization (JSON Canonicalization Scheme). */
function jcs(v: unknown): string {
  if (v === null) return "null";
  const t = typeof v;
  if (t === "boolean") return v ? "true" : "false";
  if (t === "number") {
    const n = v as number;
    if (!isFinite(n)) return "null";
    if (Object.is(n, -0)) return "0";
    return String(n); // ES6 number::toString — exactly what RFC 8785 specifies
  }
  if (t === "string") return JSON.stringify(v as string);
  if (Array.isArray(v)) return `[${v.map((x) => jcs(x)).join(",")}]`;
  const rec = v as Record<string, unknown>;
  const keys = Object.keys(rec).sort(); // UTF-16 code-unit order per RFC 8785
  return `{${keys.map((k) => `${JSON.stringify(k)}:${jcs(rec[k])}`).join(",")}}`;
}

function pick(obj: Record<string, unknown>, order: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of order) {
    out[k] = obj[k];
  }
  return out;
}

export function JcsLab() {
  const [label, setLabel] = useState<(typeof LABELS)[number]>("person");
  const [confidence, setConfidence] = useState(0.97);
  const [copied, setCopied] = useState(false);

  const nodeA = useMemo(() => {
    return {
      nodeId: "JETSON-ORIN-07",
      kind: "vision.detection",
      seq: 147832,
      sampledAt: "2026-03-14T09:42:17.482Z",
      payload: {
        label,
        confidence,
        bbox: [612, 380, 940, 720],
        frameDigest: "b7e2…c41a",
      },
    } as Record<string, unknown>;
  }, [label, confidence]);

  const nodeB = useMemo(() => {
    return {
      sampledAt: "2026-03-14T09:42:17.482Z",
      seq: 147832,
      payload: {
        frameDigest: "b7e2…c41a",
        bbox: [612, 380, 940, 720],
        confidence,
        label,
      },
      nodeId: "JETSON-ORIN-07",
      kind: "vision.detection",
    } as Record<string, unknown>;
  }, [label, confidence]);

  const a = useMemo(() => pick(nodeA, ["nodeId", "kind", "seq", "sampledAt", "payload"]), [nodeA]);
  const b = useMemo(() => pick(nodeB, ["sampledAt", "seq", "payload", "nodeId", "kind"]), [nodeB]);

  const hashA = useMemo(() => sha256Hex(JSON.stringify(a)), [a]);
  const hashB = useMemo(() => sha256Hex(JSON.stringify(b)), [b]);
  const jcsBytes = useMemo(() => jcs(a), [a]);
  const jcsHashA = useMemo(() => sha256Hex(jcsBytes), [jcsBytes]);
  const jcsHashB = useMemo(() => sha256Hex(jcs(b)), [b]);

  const stringifyMatch = hashA === hashB;
  const jcsMatch = jcsHashA === jcsHashB;

  const copyCanonical = async () => {
    const ok = await copyText(jcsBytes);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <section className="vvu-panel p-4" aria-label="RFC 8785 canonicalization lab" data-testid="jcs-lab">
      <div className="flex flex-wrap items-center gap-2">
        <Braces className="h-3.5 w-3.5" style={{ color: LIME }} />
        <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
          RFC 8785 LAB — ONE EVENT, TWO NODES, TWO KEY ORDERS
        </span>
        <span className="vvu-chip ml-auto">SAME LOGICAL EVENT · GV-12 SHAPE</span>
      </div>

      {/* event controls */}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
          <div className="vvu-label mb-2">DETECTED CLASS (PAYLOAD.LABEL)</div>
          <div className="flex flex-wrap gap-2">
            {LABELS.map((l) => (
              <button
                key={l}
                className={`vvu-btn min-h-[36px] ${l === label ? "vvu-btn-primary" : ""}`}
                onClick={() => setLabel(l)}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="vvu-label">PAYLOAD.CONFIDENCE</span>
            <span className="mono text-[12px] font-semibold" style={{ color: LIME }}>{confidence.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={0.99}
            step={0.01}
            value={confidence}
            onChange={(e) => setConfidence(Number(e.target.value))}
            className="mt-3 w-full accent-[var(--ground-lime)]"
            aria-label="Detection confidence"
          />
          <div className="mono mt-1 text-[9px] text-[var(--ground-dim)]">confidence in payload — never in the envelope</div>
        </div>
      </div>

      {/* variant outputs */}
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        {[
          { name: "NODE A — fw 8.1 ingest order", obj: a, hash: hashA },
          { name: "NODE B — fw 8.3 ingest order", obj: b, hash: hashB },
        ].map((row) => (
          <div key={row.name} className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
            <div className="vvu-label mb-1">{row.name}</div>
            <pre className="vvu-scroll max-h-44 overflow-auto whitespace-pre text-[10px] leading-relaxed text-[var(--ground-text2)]">
              {JSON.stringify(row.obj, null, 2)}
            </pre>
            <div className="mt-2 border-t border-[var(--ground-line)] pt-2">
              <div className="mono text-[9px] text-[var(--ground-dim)]">sha256(JSON.stringify(event))</div>
              <div className="vvu-hash" data-testid={row.name.startsWith("NODE A") ? "jcs-hash-a" : "jcs-hash-b"}>
                {row.hash}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* stringify verdict */}
      <div
        className="mt-3 flex flex-wrap items-center gap-2 rounded border p-3"
        style={{
          borderColor: stringifyMatch ? "rgba(200,255,0,0.35)" : "rgba(248,113,113,0.4)",
          background: stringifyMatch ? "rgba(200,255,0,0.06)" : "rgba(248,113,113,0.06)",
        }}
        data-testid="jcs-verdict"
      >
        {stringifyMatch ? (
          <Check className="h-4 w-4" style={{ color: LIME }} />
        ) : (
          <X className="h-4 w-4" style={{ color: RED }} />
        )}
        <div className="mono text-[10.5px] leading-relaxed" style={{ color: stringifyMatch ? LIME : RED }}>
          {stringifyMatch
            ? "HASH MATCH — insertion orders happened to agree on this engine"
            : "HASH MISMATCH — same event, different key order, different hash. WORM chain broken. Evidence inadmissible."}
        </div>
        <span className="vvu-chip vvu-chip-red ml-auto">JSON.STRINGIFY() — FORBIDDEN FOR HASHING</span>
      </div>

      {/* canonical bytes */}
      <div className="mt-3 rounded border border-[rgba(200,255,0,0.35)] bg-[rgba(200,255,0,0.06)] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
            RFC 8785 CANONICAL BYTES — IDENTICAL ON BOTH NODES
          </span>
          <button className="vvu-btn vvu-btn-primary ml-auto min-h-[32px] px-3 text-[10px]" onClick={copyCanonical}>
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? "COPIED" : "COPY"}
          </button>
        </div>
        <pre className="vvu-scroll mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-all text-[10px] leading-relaxed text-[var(--ground-lime-dim)]">
          {jcsBytes}
        </pre>
        <div className="mt-2 grid grid-cols-1 gap-2 border-t border-[rgba(200,255,0,0.25)] pt-2 sm:grid-cols-2">
          <div>
            <div className="mono text-[9px] text-[var(--ground-dim)]">sha256(jcs(node A))</div>
            <div className="vvu-hash" data-testid="jcs-canonical-hash">{jcsHashA}</div>
          </div>
          <div>
            <div className="mono text-[9px] text-[var(--ground-dim)]">sha256(jcs(node B))</div>
            <div className="vvu-hash">{jcsHashB}</div>
          </div>
        </div>
        <div className="mono mt-2 flex flex-wrap items-center gap-2 text-[10.5px]" style={{ color: jcsMatch ? LIME : RED }}>
          {jcsMatch ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
          {jcsMatch
            ? "HASH MATCH — canonical bytes identical on any hardware, OS, engine version. Third-party verifiable."
            : "CANONICALIZATION FAULT — must never happen; JCS is deterministic by construction"}
          <span className="vvu-chip vvu-chip-lime ml-auto">RFC 8785 — THE ONLY SERIALIZATION FOR HASHING</span>
        </div>
      </div>

      <div className="mono mt-3 text-[9.5px] leading-relaxed text-[var(--ground-dim)]">
        canonicalization rules applied: recursive key sort (UTF-16 code-unit order) · no whitespace · ES6 number
        serialization · minimal JSON escaping — RFC 8785 §3.2.2.3
      </div>
    </section>
  );
}
