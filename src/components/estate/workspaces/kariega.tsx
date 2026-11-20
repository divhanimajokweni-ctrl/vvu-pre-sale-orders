"use client";

/**
 * #/kariega — KARIEGA VALUE TRANSFER workspace.
 *
 * The Epistemic Runtime → Kariega transfer map: which mechanisms add value
 * to the investor memo and the dispatch architecture, where each lands, and
 * what stays out. Content is rendered from src/lib/estate/kariega.ts —
 * the strategy surface cannot drift from the registry because it IS the
 * registry.
 *
 * Tabs: MAP (verdict + transfers + exclusions) · N-IND (participation ratio
 * lab) · LEDGER (11-step pipeline + MMR lab + RFC 8785 lab) · DOCTRINE
 * (fail-closed matrix + three-layer separation) · MEMO (replay certificate
 * spec + the verbatim one-paragraph addition).
 *
 * UI contract: strict CSS grid, mobile-first, fit-to-screen — every panel
 * stacks to a single column below sm and the tab bar is an equal 5-column
 * grid at every breakpoint. No horizontal overflow anywhere.
 */

import { useState } from "react";
import {
  Blocks,
  Check,
  Copy,
  FileSignature,
  Layers,
  Quote,
  Shield,
  Sigma,
} from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SectionHead } from "@/components/estate/command/bits";
import { NIndLab } from "@/components/estate/kariega/n-ind-lab";
import { MmrLab } from "@/components/estate/kariega/mmr-lab";
import { JcsLab } from "@/components/estate/kariega/jcs-lab";
import { copyText } from "@/components/estate/kariega/clipboard";
import {
  ELEVEN_STEPS,
  EXCLUSIONS,
  FAILCLOSED_ASYMMETRY,
  FAILCLOSED_FOOTNOTE,
  FAILURE_MODES,
  KARIEGA_STATS,
  LAYERS,
  LAYERS_WHY,
  MEMO_PARAGRAPH,
  MEMO_PLACEMENT,
  NIND_FORMULA,
  NIND_INVESTOR_LANGUAGE,
  NIND_THRESHOLDS,
  NIND_VERTICALS,
  NIND_WHAT,
  REPLAY_APPLICATION,
  REPLAY_CERT_FIELDS,
  RFC8785_SENTENCE,
  RFC8785_WHY,
  TRANSFERS,
  type StepStatus,
} from "@/lib/estate/kariega";

const TAB_CLASS =
  "mono flex min-h-[44px] flex-col items-center justify-center gap-1 rounded border border-transparent px-1 py-2 text-[9px] uppercase tracking-[0.14em] text-[var(--ground-text2)] data-[state=active]:border-[rgba(200,255,0,0.4)] data-[state=active]:bg-[rgba(200,255,0,0.12)] data-[state=active]:text-[var(--ground-lime)] sm:flex-row sm:gap-2 sm:text-[10.5px]";

const TONE_CLASS: Record<string, string> = {
  lime: "vvu-chip vvu-chip-lime",
  amber: "vvu-chip vvu-chip-amber",
  cyan: "vvu-chip vvu-chip-cyan",
};

const STATUS_CHIP: Record<StepStatus, string> = {
  NEW: "vvu-chip vvu-chip-lime",
  UPGRADE: "vvu-chip vvu-chip-cyan",
  HELD: "vvu-chip",
};

function CopyMemoButton() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const ok = await copyText(MEMO_PARAGRAPH);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };
  return (
    <button className="vvu-btn vvu-btn-primary min-h-[36px]" onClick={copy} data-testid="memo-copy">
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "COPIED TO CLIPBOARD" : "COPY MEMO PARAGRAPH"}
    </button>
  );
}

