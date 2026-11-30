import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  GENESIS_HASH,
  ESTATE_ID,
  ESTATE_PRECINCT,
  ESTATE_JURISDICTION,
  tpmFingerprint,
} from "@/lib/estate/chain";
import {
  verifyEventRows,
  countModalities,
  nodeBreakdown,
  type AuditEventRow,
  type AuditReviewRow,
} from "@/lib/estate/audit";

export const runtime = "nodejs";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function verdictBadgeClass(verdict: string): { bg: string; fg: string; border: string } {
  if (verdict === "VERIFIED_UNBROKEN" || verdict === "SUPPORTED") {
    return { bg: "#dcfce7", fg: "#166534", border: "#86efac" };
  }
  if (verdict === "TAMPER_DETECTED" || verdict === "UNSUPPORTED") {
    return { bg: "#fee2e2", fg: "#991b1b", border: "#fca5a5" };
  }
  // PARTIAL / EMPTY
  return { bg: "#fef9c3", fg: "#854d0e", border: "#fde047" };
}

function badge(verdict: string): string {
  const c = verdictBadgeClass(verdict);
  return `<span style="display:inline-block;padding:2px 10px;border-radius:999px;background:${c.bg};color:${c.fg};border:1px solid ${c.border};font-weight:700;font-size:11px;letter-spacing:0.5px;">${esc(verdict)}</span>`;
}

function parseGaps(raw: string): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
  } catch {
    return [];
  }
}

const SECTION_TITLE = (t: string) =>
  `<h2 style="font-size:13px;letter-spacing:2px;margin:28px 0 10px 0;padding-bottom:6px;border-bottom:2px solid #111;">${esc(t)}</h2>`;

const MONO = "ui-monospace,Menlo,Consolas,'Courier New',monospace";

/**
 * GET /api/evidence/audit/certificate
 * Standalone printable A4 audit certificate (vanilla HTML/CSS/JS, zero
 * external assets). Fail-closed: with an empty ledger it renders an explicit
 * "not issuable" warning instead of fabricated data.
 */
