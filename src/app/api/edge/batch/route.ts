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
import type { ContractIssue } from "@/lib/estate/contract";

export const runtime = "nodejs";

const EDGE_KEY_SETTING = "EDGE_INGEST_KEY";
/** If a batch event's sampled_at trails the previously sealed sampled_at by
 *  more than this, it is flagged offline_backlog:true (transparent reconciliation). */
const OFFLINE_BACKLOG_THRESHOLD_MS = 3600 * 1000;

function keysMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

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
 * POST /api/edge/batch — store-and-forward reconciliation boundary.
 *
 * Phase 0 refactor: every event is validated through validateEdgeEventV1
 * (the single contract gate). Rejections are per-item, carry field-level
 * issues, and never break the chain — the queue order is preserved.
 */
export async function POST(req: Request) {
  // 1) Edge key auth.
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
  const b = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(b.events)) {
    return NextResponse.json({ error: "INVALID_BODY", reason: "events must be an array" }, { status: 400 });
  }
  if (b.events.length === 0) {
    return NextResponse.json({ error: "REJECTED_EMPTY_BATCH" }, { status: 400 });
  }

  // 3) Initial "previous sealed sampled_at" — latest sampled_at currently in the chain.
  const lastSampled = await db.edgeEvent.findFirst({
    where: { sampledAt: { not: null } },
    orderBy: { seq: "desc" },
    select: { sampledAt: true },
  });
  let lastSampledMs: number | null = lastSampled?.sampledAt ? new Date(lastSampled.sampledAt).getTime() : null;

  // 4) Process events IN ARRAY ORDER; rejections never break the chain.
  const rejected: { index: number; error: string; code: string; issues: ContractIssue[] }[] = [];
  let ingestedCount = 0;
  let seqStart: number | null = null;
  let seqEnd: number | null = null;
  let terminalChainHash: string | null = null;

  for (let i = 0; i < b.events.length; i++) {
    const raw = b.events[i];
    const packetHash = sha256Hex(canonicalJson(raw));
    const verdict = validateEdgeEventV1(raw);
    if (!verdict.ok) {
      rejected.push({ index: i, error: verdict.reason, code: verdict.code, issues: verdict.issues });
      await logVerdict({
        verdict: "REJECTED",
        codes: [verdict.code],
        nodeId: null,
        kind: null,
        issues: verdict.issues,
        packetHash,
      });
      continue;
    }
    const event = verdict.event;

    // Temporal delay detection: flag offline_backlog BEFORE hashing.
    if (
      event.sampled_at !== null &&
      lastSampledMs !== null &&
      lastSampledMs - new Date(event.sampled_at).getTime() > OFFLINE_BACKLOG_THRESHOLD_MS
    ) {
      event.payload.offline_backlog = true;
    }

    try {
      const sealed = await db.$transaction(async (tx) => {
        const maxAgg = await tx.edgeEvent.aggregate({ _max: { seq: true } });
        const maxSeq = maxAgg._max.seq ?? 0;
        let prevHash = GENESIS_HASH;
        if (maxSeq > 0) {
          const head = await tx.edgeEvent.findUnique({ where: { seq: maxSeq } });
          if (!head) throw new Error("chain head missing — fail-closed abort");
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
        return { seq, chainHash, receivedAtIso };
      });

      await logVerdict({
        verdict: "SEALED",
        codes: ["OK"],
        nodeId: event.node_id,
        kind: event.kind,
        issues: [],
        packetHash,
      });

      ingestedCount++;
      if (seqStart === null) seqStart = sealed.seq;
      seqEnd = sealed.seq;
      terminalChainHash = sealed.chainHash;
      if (event.sampled_at !== null) lastSampledMs = new Date(event.sampled_at).getTime();
    } catch {
      rejected.push({
        index: i,
        error: "event could not be sealed into the chain",
        code: "SEAL_FAILED",
        issues: [],
      });
      await logVerdict({
        verdict: "REJECTED",
        codes: ["SEAL_FAILED"],
        nodeId: event.node_id,
        kind: event.kind,
        issues: [],
        packetHash,
      });
    }
  }

  // 5) Terminal hash fallback when nothing new was sealed.
  if (terminalChainHash === null) {
    const head = await db.edgeEvent.findFirst({ orderBy: { seq: "desc" }, select: { chainHash: true } });
    terminalChainHash = head?.chainHash ?? null;
  }

  return NextResponse.json({
    status: "sealed",
    ingested_count: ingestedCount,
    rejected,
    seq_start: seqStart,
    seq_end: seqEnd,
    terminal_chain_hash: terminalChainHash,
    contract: `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
  });
}
