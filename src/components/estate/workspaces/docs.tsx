"use client";

/**
 * #/docs - ESTATE DOCS workspace.
 *
 * Three documents (edge daemon guide, audit receipt schema v1, estate
 * doctrine) rendered by a small purpose-built markdown renderer:
 * headings, fenced code, bullet lists, inline code and paragraphs.
 * File-backed entries are byte-identical to /docs/*.md in the repo.
 */

import { useMemo, useState, type ReactNode } from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { DOCS, type DocEntry } from "@/lib/estate/docs-content";

// ── third static entry: estate doctrine (internal writing) ──────────────
const DOCTRINE_DOC: DocEntry = {
  id: "doctrine",
  title: "Estate Doctrine",
  file: "docs/estate-doctrine.md",
  subtitle: "Fail-closed rules, the evidence tier ladder, and the FIRE ceiling",
  content: `# Estate Doctrine

The VVU estate is a ground-truth system. Every number that reaches a
decision surface carries an explicit epistemic tier, and the estate is
built so that uncertainty is visible, auditable, and never averaged away.

## Fail-Closed Rules

- A missing sensor is an explicit \`SENSOR_ABSENT\` state. It is never
  replaced by a default, an interpolation, or a "reasonable estimate".
  Absence is evidence; fabrication is fraud.
- Every ingest is keyed. Unkeyed traffic is rejected \`403\` and logged.
  There is no anonymous path into the WORM ledger.
- Modalities are whitelisted (\`acoustic.db\`, \`flow.lpm\`,
  \`vibration.hz\`, \`device.gps\`, \`operator.note\`). Unknown kinds are
  rejected \`400\`. There is no catch-all bucket.
- Note extraction never auto-seals. Parsed readings enter the ledger only
  after an operator confirms them, and they carry the raw note snippet as
  provenance.
- Verification is recomputation from genesis. Any single broken link
  invalidates every subsequent one, and the chain reports
  \`TAMPER_DETECTED\` at the first failing \`seq\`.
- Rollbacks are forbidden. The ledger is append-only (WORM); corrections
  are new events that supersede, never edits that overwrite.

## The Evidence Tier Ladder

- \`RAW\` - unprocessed samples straight from hardware, keyed to a node
  and a timestamp. Not yet useful for claims.
- \`COMPUTED\` - deterministic derivations over RAW (averages, deltas,
  rational Q50 estimates). Reproducible from RAW by anyone with the code.
- \`VERIFIED\` - COMPUTED values cross-correlated against a second,
  independent modality (e.g. acoustic + pressure within a 15-40 ms
  window) or bound to a sealed, chain-verified EdgeEvent.
- \`PROVEN\` - VERIFIED values that survived a formal epistemic gap
  review with no open gaps and a hardware-rooted evidence base.

## The FIRE Ceiling

FIRE, the estate's live reasoning surface, never emits \`PROVEN\`.
Live output tops out at \`VERIFIED\` by construction: proven status is
only granted by the offline epistemic review with the full gap matrix in
hand. If a FIRE panel ever claims PROVEN, the estate is malfunctioning
and the chain must be re-verified from genesis.

## Discipline Surfaces

- The twin renders \`PARAMETRIC_FIXTURE\` geometry and says so on every
  canvas. Reference models are not evidence.
- The status bar publishes seq, genesis, terminal hash, and the
  hardware-attested ratio at all times.
- Every export (\`vvu-audit-receipt-v1\`) carries the integrity verdict,
  the tampered sequence when broken, and the sign-off block.

## Why This Matters

An estate that can quietly synthesize missing data is an estate that
will eventually synthesize convenient data. Fail-closed is not a
technical preference; it is the difference between a record and a story.
`,
};

const ALL_DOCS: DocEntry[] = [...DOCS, DOCTRINE_DOC];

// ── minimal markdown model ──────────────────────────────────────────────
type MdBlock =
  | { type: "h1" | "h2" | "h3"; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: { indent: number; text: string }[] }
  | { type: "code"; lang: string; text: string };

