"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, Flame, EyeOff, AlertTriangle, Lock, KeyRound } from "lucide-react";

import { getJson } from "@/components/estate/command/api";
import { EmptyState, OfflineState, SectionHead } from "@/components/estate/command/bits";
import {
  coerceAuditInfo,
  fmtTime,
  shortHash,
  type AuditInfo,
} from "@/components/estate/command/types";

// ── Static compliance matrix (grounded doctrine content) ─────────────────────

type Status = "IMPLEMENTED" | "PARTIAL";

interface MatrixRow {
  standard: string;
  control: string;
  how: string;
  status: Status;
}

const MATRIX: MatrixRow[] = [
  {
    standard: "POPIA Act 4 of 2013",
    control: "Purpose limitation",
    how: "Raw GPS events sealed with an explicit purpose tag; downstream use restricted to declared purpose",
    status: "IMPLEMENTED",
  },
  {
    standard: "POPIA Act 4 of 2013",
    control: "Minimisation",
    how: "SENSOR_ABSENT states are sealed over synthesis — no interpolated or enriched personal data",
    status: "IMPLEMENTED",
  },
  {
    standard: "POPIA Act 4 of 2013",
    control: "Operator / processor split",
    how: "Client owns the data; VVU processes strictly on documented instruction as operator",
    status: "IMPLEMENTED",
  },
  {
    standard: "POPIA Act 4 of 2013",
    control: "Breach evidence",
    how: "WORM audit receipts bound to terminal chain hash — tampering provable, cadence monthly",
    status: "PARTIAL",
  },
  {
    standard: "ISO/IEC 27037",
    control: "Identification of digital evidence",
    how: "Node registry + node_id stamped on every sealed event; chain seq identifies each artifact",
    status: "IMPLEMENTED",
  },
  {
    standard: "ISO/IEC 27037",
    control: "Collection",
    how: "Fail-closed ingest API validates payloads and rejects missing sensors instead of synthesizing",
    status: "IMPLEMENTED",
  },
  {
    standard: "ISO/IEC 27037",
    control: "Acquisition",
    how: "TPM 2.0 (OPTIGA / PKCS#11) signed chain links; canonical JSON SHA-256 hashing",
    status: "IMPLEMENTED",
  },
  {
    standard: "ISO/IEC 27037",
    control: "Preservation",
    how: "Hash-chained WORM storage + deterministic audit export bound to genesis and terminal hashes",
    status: "IMPLEMENTED",
  },
];

const GATES: { icon: typeof Flame; head: string; body: string }[] = [
  {
    icon: Flame,
    head: "FIRE NEVER EMITS PROVEN",
    body: "The epistemic ceiling is VERIFIED. Absolute proof claims are structurally impossible — verdicts max out at SUPPORTED/VERIFIED with confidence < 100%.",
  },
  {
    icon: EyeOff,
    head: "ORACLE BOUNDARY",
    body: "External oracle claims (vendor datasheets, third-party feeds) require sealed linkage before they may influence verdicts. Unlinked inputs stay outside the chain.",
  },
  {
    icon: AlertTriangle,
    head: "STRONG = SUSPICIOUS",
    body: "Single-source, high-confidence signals trigger a review instead of auto-acceptance — confident outliers are treated as suspect until corroborated.",
  },
  {
    icon: Lock,
    head: "FAIL-CLOSED",
    body: "Missing sensors seal as SENSOR_ABSENT. No interpolation, no backfill, no synthetic values — absence is data.",
  },
];

function statusChip(status: Status) {
  return status === "IMPLEMENTED" ? (
    <span className="vvu-chip vvu-chip-lime">IMPLEMENTED</span>
  ) : (
    <span className="vvu-chip vvu-chip-amber">PARTIAL</span>
  );
}

