import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canonicalJson, sha256Hex } from "@/lib/estate/chain";
import {
  CONTRACT_ID,
  CONTRACT_VERSION_STRING,
  validateEdgeEventV1,
} from "@/lib/estate/contract";

export const runtime = "nodejs";

/**
 * POST /api/contracts/validate — DRY-RUN contract gate.
 *
 * Validates one edge-event packet against vvu.edge-event v1 WITHOUT
 * touching the WORM ledger. The verdict is logged to ContractVerdictLog
 * (dryRun: true) so the Phase 0 observability plane sees every rehearsal.
 *
 * Body: the raw packet itself, or { "packet": <raw> }.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        valid: false,
        code: "INVALID_JSON",
        reason: "request body must be valid JSON",
        issues: [],
        contract: `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
      },
      { status: 400 }
    );
  }

  // Accept both bare packets and { packet: ... } wrappers.
  let packet: unknown = body;
  if (body !== null && typeof body === "object" && !Array.isArray(body)) {
    const o = body as Record<string, unknown>;
    if ("packet" in o) packet = o.packet;
  }

  const packetHash = sha256Hex(canonicalJson(packet));
  const verdict = validateEdgeEventV1(packet);

  try {
    await db.contractVerdictLog.create({
      data: {
        verdict: verdict.ok ? "DRY_VALID" : "DRY_REJECTED",
        codes: JSON.stringify(verdict.ok ? ["OK"] : [verdict.code]),
        nodeId: verdict.ok ? verdict.event.node_id : extractNodeId(packet),
        kind: verdict.ok ? verdict.event.kind : extractKind(packet),
        issues: JSON.stringify(verdict.ok ? [] : verdict.issues),
        packetHash,
        dryRun: true,
      },
    });
  } catch (err) {
    // Observability must never block the verdict path.
    console.error("[contracts/validate] verdict log write failed:", err instanceof Error ? err.message : err);
  }

  if (verdict.ok) {
    return NextResponse.json({
      valid: true,
      contract: `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
      event: {
        node_id: verdict.event.node_id,
        kind: verdict.event.kind,
        payload: verdict.event.payload,
        source: verdict.event.source,
        sampled_at: verdict.event.sampled_at,
        edge_seq: verdict.event.edge_seq,
        node_signature: verdict.event.node_signature,
      },
      warnings: verdict.warnings,
      packet_hash: packetHash,
    });
  }

  return NextResponse.json(
    {
      valid: false,
      code: verdict.code,
      reason: verdict.reason,
      issues: verdict.issues,
      http_status: verdict.httpStatus,
      contract: `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
      packet_hash: packetHash,
    },
    { status: 200 } // dry-run: HTTP reports the probe, not the simulated verdict
  );
}

function extractNodeId(packet: unknown): string | null {
  if (packet !== null && typeof packet === "object" && !Array.isArray(packet)) {
    const v = (packet as Record<string, unknown>).node_id;
    if (typeof v === "string") return v.slice(0, 120);
  }
  return null;
}

function extractKind(packet: unknown): string | null {
  if (packet !== null && typeof packet === "object" && !Array.isArray(packet)) {
    const v = (packet as Record<string, unknown>).kind;
    if (typeof v === "string") return v.slice(0, 120);
  }
  return null;
}