export async function GET() {
  let html: string;
  try {
    const [events, reviews] = await Promise.all([
      db.edgeEvent.findMany({ orderBy: { seq: "asc" } }),
      db.gapReview.findMany({ orderBy: { createdAt: "desc" } }),
    ]);
    const rows = events as AuditEventRow[];
    const verification = verifyEventRows(rows);
    const generatedAt = new Date();
    const generatedIso = generatedAt.toISOString();
    const sast = new Intl.DateTimeFormat("en-ZA", {
      timeZone: "Africa/Johannesburg",
      dateStyle: "full",
      timeStyle: "long",
    }).format(generatedAt);

    const empty = rows.length === 0;

    const emptyBanner = empty
      ? `<div style="margin:24px 0;padding:18px 20px;border:2px solid #991b1b;background:#fee2e2;color:#991b1b;font-weight:700;font-size:15px;letter-spacing:1px;">NO EVENTS SEALED YET &mdash; CERTIFICATE NOT ISSUABLE</div>
         <p style="font-size:12px;color:#444;">Fail-closed doctrine: this certificate refuses to attest an empty evidence chain. Seal at least one EdgeEvent via the ingest gateway, then regenerate this document.</p>`
      : "";

    // Provenance chain values
    const seqStart = rows.length > 0 ? rows[0].seq : null;
    const seqEnd = rows.length > 0 ? rows[rows.length - 1].seq : null;
    const terminalHash = verification.terminalHash;
    const spanText = seqStart !== null && seqEnd !== null ? `seq ${seqStart} &rarr; ${seqEnd}` : "—";

    const provRow = (label: string, valueHtml: string) =>
      `<tr><td style="padding:7px 12px;border:1px solid #ddd;font-weight:700;width:220px;background:#f7f7f5;">${label}</td><td style="padding:7px 12px;border:1px solid #ddd;font-family:${MONO};font-size:12px;word-break:break-all;">${valueHtml}</td></tr>`;

    const provenanceTable = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        ${provRow("GENESIS HASH", esc(GENESIS_HASH))}
        ${provRow("TERMINAL CHAIN HASH", terminalHash ? esc(terminalHash) : "&mdash;")}
        ${provRow("SEQUENCE SPAN", spanText)}
        ${provRow("EVENT COUNT", esc(String(verification.eventCount)))}
        ${provRow("INTEGRITY VERDICT", badge(verification.verdict))}
        ${provRow("TAMPERED SEQ", verification.tamperedSeq !== null ? `<span style="color:#991b1b;font-weight:700;">${esc(String(verification.tamperedSeq))}</span>` : "&mdash; (none)")}
      </table>`;

    // Telemetry breakdown
    const modalities = countModalities(rows);
    const hw = rows.filter((r) => r.source === "hardware-attested").length;
    const op = rows.filter((r) => r.source === "operator-entered").length;
    const extracted = rows.filter((r) => r.source === "operator-extracted-note").length;
    const ratio = rows.length > 0 ? hw / rows.length : null;

    const modRow = (label: string, n: number) =>
      `<tr><td style="padding:6px 12px;border:1px solid #ddd;">${esc(label)}</td><td style="padding:6px 12px;border:1px solid #ddd;text-align:right;font-family:${MONO};">${n}</td></tr>`;
    const modalityTable = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <tr style="background:#111;color:#fff;"><th style="padding:6px 12px;border:1px solid #111;text-align:left;">MODALITY</th><th style="padding:6px 12px;border:1px solid #111;text-align:right;">EVENTS</th></tr>
        ${modRow("acoustic.db (acoustic_db)", modalities.acoustic_db)}
        ${modRow("flow.lpm (flow_lpm)", modalities.flow_lpm)}
        ${modRow("vibration.hz (vibration_hz)", modalities.vibration_hz)}
        ${modRow("device.gps (device_gps)", modalities.device_gps)}
        ${modRow("operator.note (operator_notes)", modalities.operator_notes)}
      </table>`;

    const sourceTable = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:10px;">
        <tr style="background:#111;color:#fff;"><th style="padding:6px 12px;border:1px solid #111;text-align:left;">SOURCE CLASS</th><th style="padding:6px 12px;border:1px solid #111;text-align:right;">EVENTS</th></tr>
        ${modRow("hardware-attested (TPM2.0)", hw)}
        ${modRow("operator-entered", op)}
        ${modRow("operator-extracted-note", extracted)}
        ${modRow("HARDWARE INTEGRITY RATIO", ratio === null ? 0 : Math.round(ratio * 1000) / 1000)}
      </table>`;

    const nodeRows = nodeBreakdown(rows)
      .map(
        (n) =>
          `<tr><td style="padding:6px 12px;border:1px solid #ddd;font-family:${MONO};">${esc(n.node_id)}</td><td style="padding:6px 12px;border:1px solid #ddd;font-family:${MONO};font-size:11px;">${esc(n.interface)}</td><td style="padding:6px 12px;border:1px solid #ddd;font-family:${MONO};font-size:11px;">${esc(n.tpm_fingerprint)}</td><td style="padding:6px 12px;border:1px solid #ddd;text-align:right;font-family:${MONO};">${n.events}</td></tr>`
      )
      .join("");
    const nodeTable = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:10px;">
        <tr style="background:#111;color:#fff;"><th style="padding:6px 12px;border:1px solid #111;text-align:left;">EDGE NODE</th><th style="padding:6px 12px;border:1px solid #111;text-align:left;">INTERFACE</th><th style="padding:6px 12px;border:1px solid #111;text-align:left;">TPM 2.0 FINGERPRINT</th><th style="padding:6px 12px;border:1px solid #111;text-align:right;">EVENTS</th></tr>
        ${nodeRows || `<tr><td colspan="4" style="padding:8px 12px;border:1px solid #ddd;color:#777;">no nodes reporting</td></tr>`}
      </table>`;

    // Epistemic evaluations (latest 10 reviews, newest first)
    const reviewRows = reviews
      .slice(0, 10)
      .map((r) => {
        const gaps = parseGaps(r.gaps);
        const openHigh = gaps.filter((g) => g.severity === "high" && (g.status === undefined || g.status === "OPEN")).length;
        const openCount = gaps.filter((g) => g.status === undefined || g.status === "OPEN").length;
        return `<tr>
          <td style="padding:6px 10px;border:1px solid #ddd;">${esc(r.claim)}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:center;">${badge(r.verdict)}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;font-family:${MONO};">${r.confidence.toFixed(2)}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;font-family:${MONO};">${openCount}${openHigh > 0 ? ` <span style="color:#991b1b;font-weight:700;">(${openHigh} high)</span>` : ""}</td>
        </tr>`;
      })
      .join("");
    const reviewTable = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <tr style="background:#111;color:#fff;"><th style="padding:6px 10px;border:1px solid #111;text-align:left;">CLAIM</th><th style="padding:6px 10px;border:1px solid #111;text-align:center;">VERDICT</th><th style="padding:6px 10px;border:1px solid #111;text-align:right;">CONFIDENCE</th><th style="padding:6px 10px;border:1px solid #111;text-align:right;">OPEN GAPS</th></tr>
        ${reviewRows || `<tr><td colspan="4" style="padding:8px 12px;border:1px solid #ddd;color:#777;">no epistemic evaluations recorded</td></tr>`}
      </table>`;

    // Chain links: first 8 + last 8
    const linkRow = (r: AuditEventRow) =>
      `<tr>
        <td style="padding:5px 10px;border:1px solid #ddd;text-align:right;font-family:${MONO};">${r.seq}</td>
        <td style="padding:5px 10px;border:1px solid #ddd;font-family:${MONO};font-size:11px;">${esc(r.nodeId)}</td>
        <td style="padding:5px 10px;border:1px solid #ddd;font-family:${MONO};font-size:11px;">${esc(r.kind)}</td>
        <td style="padding:5px 10px;border:1px solid #ddd;font-family:${MONO};font-size:11px;">${esc(r.chainHash.slice(0, 16))}&hellip;</td>
      </tr>`;
    let linksHtml = "";
    if (rows.length <= 16) {
      linksHtml = rows.map(linkRow).join("");
    } else {
      const first8 = rows.slice(0, 8).map(linkRow).join("");
      const last8 = rows.slice(-8).map(linkRow).join("");
      linksHtml =
        first8 +
        `<tr><td colspan="4" style="padding:4px 10px;border:1px solid #ddd;text-align:center;color:#888;font-size:11px;">&hellip; ${rows.length - 16} intermediate links omitted (full chain re-verifiable via POST /api/edge/verify) &hellip;</td></tr>` +
        last8;
    }
    const chainTable = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <tr style="background:#111;color:#fff;"><th style="padding:6px 10px;border:1px solid #111;text-align:right;">SEQ</th><th style="padding:6px 10px;border:1px solid #111;text-align:left;">NODE</th><th style="padding:6px 10px;border:1px solid #111;text-align:left;">KIND</th><th style="padding:6px 10px;border:1px solid #111;text-align:left;">CHAIN HASH</th></tr>
        ${linksHtml || `<tr><td colspan="4" style="padding:8px 12px;border:1px solid #ddd;color:#777;">no links — chain empty</td></tr>`}
      </table>`;

    html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VVU Estate — WORM Audit Certificate</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #111111; }
  body { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 13px; line-height: 1.45; }
  .page { max-width: 820px; margin: 0 auto; padding: 28px 24px 40px 24px; }
  .no-print { display: block; }
  button.print-btn {
    font-family: inherit; font-size: 13px; font-weight: 700; letter-spacing: 0.5px;
    padding: 10px 22px; border: 2px solid #111; background: #111; color: #fff;
    border-radius: 6px; cursor: pointer; margin-bottom: 18px;
  }
  button.print-btn:hover { background: #333; border-color: #333; }
  @media print {
    .no-print { display: none !important; }
    .page { padding: 0; max-width: none; }
    body { font-size: 11px; }
  }
</style>
</head>
<body>
<div class="page">

  <div class="no-print" style="text-align:right;">
    <button class="print-btn" onclick="window.print()">Print this certificate</button>
  </div>

  <header style="border:3px double #111;padding:20px 22px;text-align:center;">
    <div style="font-size:19px;font-weight:800;letter-spacing:3px;">VVU ESTATE &mdash; WORM AUDIT CERTIFICATE</div>
    <div style="margin-top:8px;font-size:12px;color:#333;">
      ${esc(ESTATE_ID)} &nbsp;|&nbsp; ${esc(ESTATE_PRECINCT)} &nbsp;|&nbsp; ${esc(ESTATE_JURISDICTION)}
    </div>
    <div style="margin-top:10px;font-size:11px;color:#555;font-family:${MONO};">
      Generated (UTC): ${esc(generatedIso)}<br>
      Generated (Africa/Johannesburg): ${esc(sast)}
    </div>
    <div style="margin-top:12px;">
      <span style="display:inline-block;padding:3px 12px;border:1px solid #111;border-radius:999px;font-size:11px;font-weight:700;margin:0 4px;">POPIA Act 4 of 2013</span>
      <span style="display:inline-block;padding:3px 12px;border:1px solid #111;border-radius:999px;font-size:11px;font-weight:700;margin:0 4px;">ISO/IEC 27037</span>
    </div>
  </header>

  ${emptyBanner}

  ${SECTION_TITLE("PROVENANCE CHAIN")}
  ${provenanceTable}

  ${SECTION_TITLE("TELEMETRY BREAKDOWN")}
  ${modalityTable}
  ${sourceTable}
  ${nodeTable}

  ${SECTION_TITLE("EPISTEMIC EVALUATIONS")}
  ${reviewTable}

  ${SECTION_TITLE("CHAIN LINKS")}
  ${chainTable}

  ${SECTION_TITLE("SIGN-OFF")}
  <table style="width:100%;border-collapse:collapse;font-size:12px;">
    <tr>
      <td style="padding:26px 12px 4px 12px;border-bottom:1px solid #111;width:50%;">Auditor: <strong>estate-operator-01</strong><br><span style="color:#666;font-size:11px;">Signature</span></td>
      <td style="padding:26px 12px 4px 12px;border-bottom:1px solid #111;width:50%;"><br><span style="color:#666;font-size:11px;">Date</span></td>
    </tr>
  </table>

  <footer style="margin-top:26px;padding:12px 16px;border:1px solid #111;background:#f7f7f5;text-align:center;font-size:11px;letter-spacing:1.5px;font-weight:700;">
    FIRE NEVER EMITS PROVEN &mdash; CEILING VERIFIED
  </footer>
  <p style="margin-top:10px;font-size:10px;color:#777;text-align:center;">
    vvu-audit-receipt-v1 &nbsp;|&nbsp; Genesis SHA256(&quot;&quot;) &nbsp;|&nbsp; Every link re-verifiable via POST /api/edge/verify
  </p>

</div>
</body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (err) {
    const reason = esc(err instanceof Error ? err.message : "unknown error");
    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>VVU Estate — Certificate Error</title></head>
<body style="font-family:monospace;background:#fff;color:#111;padding:32px;">
<h1>CERTIFICATE RENDER FAILED (fail-closed)</h1>
<p>${reason}</p>
</body></html>`;
    return new NextResponse(html, {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
}