function parseMarkdown(src: string): MdBlock[] {
  const lines = src.split("\n");
  const blocks: MdBlock[] = [];
  let para: string[] = [];
  let i = 0;

  const flushPara = () => {
    if (para.length > 0) {
      blocks.push({ type: "p", text: para.join(" ") });
      para = [];
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith("```")) {
      flushPara();
      const lang = line.slice(3).trim();
      const buf: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        buf.push(lines[i]);
        i += 1;
      }
      i += 1; // closing fence
      blocks.push({ type: "code", lang, text: buf.join("\n") });
      continue;
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      const level = heading[1].length;
      blocks.push({
        type: level === 1 ? "h1" : level === 2 ? "h2" : "h3",
        text: heading[2],
      });
      i += 1;
      continue;
    }

    if (/^\s*-\s+/.test(line)) {
      flushPara();
      const items: { indent: number; text: string }[] = [];
      while (i < lines.length) {
        const m = /^(\s*)-\s+(.*)$/.exec(lines[i]);
        if (!m) break;
        items.push({ indent: m[1].length, text: m[2] });
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (line.trim() === "") {
      flushPara();
      i += 1;
      continue;
    }

    para.push(line.trim());
    i += 1;
  }
  flushPara();
  return blocks;
}

function renderInline(text: string, keyBase: string): ReactNode[] {
  return text.split(/(`[^`]+`)/g).map((part, idx) => {
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={`${keyBase}-${idx}`}
          className="mono break-all rounded border border-[var(--ground-line2)] bg-[var(--ground-panel2)] px-1 py-0.5 text-[10.5px] text-[var(--ground-cyan)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={`${keyBase}-${idx}`}>{part}</span>;
  });
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="relative my-3">
      <pre className="vvu-scroll mono max-h-[440px] overflow-auto rounded border border-[var(--ground-line2)] bg-[var(--ground-panel2)] p-3 pr-14 text-[10.5px] leading-relaxed text-[var(--ground-text)]">
        <code>{text}</code>
      </pre>
      <div className="absolute right-2 top-2 flex items-center gap-1">
        {lang && <span className="vvu-chip hidden sm:inline-flex">{lang}</span>}
        <button
          className="vvu-btn h-7 min-h-7 px-2"
          onClick={copy}
          aria-label="Copy code block"
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copied ? "COPIED" : "COPY"}
        </button>
      </div>
    </div>
  );
}

function MarkdownView({ source }: { source: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  return (
    <div>
      {blocks.map((b, i) => {
        const key = `blk-${i}`;
        switch (b.type) {
          case "h1":
            return (
              <h2
                key={key}
                className="mono mb-3 mt-1 text-[16px] font-semibold tracking-[0.08em] text-[var(--ground-lime)]"
              >
                {renderInline(b.text, key)}
              </h2>
            );
          case "h2":
            return (
              <h3
                key={key}
                className="mono mb-2 mt-6 border-b border-[var(--ground-line)] pb-1.5 text-[13px] font-semibold tracking-[0.06em] text-[var(--ground-text)]"
              >
                {renderInline(b.text, key)}
              </h3>
            );
          case "h3":
            return (
              <h4
                key={key}
                className="mono mb-1.5 mt-4 text-[12px] font-semibold text-[var(--ground-lime-dim)]"
              >
                {renderInline(b.text, key)}
              </h4>
            );
          case "p":
            return (
              <p
                key={key}
                className="mono mb-3 text-[11.5px] leading-relaxed text-[var(--ground-text2)]"
              >
                {renderInline(b.text, key)}
              </p>
            );
          case "ul":
            return (
              <ul key={key} className="mb-3 space-y-1">
                {b.items.map((it, j) => (
                  <li
                    key={`${key}-${j}`}
                    className={`flex gap-2 ${it.indent > 0 ? "pl-6" : ""}`}
                  >
                    <span
                      className={`mt-[1px] shrink-0 ${it.indent > 0 ? "text-[var(--ground-dim)]" : "text-[var(--ground-lime)]"}`}
                      aria-hidden
                    >
                      {it.indent > 0 ? "-" : "-"}
                    </span>
                    <span className="mono text-[11.5px] leading-relaxed text-[var(--ground-text2)]">
                      {renderInline(it.text, `${key}-${j}`)}
                    </span>
                  </li>
                ))}
              </ul>
            );
          case "code":
            return <CodeBlock key={key} lang={b.lang} text={b.text} />;
          default:
            return null;
        }
      })}
    </div>
  );
}

export default function DocsWorkspace() {
  const [activeId, setActiveId] = useState<string>(ALL_DOCS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const active = ALL_DOCS.find((d) => d.id === activeId) ?? ALL_DOCS[0];

  const download = (doc: DocEntry) => {
    const blob = new Blob([doc.content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.file.split("/").pop() ?? `${doc.id}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const copyDoc = async (doc: DocEntry) => {
    try {
      await navigator.clipboard.writeText(doc.content);
      setCopiedId(doc.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <div className="vvu-scroll max-w-[1200px] mx-auto space-y-6 px-4 py-6 pb-28 md:pb-10">
      {/* header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mono text-[18px] font-semibold tracking-[0.2em] text-[var(--ground-lime)]">
            ESTATE DOCS
          </h1>
          <div className="vvu-label mt-1">
            edge daemon · audit receipt schema · estate doctrine
          </div>
        </div>
        <a
          href="/api/evidence/audit/certificate"
          target="_blank"
          rel="noreferrer"
          className="vvu-chip vvu-chip-cyan hover:opacity-80"
        >
          AUDIT CERTIFICATE
          <ExternalLink className="h-3 w-3" />
        </a>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* doc list */}
        <nav aria-label="Document list" className="space-y-2">
          {ALL_DOCS.map((doc) => {
            const isActive = doc.id === activeId;
            return (
              <button
                key={doc.id}
                onClick={() => setActiveId(doc.id)}
                aria-current={isActive ? "page" : undefined}
                className={`vvu-panel block w-full p-3 text-left transition-colors ${
                  isActive
                    ? "border-[rgba(200,255,0,0.5)] bg-[rgba(200,255,0,0.05)]"
                    : "hover:border-[var(--ground-line2)]"
                }`}
              >
                <div
                  className={`mono text-[12px] font-semibold ${isActive ? "text-[var(--ground-lime)]" : "text-[var(--ground-text)]"}`}
                >
                  {doc.title}
                </div>
                <div className="mono mt-1 text-[10px] leading-relaxed text-[var(--ground-dim)]">
                  {doc.subtitle}
                </div>
                <div className="vvu-label mt-2">{doc.file}</div>
              </button>
            );
          })}
          <div className="vvu-panel p-3">
            <p className="mono text-[10px] leading-relaxed text-[var(--ground-dim)]">
              File-backed entries are byte-identical to the markdown in /docs.
              Doctrine is maintained in-console.
            </p>
          </div>
        </nav>

        {/* rendered doc */}
        <section className="vvu-panel min-w-0 p-4 md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ground-line)] pb-3">
            <div>
              <div className="mono text-[13px] font-semibold text-[var(--ground-text)]">
                {active.title}
              </div>
              <div className="vvu-label mt-1">{active.file}</div>
            </div>
            <div className="flex gap-1.5">
              <button className="vvu-btn" onClick={() => copyDoc(active)}>
                {copiedId === active.id ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedId === active.id ? "COPIED" : "COPY"}
              </button>
              <button className="vvu-btn" onClick={() => download(active)}>
                <Download className="h-3.5 w-3.5" />
                DOWNLOAD .MD
              </button>
            </div>
          </div>
          <MarkdownView source={active.content} />
        </section>
      </div>
    </div>
  );
}
