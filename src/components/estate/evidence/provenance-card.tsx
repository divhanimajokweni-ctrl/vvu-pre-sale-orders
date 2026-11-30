"use client";

import { useMemo, useState } from "react";
import {
  Award,
  FileDown,
  Link2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

import { SectionCard } from "./section-card";
import { ApiError, postJson, shortHash, sourceChipClass, zaTime } from "./api";
import type { EdgeEvent, VerifyResponse } from "./types";

export function ProvenanceCard({ events }: { events: EdgeEvent[] }) {
  const [verifying, setVerifying] = useState(false);
  const [verify, setVerify] = useState<VerifyResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const latest = useMemo(
    () => [...events].sort((a, b) => b.seq - a.seq).slice(0, 12),
    [events]
  );

  async function runVerify() {
    setVerifyError(null);
    setVerifying(true);
    try {
      const res = await postJson<VerifyResponse>("/api/edge/verify", {});
      setVerify(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setVerifyError(err.reason ? `${err.code} — ${err.reason}` : err.code);
      } else {
        setVerifyError("NETWORK_UNREACHABLE — verifier offline");
      }
    } finally {
      setVerifying(false);
    }
  }

  return (
    <SectionCard
      num="04"
      title="PROVENANCE"
      aside={
        <span className="vvu-chip">
          SHA-256 CHAIN · PREV → NEXT · TAMPER-EVIDENT
        </span>
      }
    >
      {/* ---------------- provenance grid ---------------- */}
      {latest.length === 0 ? (
        <p className="mono text-[11px] text-[var(--ground-dim)]">
          NO SEALED EVENTS YET — PROVENANCE CARDS APPEAR AFTER THE FIRST SEAL
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {latest.map((ev) => (
            <article
              key={ev.seq}
              className="flex flex-col gap-2 rounded-lg border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="vvu-chip vvu-chip-lime">SEQ {ev.seq}</span>
                <span className="mono text-[11px] text-[var(--ground-text)]">
                  {ev.nodeId}
                </span>
                <span className="vvu-chip ml-auto">{ev.kind}</span>
              </div>

              <span className={sourceChipClass(ev.source)}>
                {ev.source || "UNKNOWN"}
              </span>

              <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap break-all rounded-md border border-[var(--ground-line)] bg-[var(--ground-panel)] p-2 text-[10px] leading-relaxed text-[var(--ground-text2)] vvu-scroll">
                {JSON.stringify(ev.payload ?? {}, null, 2)}
              </pre>

              <div className="grid gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="vvu-label shrink-0">SAMPLED</span>
                  <span className="mono truncate text-[10px] text-[var(--ground-text2)]">
                    {zaTime(ev.sampledAt)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="vvu-label shrink-0">RECEIVED</span>
                  <span className="mono truncate text-[10px] text-[var(--ground-text2)]">
                    {zaTime(ev.receivedAt)}
                  </span>
                </div>
              </div>

              <div
                className="flex flex-wrap items-center gap-1.5 border-t border-[var(--ground-line)] pt-2"
                title={`prev ${ev.prevHash} → chain ${ev.chainHash}`}
              >
                <Link2 className="h-3 w-3 shrink-0 text-[var(--ground-dim)]" />
                <span className="vvu-hash">{shortHash(ev.prevHash, 10)}</span>
                <span className="mono text-[10px] text-[var(--ground-dim)]">→</span>
                <span className="vvu-hash text-[var(--ground-lime-dim)]">
                  {shortHash(ev.chainHash, 10)}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* ---------------- chain verification ---------------- */}
      <div className="mt-5 border-t border-[var(--ground-line)] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="vvu-btn vvu-btn-primary"
            onClick={() => void runVerify()}
            disabled={verifying}
          >
            {verifying ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            VERIFY ENTIRE CHAIN
          </button>
          <a
            className="vvu-btn max-w-full whitespace-normal"
            href="/api/evidence/audit?download=1"
            download="vvu-audit-bundle.json"
          >
            <FileDown className="h-3.5 w-3.5" />
            DOWNLOAD AUDIT BUNDLE (VVU-AUDIT-RECEIPT-V1)
          </a>
          <a
            className="vvu-btn"
            href="/api/evidence/audit/certificate"
            target="_blank"
            rel="noreferrer"
          >
            <Award className="h-3.5 w-3.5" />
            OPEN PRINTABLE CERTIFICATE
          </a>
          {verifyError ? (
            <span className="vvu-chip vvu-chip-red">{verifyError}</span>
          ) : null}
        </div>

        {verify ? (
          <div
            className={`mt-3 rounded-lg border p-4 ${
              verify.verdict === "VERIFIED_UNBROKEN"
                ? "border-[rgba(200,255,0,0.4)] bg-[rgba(200,255,0,0.04)]"
                : verify.verdict === "TAMPER_DETECTED"
                  ? "border-[rgba(248,113,113,0.45)] bg-[rgba(248,113,113,0.05)]"
                  : "border-[var(--ground-line2)] bg-[var(--ground-panel2)]"
            }`}
            role="status"
            aria-label={`chain verification ${verify.verdict}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {verify.verdict === "VERIFIED_UNBROKEN" ? (
                <>
                  <span className="vvu-chip vvu-chip-lime">VERIFIED_UNBROKEN</span>
                  <ShieldCheck className="h-4 w-4 text-[var(--ground-lime)]" />
                </>
              ) : verify.verdict === "TAMPER_DETECTED" ? (
                <>
                  <span className="vvu-chip vvu-chip-red">TAMPER_DETECTED</span>
                  <ShieldAlert className="h-4 w-4 text-[var(--ground-red)]" />
                </>
              ) : (
                <span className="vvu-chip">EMPTY</span>
              )}
              <span className="mono text-[10.5px] text-[var(--ground-text2)]">
                {verify.event_count} EVENTS · CHECKED {zaTime(verify.checked_at)}
              </span>
            </div>

            {verify.verdict === "VERIFIED_UNBROKEN" ? (
              <p className="mono mt-2 text-[11.5px] leading-relaxed text-[var(--ground-text2)]">
                Every SHA-256 link recomputed from genesis — tamper-evident.
                Genesis {shortHash(verify.genesis_hash, 12)} → terminal{" "}
                {shortHash(verify.terminal_chain_hash, 12)}
              </p>
            ) : null}

            {verify.verdict === "TAMPER_DETECTED" ? (
              <div className="mt-2 space-y-2">
                <p className="mono text-[11.5px] leading-relaxed text-[var(--ground-red)]">
                  Chain integrity failure — recomputation diverged from the sealed
                  record.
                </p>
                {verify.tampered_seq !== null ? (
                  <div className="flex items-center gap-2">
                    <span className="vvu-chip vvu-chip-red">
                      TAMPERED SEQ {verify.tampered_seq}
                    </span>
                  </div>
                ) : null}
                {verify.first_invalid ? (
                  <div className="grid gap-2 rounded-md border border-[rgba(248,113,113,0.35)] bg-[var(--ground-panel)] p-3 sm:grid-cols-2">
                    <div>
                      <div className="vvu-label mb-1">EXPECTED</div>
                      <div className="vvu-hash">{verify.first_invalid.expected}</div>
                    </div>
                    <div>
                      <div className="vvu-label mb-1">ACTUAL</div>
                      <div className="vvu-hash text-[var(--ground-red)]">
                        {verify.first_invalid.actual}
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <div className="vvu-label mb-1">FIRST INVALID SEQ</div>
                      <div className="mono text-[11px] text-[var(--ground-text)]">
                        #{verify.first_invalid.seq}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {verify.verdict === "EMPTY" ? (
              <p className="mono mt-2 text-[11.5px] text-[var(--ground-dim)]">
                Ledger awaiting genesis — no events sealed yet.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}

export default ProvenanceCard;