export default function TrustWorkspace() {
  const [audit, setAudit] = useState<AuditInfo | null>(null);
  const [auditOffline, setAuditOffline] = useState(false);

  // Audit receipt — fetched once per mount.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const data = await getJson<unknown>("/api/evidence/audit");
      if (!alive) return;
      if (data === null) {
        setAuditOffline(true);
        setAudit(null);
        return;
      }
      setAuditOffline(false);
      setAudit(coerceAuditInfo(data));
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-6 pb-28 md:pb-10 space-y-6">
      <SectionHead
        label="TRUST & GOVERNANCE"
        title="COMPLIANCE, DOCTRINE GATES, AUDIT"
        chips={
          <>
            <span className="vvu-chip">POPIA ACT 4 OF 2013</span>
            <span className="vvu-chip">ISO/IEC 27037</span>
            <span className="vvu-chip vvu-chip-lime">FAIL-CLOSED BY CONSTRUCTION</span>
          </>
        }
      />

      {/* 1 — COMPLIANCE MATRIX */}
      <section className="vvu-panel p-4" aria-label="Compliance matrix">
        <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
          COMPLIANCE MATRIX — CONTROL MAPPING
        </div>
        <div className="max-h-[460px] overflow-y-auto vvu-scroll">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-[var(--ground-panel)]">
              <tr>
                {["STANDARD", "CONTROL", "HOW VVU SATISFIES", "STATUS"].map((h) => (
                  <th key={h} className="vvu-label pb-2 pr-3 text-left">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX.map((row) => (
                <tr key={`${row.standard}-${row.control}`} className="border-t border-[var(--ground-line)] align-top">
                  <td className="mono whitespace-nowrap py-2 pr-3 text-[10.5px] text-[var(--ground-cyan)]">
                    {row.standard}
                  </td>
                  <td className="mono py-2 pr-3 text-[11px] font-semibold text-[var(--ground-text)]">{row.control}</td>
                  <td className="mono py-2 pr-3 text-[11px] leading-relaxed text-[var(--ground-text2)]">{row.how}</td>
                  <td className="py-2">{statusChip(row.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2 — DOCTRINE GATES */}
      <section aria-label="Doctrine gates">
        <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
          DOCTRINE GATES — NON-NEGOTIABLE ENGINE CONSTRAINTS
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {GATES.map((g) => (
            <div key={g.head} className="vvu-panel p-4">
              <div className="flex items-center gap-2">
                <g.icon className="h-4 w-4 shrink-0" style={{ color: "var(--ground-lime)" }} />
                <span className="mono text-[11px] font-semibold tracking-[0.1em] text-[var(--ground-text)]">
                  {g.head}
                </span>
              </div>
              <p className="mono mt-2 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">{g.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3 — AUDIT & RECEIPTS */}
      <section className="vvu-panel p-4" aria-label="Audit and receipts">
        <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
          AUDIT & RECEIPTS — WORM EXPORT
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="vvu-btn vvu-btn-primary" href="/api/evidence/audit/certificate" target="_blank" rel="noreferrer">
            <ExternalLink className="h-3.5 w-3.5" />
            OPEN CERTIFICATE
          </a>
          <a className="vvu-btn" href="/api/evidence/audit?download=1">
            <Download className="h-3.5 w-3.5" />
            DOWNLOAD AUDIT BUNDLE
          </a>
        </div>
        <div className="mt-3">
          {auditOffline ? (
            <OfflineState what="audit receipt endpoint" hint="/api/evidence/audit unreachable — receipt shown once backend responds" />
          ) : audit === null ? (
            <EmptyState
              title="NO AUDIT RECEIPT YET"
              hint="the receipt appears once the audit bundle has been generated against the current chain"
            />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2.5">
                <div className="vvu-label">AUDIT ID</div>
                <div className="vvu-hash mt-1">{shortHash(audit.audit_id, 16)}</div>
              </div>
              <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2.5">
                <div className="vvu-label">GENERATED AT</div>
                <div className="mono mt-1 text-[10.5px] text-[var(--ground-text2)]">{fmtTime(audit.generated_at)}</div>
              </div>
              <div className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2.5">
                <div className="vvu-label">INTEGRITY VERDICT</div>
                <div className="mt-1">
                  <span
                    className={
                      audit.integrity_verdict === "VERIFIED_UNBROKEN"
                        ? "vvu-chip vvu-chip-lime"
                        : audit.integrity_verdict === "TAMPER_DETECTED"
                          ? "vvu-chip vvu-chip-red"
                          : "vvu-chip vvu-chip-amber"
                    }
                  >
                    {audit.integrity_verdict ?? "UNKNOWN"}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4 — KEY GOVERNANCE */}
      <section className="vvu-panel p-4" aria-label="Key governance">
        <div className="vvu-label mb-3" style={{ color: "var(--ground-lime-dim)" }}>
          KEY GOVERNANCE — EDGE_INGEST_KEY
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <KeyRound className="h-4 w-4 shrink-0" style={{ color: "var(--ground-amber)" }} />
          <button
            className="vvu-btn"
            onClick={() => {
              window.location.hash = "#/fieldkit";
            }}
          >
            OPEN FIELDKIT — ROTATE EDGE_INGEST_KEY
          </button>
        </div>
        <p className="mono mt-3 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">
          key reveal and rotation are operator actions performed in FIELDKIT. Both actions are logged into workflow
          remediation notes (author + timestamp) — there is no unlogged key ceremony. Nodes authenticate ingest with
          EDGE_INGEST_KEY; a rotated key invalidates prior keys at the edge daemon within one watchdog cycle.
        </p>
      </section>
    </div>
  );
}
