import { NextResponse } from "next/server";
import { extractReadings, type ExtractedCandidate } from "@/lib/estate/extract";

export const runtime = "nodejs";

/** Strip internal out-of-band fields (keys starting with "_") from candidates. */
function sanitizeCandidate(c: ExtractedCandidate): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) {
    if (k.startsWith("_")) continue;
    out[k] = v;
  }
  return out;
}

/**
 * POST /api/evidence/notes/extract
 * Body: { "note": string, "node_id"?: string, "sampled_at"?: string }
 * Deterministic note-to-readings extraction. NO DB WRITE — candidates are
 * returned for operator review before any sealing decision.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON", reason: "request body must be valid JSON" }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;

  const note = typeof b.note === "string" ? b.note : "";
  if (note.trim().length === 0) {
    return NextResponse.json({ error: "REJECTED_EMPTY_NOTE" }, { status: 400 });
  }

  let nodeId: string | undefined = undefined;
  if (b.node_id !== undefined && b.node_id !== null) {
    if (typeof b.node_id !== "string" || b.node_id.trim().length === 0) {
      return NextResponse.json(
        { error: "REJECTED_INVALID_NODE", reason: "node_id must be a non-empty string when provided" },
        { status: 400 }
      );
    }
    nodeId = b.node_id.trim();
  }

  let sampledAt: string | null = null;
  if (b.sampled_at !== undefined && b.sampled_at !== null) {
    if (typeof b.sampled_at !== "string") {
      return NextResponse.json({ error: "REJECTED_INVALID_SAMPLED_AT" }, { status: 400 });
    }
    const d = new Date(b.sampled_at);
    if (Number.isNaN(d.getTime())) {
      return NextResponse.json({ error: "REJECTED_INVALID_SAMPLED_AT" }, { status: 400 });
    }
    sampledAt = d.toISOString();
  }

  const candidates = extractReadings(note, { nodeId, sampledAt });
  return NextResponse.json({
    extracted: candidates.map(sanitizeCandidate),
    count: candidates.length,
  });
}
