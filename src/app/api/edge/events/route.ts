import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

function safeParsePayload(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { raw };
  }
}

/**
 * GET /api/edge/events?limit=100&kind=&nodeId=&since_seq=
 * Newest-first (DESC by seq). limit default 100, max 500.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);

    const limitRaw = url.searchParams.get("limit");
    let limit = 100;
    if (limitRaw !== null) {
      const n = Number.parseInt(limitRaw, 10);
      if (Number.isFinite(n) && n > 0) limit = Math.min(n, 500);
    }

    const kind = url.searchParams.get("kind");
    const nodeId = url.searchParams.get("nodeId");
    const sinceSeqRaw = url.searchParams.get("since_seq");
    let sinceSeq: number | null = null;
    if (sinceSeqRaw !== null) {
      const n = Number.parseInt(sinceSeqRaw, 10);
      if (Number.isFinite(n) && n >= 0) sinceSeq = n;
    }

    const where: Record<string, unknown> = {};
    if (kind) where.kind = kind;
    if (nodeId) where.nodeId = nodeId;
    if (sinceSeq !== null) where.seq = { gt: sinceSeq };

    const [rows, total] = await Promise.all([
      db.edgeEvent.findMany({
        where,
        orderBy: { seq: "desc" },
        take: limit,
      }),
      db.edgeEvent.count({ where }),
    ]);

    return NextResponse.json({
      events: rows.map((r) => ({
        seq: r.seq,
        nodeId: r.nodeId,
        kind: r.kind,
        payload: safeParsePayload(r.payload),
        source: r.source,
        receivedAt: new Date(r.receivedAt).toISOString(),
        sampledAt: r.sampledAt ? new Date(r.sampledAt).toISOString() : null,
        edgeSeq: r.edgeSeq,
        prevHash: r.prevHash,
        chainHash: r.chainHash,
      })),
      total,
    });
  } catch (err) {
    return NextResponse.json(
      { error: "QUERY_FAILED", reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}
