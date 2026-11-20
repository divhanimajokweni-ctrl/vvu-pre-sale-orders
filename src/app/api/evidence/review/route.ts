import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { runEisReview, type EisEvent } from "@/lib/estate/eis";

export const runtime = "nodejs";

function safeParsePayload(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function toEisEvent(row: {
  seq: number;
  nodeId: string;
  kind: string;
  source: string;
  payload: string;
  sampledAt: Date | null;
  receivedAt: Date;
}): EisEvent {
  return {
    seq: row.seq,
    nodeId: row.nodeId,
    kind: row.kind,
    source: row.source,
    payload: safeParsePayload(row.payload),
    sampledAt: row.sampledAt,
    receivedAt: row.receivedAt,
  };
}

/**
 * POST /api/evidence/review
 * Body: { "claim": string, "evidence_notes"?: string, "linked_seqs": number[] }
 * Loads linked EdgeEvents, runs the deterministic EIS engine, persists a
 * GapReview, returns the epistemic verdict + gap matrix.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON", reason: "request body must be valid JSON" }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;

  const claim = typeof b.claim === "string" ? b.claim.trim() : "";
  if (claim.length === 0) {
    return NextResponse.json(
      { error: "INVALID_CLAIM", reason: "claim required (non-empty string)" },
      { status: 400 }
    );
  }

  const evidenceNotes = typeof b.evidence_notes === "string" ? b.evidence_notes : "";

  let linkedSeqs: number[] = [];
  if (b.linked_seqs !== undefined && b.linked_seqs !== null) {
    if (!Array.isArray(b.linked_seqs)) {
      return NextResponse.json(
        { error: "INVALID_LINKED_SEQS", reason: "linked_seqs must be an array of integers" },
        { status: 400 }
      );
    }
    const parsed: number[] = [];
    for (const s of b.linked_seqs) {
      if (typeof s !== "number" || !Number.isInteger(s) || s <= 0) {
        return NextResponse.json(
          { error: "INVALID_LINKED_SEQS", reason: "linked_seqs must be an array of positive integers" },
          { status: 400 }
        );
      }
      parsed.push(s);
    }
    linkedSeqs = Array.from(new Set(parsed)).sort((a, b2) => a - b2);
  }

  const rows = await db.edgeEvent.findMany({
    where: { seq: { in: linkedSeqs } },
    orderBy: { seq: "asc" },
  });

  const result = runEisReview({
    claim,
    evidenceNotes,
    events: rows.map(toEisEvent),
  });

  const created = await db.gapReview.create({
    data: {
      claim,
      evidenceNotes,
      linkedSeqs: JSON.stringify(linkedSeqs),
      verdict: result.verdict,
      confidence: result.confidence,
      gaps: JSON.stringify(result.gaps),
      summary: result.summary,
      engine: "eis-rule-v1",
      evaluatedSeqs: result.evaluatedSeqs,
    },
  });

  return NextResponse.json(
    {
      id: created.id,
      claim: created.claim,
      verdict: created.verdict,
      confidence: created.confidence,
      gaps: JSON.parse(created.gaps),
      summary: created.summary,
      evaluated_seqs: created.evaluatedSeqs,
      engine: created.engine,
      created_at: new Date(created.createdAt).toISOString(),
    },
    { status: 201 }
  );
}

/**
 * GET /api/evidence/review — latest 50 reviews, DESC by createdAt.
 */
export async function GET() {
  try {
    const rows = await db.gapReview.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return NextResponse.json({
      reviews: rows.map((r) => ({
        id: r.id,
        claim: r.claim,
        evidence_notes: r.evidenceNotes,
        linked_seqs: JSON.parse(r.linkedSeqs),
        verdict: r.verdict,
        confidence: r.confidence,
        gaps: JSON.parse(r.gaps),
        summary: r.summary,
        engine: r.engine,
        evaluated_seqs: r.evaluatedSeqs,
        created_at: new Date(r.createdAt).toISOString(),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: "QUERY_FAILED", reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}