export default function KariegaWorkspace() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 pb-28 md:pb-10">
      <SectionHead
        label="KARIEGA TRANSFER"
        title="EPISTEMIC RUNTIME → KARIEGA"
        chips={
          <>
            <span className="vvu-chip vvu-chip-cyan">SOURCE — EPISTEMIC RUNTIME SPEC ×3</span>
            <span className="vvu-chip vvu-chip-amber">STRATEGY — NOT EVIDENCE</span>
          </>
        }
      />

      <Tabs defaultValue="map">
        {/* STRICT GRID: equal 5-column tab bar at every breakpoint */}
        <TabsList className="mt-4 grid h-auto w-full grid-cols-5 gap-1 rounded-md border border-[var(--ground-line)] bg-[var(--ground-panel)] p-1">
          <TabsTrigger value="map" className={TAB_CLASS}>
            <Layers className="h-4 w-4 shrink-0" />
            MAP
          </TabsTrigger>
          <TabsTrigger value="nind" className={TAB_CLASS}>
            <Sigma className="h-4 w-4 shrink-0" />
            N-IND
          </TabsTrigger>
          <TabsTrigger value="ledger" className={TAB_CLASS}>
            <Blocks className="h-4 w-4 shrink-0" />
            LEDGER
          </TabsTrigger>
          <TabsTrigger value="doctrine" className={TAB_CLASS}>
            <Shield className="h-4 w-4 shrink-0" />
            DOCTRINE
          </TabsTrigger>
          <TabsTrigger value="memo" className={TAB_CLASS}>
            <FileSignature className="h-4 w-4 shrink-0" />
            MEMO
          </TabsTrigger>
        </TabsList>

        {/* ── MAP ─────────────────────────────────────────────────────────── */}
        <TabsContent value="map" className="space-y-4 pt-4">
          {/* headline stats — strict grid */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {KARIEGA_STATS.map((s) => (
              <div key={s.label} className="vvu-panel p-3">
                <div className="vvu-label">{s.label}</div>
                <div className="mono mt-1.5 truncate text-[19px] font-semibold leading-none" style={{ color: "var(--ground-lime)" }}>
                  {s.value}
                </div>
                <div className="mono mt-1.5 text-[9.5px] leading-snug text-[var(--ground-dim)]">{s.sub}</div>
              </div>
            ))}
          </div>

          {/* investor framing */}
          <div className="rounded border border-[rgba(200,255,0,0.35)] bg-[rgba(200,255,0,0.06)] p-4">
            <div className="flex items-center gap-2">
              <Quote className="h-3.5 w-3.5" style={{ color: "var(--ground-lime)" }} />
              <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                INVESTOR FRAMING — THE DISPATCH ENGINE QUESTION
              </span>
            </div>
            <p className="mono mt-2 text-[11px] leading-relaxed text-[var(--ground-text)]">
              &ldquo;Kariega&rsquo;s dispatch engine doesn&rsquo;t ask <span style={{ color: "var(--ground-lime)" }}>&lsquo;did two sensors fire?&rsquo;</span> It
              asks <span style={{ color: "var(--ground-lime)" }}>&lsquo;how many independent physical sources does this evidence represent?&rsquo;</span> The
              answer is a continuous number, not a boolean. This is the mathematical difference between a
              leak-detection alarm and a water-balance intelligence platform.&rdquo;
            </p>
          </div>

          {/* six transfer cards — strict grid, 1 → 2 → 3 columns */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {TRANSFERS.map((t) => (
              <article key={t.id} className="vvu-panel flex flex-col p-4" data-testid={`transfer-${t.id}`}>
                <div className="flex items-center gap-2">
                  <span
                    className="mono text-[18px] font-semibold leading-none"
                    style={{ color: "var(--ground-lime-dim)" }}
                  >
                    {t.n}
                  </span>
                  <span className={TONE_CLASS[t.chipTone] + " ml-auto"}>{t.chip}</span>
                </div>
                <h3 className="mono mt-2 text-[12.5px] font-semibold tracking-[0.06em] text-[var(--ground-text)]">
                  {t.title}
                </h3>
                <div className="mono mt-0.5 text-[10px] uppercase tracking-[0.08em] text-[var(--ground-cyan)]">
                  {t.tagline}
                </div>
                <p className="mono mt-2 flex-1 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">{t.body}</p>
                <div className="mt-3 border-t border-[var(--ground-line)] pt-2">
                  <div className="vvu-label mb-1">WHERE IT GOES IN THE MEMO</div>
                  <div className="mono text-[10px] leading-relaxed text-[var(--ground-amber)]">{t.memoTarget}</div>
                </div>
              </article>
            ))}
          </div>

          {/* exclusions */}
          <section className="vvu-panel p-4" aria-label="Excluded VVU components">
            <div className="flex flex-wrap items-center gap-2">
              <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                WHAT DOES NOT TRANSFER — LEFT OUT DELIBERATELY
              </span>
              <span className="vvu-chip ml-auto">{EXCLUSIONS.length} EXCLUSIONS</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
              {EXCLUSIONS.map((x) => (
                <div key={x.component} className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
                  <div className="mono text-[11px] font-semibold text-[var(--ground-text)]">{x.component}</div>
                  <div className="mono mt-1 text-[10px] leading-relaxed text-[var(--ground-text2)]">{x.why}</div>
                </div>
              ))}
            </div>
            <div className="mono mt-3 text-[9.5px] text-[var(--ground-dim)]">
              everything else in the three documents is either already in the Kariega memo or VVU-specific noise —
              compressed to one paragraph on the MEMO tab
            </div>
          </section>
        </TabsContent>

        {/* ── N-IND ───────────────────────────────────────────────────────── */}
        <TabsContent value="nind" className="space-y-4 pt-4">
          <section className="vvu-panel p-4">
            <div className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
              THE NOVELTY EDGE
            </div>
            <p className="mono mt-2 text-[11px] leading-relaxed text-[var(--ground-text2)]">{NIND_WHAT}</p>
            <div className="mono mt-3 rounded border border-[var(--ground-line2)] bg-[var(--ground-panel2)] px-3 py-2 text-[11px] text-[var(--ground-cyan)]">
              {NIND_FORMULA}
            </div>
          </section>

          <NIndLab />

          {/* thresholds */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {NIND_THRESHOLDS.map((t) => (
              <div
                key={t.range}
                className="vvu-panel p-3"
                style={{
                  borderColor:
                    t.tone === "lime"
                      ? "rgba(200,255,0,0.35)"
                      : t.tone === "amber"
                        ? "rgba(251,191,36,0.35)"
                        : "rgba(248,113,113,0.4)",
                }}
              >
                <div className="mono text-[14px] font-semibold" style={{ color: `var(--ground-${t.tone === "lime" ? "lime" : t.tone === "amber" ? "amber" : "red"})` }}>
                  {t.range}
                </div>
                <div className="vvu-chip mt-2" style={{ color: "var(--ground-text)", background: "transparent" }}>
                  {t.verdict}
                </div>
                <div className="mono mt-2 text-[10px] leading-relaxed text-[var(--ground-text2)]">{t.action}</div>
              </div>
            ))}
          </div>

          {/* verticals */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {NIND_VERTICALS.map((v) => (
              <div key={v.vertical} className="vvu-panel p-4">
                <span className="vvu-chip vvu-chip-cyan">{v.vertical}</span>
                <p className="mono mt-2 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">{v.body}</p>
              </div>
            ))}
          </div>

          <div className="rounded border border-[rgba(200,255,0,0.35)] bg-[rgba(200,255,0,0.06)] p-4">
            <div className="vvu-label mb-2" style={{ color: "var(--ground-lime-dim)" }}>
              INVESTOR LANGUAGE — MEMO SECTION 7
            </div>
            <p className="mono text-[11px] leading-relaxed text-[var(--ground-text)]">{NIND_INVESTOR_LANGUAGE}</p>
          </div>
        </TabsContent>

        {/* ── LEDGER ──────────────────────────────────────────────────────── */}
        <TabsContent value="ledger" className="space-y-4 pt-4">
          {/* 11-step pipeline */}
          <section className="vvu-panel p-4" aria-label="11-step acceptance pipeline">
            <div className="flex flex-wrap items-center gap-2">
              <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                11-STEP ACCEPTANCE PIPELINE — STRICTLY STRONGER THAN SIGN→HASH→CHAIN→IPFS
              </span>
              <span className="vvu-chip vvu-chip-lime ml-auto">3 NEW · 4 UPGRADES · 4 HELD</span>
            </div>
            <div className="vvu-scroll mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-1">
              {ELEVEN_STEPS.map((s) => (
                <div key={s.step} className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="mono inline-block h-5 w-6 shrink-0 rounded-sm text-center text-[11px] font-semibold leading-[20px]"
                      style={{ background: "rgba(200,255,0,0.1)", color: "var(--ground-lime)" }}
                    >
                      {s.step}
                    </span>
                    <span className="mono text-[12px] font-semibold text-[var(--ground-text)]">{s.name}</span>
                    <span className={STATUS_CHIP[s.status] + " ml-auto"}>{s.status}</span>
                  </div>
                  <div className="mono mt-1.5 text-[10.5px] leading-relaxed text-[var(--ground-cyan)]">{s.what}</div>
                  <div className="mono mt-1 text-[10px] leading-relaxed text-[var(--ground-text2)]">{s.why}</div>
                </div>
              ))}
            </div>
            <div className="mono mt-3 text-[9.5px] text-[var(--ground-dim)]">
              steps 9–10 are the upgrade that matters: MMR + inclusion proofs turn a blockchain into an auditable
              ledger — see the live lab below
            </div>
          </section>

          <MmrLab />

          {/* RFC 8785 constraint */}
          <section className="vvu-panel p-4">
            <div className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
              STEP 4 — THE ONE-SENTENCE COURT SAVER
            </div>
            <p className="mono mt-2 text-[11px] leading-relaxed text-[var(--ground-text)]">
              <span style={{ color: "var(--ground-lime)" }}>No JSON.stringify() for hashing — only RFC 8785.</span>{" "}
              {RFC8785_SENTENCE}
            </p>
            <p className="mono mt-2 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">{RFC8785_WHY}</p>
          </section>

          <JcsLab />
        </TabsContent>

        {/* ── DOCTRINE ────────────────────────────────────────────────────── */}
        <TabsContent value="doctrine" className="space-y-4 pt-4">
          {/* asymmetry */}
          <div className="rounded border border-[rgba(200,255,0,0.4)] bg-[rgba(200,255,0,0.07)] p-4" data-testid="failclosed-quote">
            <div className="vvu-label mb-2" style={{ color: "var(--ground-lime-dim)" }}>
              THE ASYMMETRY — RISK SECTION, ONE SENTENCE
            </div>
            <p className="mono text-[13px] font-semibold leading-relaxed text-[var(--ground-lime)]">
              {FAILCLOSED_ASYMMETRY}
            </p>
            <p className="mono mt-2 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">{FAILCLOSED_FOOTNOTE}</p>
          </div>

          {/* failure modes */}
          <section aria-label="Circuit breaker failure modes">
            <div className="flex flex-wrap items-center gap-2">
              <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                THEOREM 5 (CIRCUIT BREAKER) — FAILURE MODES → KARIEGA RESPONSE
              </span>
              <span className="vvu-chip ml-auto">5 MODES · ALL FAIL-CLOSED</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {FAILURE_MODES.map((f) => (
                <div key={f.mode} className="vvu-panel p-4">
                  <div className="mono text-[12px] font-semibold" style={{ color: "var(--ground-red)" }}>
                    {f.mode}
                  </div>
                  <div className="mono mt-0.5 text-[9.5px] uppercase tracking-[0.08em] text-[var(--ground-amber)]">
                    {f.mechanism}
                  </div>
                  <div className="mono mt-2 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">{f.kariega}</div>
                </div>
              ))}
            </div>
          </section>

          {/* three layers */}
          <section aria-label="Three-layer separation">
            <div className="flex flex-wrap items-center gap-2">
              <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                THREE-LAYER SEPARATION — 3 SITES → 50 WITHOUT A MONOLITH
              </span>
              <span className="vvu-chip vvu-chip-cyan ml-auto">GATE 3 ENABLER</span>
            </div>
            <div className="mt-3 space-y-2">
              {LAYERS.map((l, i) => (
                <div key={l.layer} className="vvu-panel p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono text-[12px] font-semibold text-[var(--ground-text)]">
                      L{i + 1} · {l.layer}
                    </span>
                    <span className="vvu-chip vvu-chip-lime ml-auto">{l.kariega}</span>
                  </div>
                  <div className="mono mt-2 text-[10.5px] leading-relaxed text-[var(--ground-red)]">
                    MUST NOT: {l.mustNot}
                  </div>
                </div>
              ))}
            </div>
            <p className="mono mt-3 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">{LAYERS_WHY}</p>
          </section>
        </TabsContent>

        {/* ── MEMO ────────────────────────────────────────────────────────── */}
        <TabsContent value="memo" className="space-y-4 pt-4">
          {/* replay certificate */}
          <section className="vvu-panel p-4" aria-label="Replay certificate specification">
            <div className="flex flex-wrap items-center gap-2">
              <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                REPLAYCERTIFICATE — THE COURT-READY CLAIM, ACTUALLY BACKED
              </span>
              <span className="vvu-chip vvu-chip-lime ml-auto">BIT-IDENTICAL REPLAY</span>
            </div>
            <pre className="vvu-scroll mt-3 max-h-72 overflow-auto rounded border border-[var(--ground-line2)] bg-[var(--ground-panel2)] p-3 text-[10.5px] leading-relaxed text-[var(--ground-cyan)]">
{`interface ReplayCertificate {
  projection: string;        // What was verified
  projectionHash: string;    // SHA-256 of the projection state
  factCount: number;         // How many facts were processed
  factRoot: string;          // MMR root after replay
  runtimeVersion: string;    // Which version of the system
  policyVersion: string;     // Which policy was active
  passed: boolean;           // Did the replay produce identical output?
  timestamp: number;         // Deterministic (not Date.now())
  signature: string;         // Signed over the canonical certificate
}`}
            </pre>
            <div className="vvu-scroll mt-3 max-h-64 overflow-y-auto pr-1">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 bg-[var(--ground-panel)]">
                  <tr>
                    <th className="vvu-label pb-2 pr-3 text-left">FIELD</th>
                    <th className="vvu-label pb-2 pr-3 text-left">TYPE</th>
                    <th className="vvu-label pb-2 text-left">MEANING</th>
                  </tr>
                </thead>
                <tbody>
                  {REPLAY_CERT_FIELDS.map((f) => (
                    <tr key={f.field} className="border-t border-[var(--ground-line)]">
                      <td className="mono py-1.5 pr-3 text-[10.5px] font-semibold text-[var(--ground-text)]">{f.field}</td>
                      <td className="mono py-1.5 pr-3 text-[10px] text-[var(--ground-cyan)]">{f.type}</td>
                      <td className="mono py-1.5 text-[10px] text-[var(--ground-text2)]">{f.meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mono mt-3 text-[10.5px] leading-relaxed text-[var(--ground-text2)]">{REPLAY_APPLICATION}</p>
          </section>

          {/* the verbatim paragraph */}
          <section className="rounded border border-[rgba(200,255,0,0.4)] bg-[rgba(200,255,0,0.06)] p-4" aria-label="Investor memo paragraph">
            <div className="flex flex-wrap items-center gap-2">
              <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
                THE ONE-PARAGRAPH ADDITION — MAXIMUM VALUE, MINIMUM INK
              </span>
              <span className="vvu-chip vvu-chip-lime ml-auto">VERBATIM — COPY AS-IS</span>
            </div>
            <div className="mono mt-2 text-[10px] uppercase tracking-[0.1em] text-[var(--ground-amber)]">
              {MEMO_PLACEMENT}
            </div>
            <p className="mono mt-3 text-[11.5px] leading-relaxed text-[var(--ground-text)]" data-testid="memo-paragraph">
              <span className="font-semibold" style={{ color: "var(--ground-lime)" }}>Evidence Integrity Standard.</span>{" "}
              {MEMO_PARAGRAPH.replace(/^Evidence Integrity Standard\. /, "")}
            </p>
            <div className="mt-3">
              <CopyMemoButton />
            </div>
            <div className="mono mt-2 text-[9.5px] text-[var(--ground-dim)]">
              that is the entire value-add from all three documents, compressed into one paragraph — everything else
              is either already in the memo or VVU-specific
            </div>
          </section>
        </TabsContent>
      </Tabs>

      {/* doctrine footer */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="vvu-chip vvu-chip-amber">STRATEGY — NOT EVIDENCE</span>
        <span className="mono text-[9.5px] text-[var(--ground-dim)]">
          transfer map is investor-material — operational claims remain bound to sealed ledger verdicts
        </span>
      </div>
    </div>
  );
}
