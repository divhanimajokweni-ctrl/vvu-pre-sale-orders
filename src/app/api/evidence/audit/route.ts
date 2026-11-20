import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildAuditBundle, type AuditEventRow, type AuditReviewRow } from "@/lib/estate/audit";

export const runtime = "nodejs";

/**
 * GET /api/evidence/audit[?download=1]
 * Builds the vvu-audit-receipt-v1 bundle from the full ledger + review history,
 * persists an AuditReceipt (idempotent upsert on audit_id), returns JSON.
 * ?download=1 forces a file download with a deterministic filename.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const download = url.searchParams.get("download") === "1";

    const [events, reviews] = await Promise.all([
      db.edgeEvent.findMany({ orderBy: { seq: "asc" } }),
      db.gapReview.findMany({ orderBy: { createdAt: "desc" } }),
    ]);

    const bundle = buildAuditBundle(events as AuditEventRow[], reviews as unknown as AuditReviewRow[]);

    const receiptJson = JSON.stringify(bundle);
    await db.auditReceipt.upsert({
      where: { auditId: bundle.audit_id },
      create: {
        auditId: bundle.audit_id,
        seqStart: bundle.provenance_chain.sequence_range.start ?? 0,
        seqEnd: bundle.provenance_chain.sequence_range.end ?? 0,
        eventCount: bundle.provenance_chain.sequence_range.event_count,
        genesisHash: bundle.provenance_chain.genesis_hash,
        terminalHash: bundle.provenance_chain.terminal_chain_hash ?? "",
        verdict: bundle.provenance_chain.integrity_verdict,
        receiptJson,
      },
      update: {
        seqStart: bundle.provenance_chain.sequence_range.start ?? 0,
        seqEnd: bundle.provenance_chain.sequence_range.end ?? 0,
        eventCount: bundle.provenance_chain.sequence_range.event_count,
        terminalHash: bundle.provenance_chain.terminal_chain_hash ?? "",
        verdict: bundle.provenance_chain.integrity_verdict,
        receiptJson,
      },
    });

    const res = NextResponse.json(bundle);
    if (download) {
      res.headers.set("Content-Disposition", `attachment; filename="vvu-audit-${bundle.audit_id}.json"`);
      res.headers.set("Content-Type", "application/json");
    }
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: "AUDIT_FAILED", reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}
