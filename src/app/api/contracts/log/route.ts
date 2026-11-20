import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { CONTRACT_ID, CONTRACT_VERSION_STRING } from "@/lib/estate/contract";

export const runtime = "nodejs";

function safeJsonArray(raw: string): unknown {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * GET /api/contracts/log?limit=40&verdict=
 *
 * Recent contract boundary verdicts (sealed / rejected / dry-run),
 * newest first. The Phase 0 observability plane.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const limitRaw = url.searchParams.get("limit");
    let limit = 40;
    if (limitRaw !== null) {
      const n = Number.parseInt(limitRaw, 10);
      if (Number.isFinite(n) && n > 0) limit = Math.min(n, 200);
    }
    const verdict = url.searchParams.get("verdict");

    const where: Record<string, unknown> = {};
    if (verdict) where.verdict = verdict;

    const [rows, sealedCount, rejectedCount] = await Promise.all([
      db.contractVerdictLog.findMany({ where, orderBy: { createdAt: "desc" }, take: limit }),
      db.contractVerdictLog.count({ where: { verdict: "SEALED" } }),
      db.contractVerdictLog.count({ where: { verdict: "REJECTED" } }),
    ]);

    return NextResponse.json({
      contract: `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
      lifetime_sealed: sealedCount,
      lifetime_rejected: rejectedCount,
      entries: rows.map((r) => ({
        id: r.id,
        verdict: r.verdict,
        codes: safeJsonArray(r.codes),
        nodeId: r.nodeId,
        kind: r.kind,
        issues: safeJsonArray(r.issues),
        packetHash: r.packetHash,
        dryRun: r.dryRun,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: "QUERY_FAILED", reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}
