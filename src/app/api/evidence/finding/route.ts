import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  canonicalJson,
  computeChainHash,
  GENESIS_HASH,
} from "@/lib/estate/chain";
import {
  chainEligible,
  validateFinding,
  type Finding,
} from "@/lib/estate/finding-schema";

/**
 * VVU ESTATE - Phase 1: the Finding gate.
 *
 * POST /api/evidence/finding
 *   Body: a Finding (urn:vvu:schema:finding:0.1.0).
 *   - INVALID finding  -> 422 FINDING_REJECTED (it cannot be created - the
 *     exit criterion of Phase 1).
 *   - Valid finding    -> stored as a Finding row (candidate/captured/failed
 *     never touch the chain).
 *   - Chain-ELIGIBLE   -> (reproduced + production + attestation valid +
 *     cross_check reproduced) -> sealed into the WORM EdgeEvent chain as a
 *     finding.commit link inside a transaction, and the row records chainSeq.
 *
 * GET /api/evidence/finding
 *   Lists findings with their provenance labels (Phase 0 four-state) and
 *   chain status. Read-only.
 *
 * POPIA: only the artifact hash + claim text enter the chain payload - the
 * personal_data_ref and full payload stay in the deletable store.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SealResult {
  seq: number;
  chainHash: string;
}

/**
 * Seal one chain-eligible finding into the WORM chain inside a transaction:
 * re-read max seq, link to current head, hash, append.
 */
async function sealFindingCommit(f: Finding): Promise<SealResult> {
  return db.$transaction(async (tx) => {
    const maxAgg = await tx.edgeEvent.aggregate({ _max: { seq: true } });
    const maxSeq = maxAgg._max.seq ?? 0;
    let prevHash = GENESIS_HASH;
    if (maxSeq > 0) {
      const head = await tx.edgeEvent.findUnique({ where: { seq: maxSeq } });
      if (!head) throw new Error("chain head missing - fail-closed abort");
      prevHash = head.chainHash;
    }
    const seq = maxSeq + 1;
    const receivedAtIso = new Date().toISOString();
    // The chain payload carries ONLY the commitments: finding id, claim,
    // artifact hash, asset, provenance labels. No personal data, no raw
    // artifact bytes (POPIA + garbage-in guard).
    const chainPayload = {
      finding_id: f.finding_id,
      claim: f.claim.statement.slice(0, 2000),
      asset_id: f.asset_anchor.asset_id,
      asset_type: f.asset_anchor.asset_type,
      artifact_hash: f.artifact.hash,
      source_type: f.provenance.source_type,
      environment: f.provenance.environment,
      status: f.status,
    };
    const chainHash = computeChainHash({
      prevHash,
      seq,
      nodeId: `FINDING-${f.asset_anchor.asset_id}`.slice(0, 120),
      kind: "finding.commit",
      payload: chainPayload,
      receivedAt: receivedAtIso,
    });
    await tx.edgeEvent.create({
      data: {
        seq,
        nodeId: `FINDING-${f.asset_anchor.asset_id}`.slice(0, 120),
        kind: "finding.commit",
        payload: canonicalJson(chainPayload),
        source: "finding-gate",
        receivedAt: new Date(receivedAtIso),
        sampledAt: f.timestamp ? new Date(f.timestamp) : null,
        edgeSeq: null,
        prevHash,
        chainHash,
      },
    });
    return { seq, chainHash };
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }

  // - The gate: an invalid finding cannot be created ----------------------
  const v = validateFinding(body);
  if (!v.ok) {
    return NextResponse.json(
      { ok: false, error: "FINDING_REJECTED", code: v.code, detail: v.reason },
      { status: 422 },
    );
  }
  const f = body as Finding;

  // Idempotency: same finding_id cannot be re-created.
  const existing = await db.finding.findUnique({ where: { findingId: f.finding_id } });
  if (existing) {
    return NextResponse.json(
      { ok: false, error: "FINDING_EXISTS", findingId: f.finding_id },
      { status: 409 },
    );
  }

  // - Chain eligibility - the garbage-in guard ----------------------------
  const elig = chainEligible(f);
  let seal: SealResult | null = null;
  if (elig.eligible) {
    try {
      seal = await sealFindingCommit(f);
    } catch (e) {
      return NextResponse.json(
        {
          ok: false,
          error: "CHAIN_SEAL_FAILED",
          detail: e instanceof Error ? e.message.slice(0, 300) : "seal transaction failed",
        },
        { status: 500 },
      );
    }
  }

  // - Persist (candidate/captured/failed stay out of the chain) -----------
  const row = await db.finding.create({
    data: {
      findingId: f.finding_id,
      status: f.status,
      sourceType: f.provenance.source_type,
      environment: f.provenance.environment,
      claimStmt: f.claim.statement.slice(0, 2000),
      assetId: f.asset_anchor.asset_id,
      artifactHash: f.artifact.hash,
      payload: canonicalJson(f),
      chainSeq: seal?.seq ?? null,
      chainHash: seal?.chainHash ?? null,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      findingId: row.findingId,
      status: row.status,
      provenanceLabel: f.provenance.source_type.toUpperCase(),
      chainCommitted: seal !== null,
      chainSeq: seal?.seq ?? null,
      chainHash: seal?.chainHash ?? null,
      eligibility: elig.reason,
    },
    { status: seal ? 201 : 200 },
  );
}

export async function GET(req: NextRequest) {
  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit") ?? 50) || 50, 200);
  const statusFilter = req.nextUrl.searchParams.get("status");
  const rows = await db.finding.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    ...(statusFilter ? { where: { status: statusFilter } } : {}),
  });
  return NextResponse.json({
    ok: true,
    count: rows.length,
    findings: rows.map((r) => ({
      findingId: r.findingId,
      status: r.status,
      provenanceLabel: r.sourceType.toUpperCase(),
      environment: r.environment,
      claim: r.claimStmt.slice(0, 200),
      assetId: r.assetId,
      artifactHash: r.artifactHash,
      chainCommitted: r.chainSeq != null,
      chainSeq: r.chainSeq,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}
