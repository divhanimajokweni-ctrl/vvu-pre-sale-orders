import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";

export const runtime = "nodejs";

const VERDICTS = ["SUPPORTED", "PARTIAL", "UNSUPPORTED"] as const;
type Verdict = (typeof VERDICTS)[number];

interface WorkflowNote {
  at: string;
  note: string;
  author: string;
}

function parseNotes(raw: string): WorkflowNote[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as WorkflowNote[];
    return [];
  } catch {
    return [];
  }
}

function parseLinkedSeqs(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((n): n is number => typeof n === "number");
    return [];
  } catch {
    return [];
  }
}

function parseGaps(raw: string): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as Array<Record<string, unknown>>;
    return [];
  } catch {
    return [];
  }
}

function serializeItem(item: {
  id: string;
  stage: string;
  claim: string;
  linkedSeqs: string;
  reviewId: string | null;
  verdict: string | null;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: item.id,
    stage: item.stage,
    claim: item.claim,
    linked_seqs: parseLinkedSeqs(item.linkedSeqs),
    review_id: item.reviewId,
    verdict: item.verdict,
    notes: parseNotes(item.notes),
    created_at: new Date(item.createdAt).toISOString(),
    updated_at: new Date(item.updatedAt).toISOString(),
  };
}

/** GET /api/evidence/workflow — all items DESC by updatedAt. */
export async function GET() {
  try {
    const items = await db.workflowItem.findMany({ orderBy: { updatedAt: "desc" } });
    return NextResponse.json({ items: items.map(serializeItem) });
  } catch (err) {
    return NextResponse.json(
      { error: "QUERY_FAILED", reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}

/** POST /api/evidence/workflow { claim, linked_seqs } — create INGESTED item. */
export async function POST(req: Request) {
  const bodySchema = z.object({
    claim: z.string().min(1),
    linked_seqs: z.array(z.number().int().positive()).optional(),
  });
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON", reason: "request body must be valid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_BODY", reason: "claim (non-empty string) required; linked_seqs must be an array of positive integers" },
      { status: 400 }
    );
  }
  const linkedSeqs = Array.from(new Set(parsed.data.linked_seqs ?? [])).sort((a, b) => a - b);
  const created = await db.workflowItem.create({
    data: {
      stage: "INGESTED",
      claim: parsed.data.claim.trim(),
      linkedSeqs: JSON.stringify(linkedSeqs),
      notes: "[]",
    },
  });
  return NextResponse.json(serializeItem(created), { status: 201 });
}

const patchSchema = z.object({
  id: z.string().min(1),
  action: z.string(),
  note: z.string().optional(),
  author: z.string().optional(),
  review_id: z.string().optional(),
  verdict: z.string().optional(),
  gaps: z.array(z.unknown()).optional(),
});

/** Count open high gaps in a gaps matrix. */
function openHighGaps(gaps: Array<Record<string, unknown>>): number {
  return gaps.filter(
    (g) => g.severity === "high" && (g.status === undefined || g.status === "OPEN")
  ).length;
}

/**
 * PATCH /api/evidence/workflow — lifecycle transitions (fail-closed).
 * Actions: submit_review | apply_verdict | add_note | seal
 */
export async function PATCH(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON", reason: "request body must be valid JSON" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_BODY", reason: "id (string) and action (string) required" },
      { status: 400 }
    );
  }
  const { id, action } = parsed.data;

  const item = await db.workflowItem.findUnique({ where: { id } });
  if (!item) {
    return NextResponse.json({ error: "WORKFLOW_ITEM_NOT_FOUND" }, { status: 404 });
  }

  if (action === "submit_review") {
    if (item.stage !== "INGESTED") {
      return NextResponse.json(
        { error: "INVALID_STAGE_TRANSITION", reason: `submit_review requires stage INGESTED (current: ${item.stage})` },
        { status: 409 }
      );
    }
    const updated = await db.workflowItem.update({ where: { id }, data: { stage: "GAP_REVIEW_PENDING" } });
    return NextResponse.json(serializeItem(updated));
  }

  if (action === "apply_verdict") {
    if (item.stage !== "GAP_REVIEW_PENDING") {
      return NextResponse.json(
        { error: "INVALID_STAGE_TRANSITION", reason: `apply_verdict requires stage GAP_REVIEW_PENDING (current: ${item.stage})` },
        { status: 409 }
      );
    }
    const reviewId = parsed.data.review_id;
    const verdict = parsed.data.verdict;
    if (!verdict || !VERDICTS.includes(verdict as Verdict)) {
      return NextResponse.json(
        { error: "INVALID_VERDICT", reason: `verdict must be one of ${VERDICTS.join(" | ")}` },
        { status: 400 }
      );
    }
    if (!reviewId) {
      return NextResponse.json(
        { error: "REVIEW_NOT_FOUND", reason: "review_id required to bind a verdict" },
        { status: 400 }
      );
    }
    const review = await db.gapReview.findUnique({ where: { id: reviewId } });
    if (!review) {
      return NextResponse.json({ error: "REVIEW_NOT_FOUND" }, { status: 400 });
    }
    // Fail-closed: derive gap state from the authoritative stored review,
    // not from the caller-supplied gaps array.
    const openHigh = openHighGaps(parseGaps(review.gaps));
    const nextStage =
      verdict !== "SUPPORTED" || openHigh > 0 ? "REMEDIATION_REQUIRED" : "SEALED";
    const updated = await db.workflowItem.update({
      where: { id },
      data: { stage: nextStage, reviewId, verdict },
    });
    return NextResponse.json(serializeItem(updated));
  }

  if (action === "add_note") {
    const note = parsed.data.note;
    if (typeof note !== "string" || note.trim().length === 0) {
      return NextResponse.json({ error: "INVALID_NOTE", reason: "note required (non-empty string)" }, { status: 400 });
    }
    const author = parsed.data.author && parsed.data.author.length > 0 ? parsed.data.author : "estate-operator";
    const notes = parseNotes(item.notes);
    notes.push({ at: new Date().toISOString(), note: note.trim().slice(0, 2000), author });
    const updated = await db.workflowItem.update({
      where: { id },
      data: { notes: JSON.stringify(notes) },
    });
    return NextResponse.json(serializeItem(updated));
  }

  if (action === "seal") {
    if (item.stage !== "REMEDIATION_REQUIRED") {
      return NextResponse.json(
        { error: "SEAL_BLOCKED", reason: `seal requires stage REMEDIATION_REQUIRED (current: ${item.stage})` },
        { status: 409 }
      );
    }
    const notes = parseNotes(item.notes);
    if (notes.length < 1) {
      return NextResponse.json(
        { error: "SEAL_BLOCKED", reason: "remediation log is empty — at least one remediation note is required before sealing" },
        { status: 409 }
      );
    }
    if (item.verdict === "SUPPORTED") {
      const updated = await db.workflowItem.update({ where: { id }, data: { stage: "SEALED" } });
      return NextResponse.json(serializeItem(updated));
    }
    // Fail-closed: verify gap state from the bound review only.
    if (!item.reviewId) {
      return NextResponse.json(
        { error: "SEAL_BLOCKED", reason: "no review bound to this item — cannot verify open high gaps (fail-closed)" },
        { status: 409 }
      );
    }
    const review = await db.gapReview.findUnique({ where: { id: item.reviewId } });
    if (!review) {
      return NextResponse.json(
        { error: "SEAL_BLOCKED", reason: "bound review no longer resolvable — cannot verify open high gaps (fail-closed)" },
        { status: 409 }
      );
    }
    const openHigh = openHighGaps(parseGaps(review.gaps));
    if (openHigh > 0) {
      return NextResponse.json(
        { error: "SEAL_BLOCKED", reason: `${openHigh} open high gap(s) remain in the latest verdict — remediation required` },
        { status: 409 }
      );
    }
    const updated = await db.workflowItem.update({ where: { id }, data: { stage: "SEALED" } });
    return NextResponse.json(serializeItem(updated));
  }

  return NextResponse.json(
    { error: "UNKNOWN_ACTION", reason: `unknown action "${action}"` },
    { status: 400 }
  );
}
