import { NextResponse } from "next/server";
import { timingSafeEqual, randomBytes } from "crypto";
import { db } from "@/lib/db";
import {
  GENESIS_HASH,
  canonicalJson,
  computeChainHash,
  sha256Hex,
} from "@/lib/estate/chain";
import {
  CONTRACT_ID,
  CONTRACT_VERSION_STRING,
  validateEdgeEventV1,
} from "@/lib/estate/contract";

export const runtime = "nodejs";

const EDGE_KEY_SETTING = "EDGE_INGEST_KEY";

function keysMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** Compare x-edge-key to EstateSetting EDGE_INGEST_KEY; auto-provision if absent. */
async function edgeKeyAuthorized(req: Request): Promise<boolean> {
  const provided = req.headers.get("x-edge-key") ?? "";
  let setting = await db.estateSetting.findUnique({ where: { key: EDGE_KEY_SETTING } });
  if (!setting) {
    const generated = "vvu_edge_" + randomBytes(24).toString("hex");
    setting = await db.estateSetting.upsert({
      where: { key: EDGE_KEY_SETTING },
      create: { key: EDGE_KEY_SETTING, value: generated },
      update: {},
    });
  }
  return provided.length > 0 && keysMatch(provided, setting.value);
}

/** Phase 0 observability: every boundary verdict is logged. */
async function logVerdict(input: {
  verdict: "SEALED" | "REJECTED";
  codes: string[];
  nodeId: string | null;
  kind: string | null;
  issues: unknown[];
  packetHash: string;
}): Promise<void> {
  try {
    await db.contractVerdictLog.create({
      data: {
        verdict: input.verdict,
        codes: JSON.stringify(input.codes),
        nodeId: input.nodeId,
        kind: input.kind,
        issues: JSON.stringify(input.issues),
        packetHash: input.packetHash,
        dryRun: false,
      },
    });
  } catch {
    // Observability must never block the seal path.
  }
}

/**
 * Seal one validated event into the WORM chain inside a transaction:
 * re-read max seq, link to current head, hash, append.
 */
async function sealEvent(event: {
  node_id: string;
  kind: string;
  payload: Record<string, unknown>;
  source: string;
  sampled_at: string | null;
  edge_seq: number | null;
}) {
  return db.$transaction(async (tx) => {
    const maxAgg = await tx.edgeEvent.aggregate({ _max: { seq: true } });
    const maxSeq = maxAgg._max.seq ?? 0;
    let prevHash = GENESIS_HASH;
    if (maxSeq > 0) {
      const head = await tx.edgeEvent.findUnique({ where: { seq: maxSeq } });
      if (!head) {
        throw new Error("chain head missing — fail-closed abort");
      }
      prevHash = head.chainHash;
    }
    const seq = maxSeq + 1;
    const receivedAtIso = new Date().toISOString();
    const chainHash = computeChainHash({
      prevHash,
      seq,
      nodeId: event.node_id,
      kind: event.kind,
      payload: event.payload,
      receivedAt: receivedAtIso,
    });
    await tx.edgeEvent.create({
      data: {
        seq,
        nodeId: event.node_id,
        kind: event.kind,
        payload: canonicalJson(event.payload),
        source: event.source,
        receivedAt: new Date(receivedAtIso),
        sampledAt: event.sampled_at ? new Date(event.sampled_at) : null,
        edgeSeq: event.edge_seq,
        prevHash,
        chainHash,
      },
    });
    return { seq, chainHash, prevHash, receivedAtIso };
  });
}

/**
 * POST /api/edge/ingest — the single-event boundary of vvu.edge-event v1.
 *
 * Phase 0 refactor: packet validation now delegates ENTIRELY to
 * validateEdgeEventV1 (src/lib/estate/contract.ts) — the same engine the
 * dry-run validator and the golden-vector suite exercise. There is no
 * second validation path.
 */
export async function POST(req: Request) {
  // 1) Edge key auth (fail-closed; provisions key on first ever call).
  let authorized = false;
  try {
    authorized = await edgeKeyAuthorized(req);
  } catch {
    return NextResponse.json({ error: "REJECTED_INVALID_EDGE_KEY" }, { status: 403 });
  }
  if (!authorized) {
    return NextResponse.json({ error: "REJECTED_INVALID_EDGE_KEY" }, { status: 403 });
  }

  // 2) Body parse.
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON", reason: "request body must be valid JSON" }, { status: 400 });
  }

  // 3) THE CONTRACT GATE (single validation path).
  const packetHash = sha256Hex(canonicalJson(body));
  const verdict = validateEdgeEventV1(body);
  if (!verdict.ok) {
    await logVerdict({
      verdict: "REJECTED",
      codes: [verdict.code],
      nodeId: null,
      kind: null,
      issues: verdict.issues,
      packetHash,
    });
    return NextResponse.json(
      {
        error: verdict.code,
        reason: verdict.reason,
        issues: verdict.issues,
        contract: `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
      },
      { status: verdict.httpStatus }
    );
  }
  const event = verdict.event;

  // 4) Seal into the chain.
  try {
    const sealed = await sealEvent(event);
    await logVerdict({
      verdict: "SEALED",
      codes: ["OK"],
      nodeId: event.node_id,
      kind: event.kind,
      issues: [],
      packetHash,
    });
    return NextResponse.json(
      {
        status: "sealed",
        seq: sealed.seq,
        chain_hash: sealed.chainHash,
        prev_hash: sealed.prevHash,
        received_at: sealed.receivedAtIso,
        contract: `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: "SEAL_FAILED", reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}
