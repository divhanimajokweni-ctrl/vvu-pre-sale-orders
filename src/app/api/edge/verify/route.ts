import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { GENESIS_HASH } from "@/lib/estate/chain";
import { verifyEventRows, type AuditEventRow } from "@/lib/estate/audit";

export const runtime = "nodejs";

/**
 * POST /api/edge/verify
 * Full chain re-verification from genesis: every hash recomputed, every
 * prev-link checked, seq continuity enforced. Fail-closed.
 */
export async function POST() {
  try {
    const rows: AuditEventRow[] = await db.edgeEvent.findMany({ orderBy: { seq: "asc" } });
    const v = verifyEventRows(rows);
    return NextResponse.json({
      verdict: v.verdict,
      checked_at: new Date().toISOString(),
      event_count: v.eventCount,
      genesis_hash: GENESIS_HASH,
      terminal_chain_hash: v.terminalHash,
      tampered_seq: v.tamperedSeq,
      first_invalid: v.firstInvalid,
    });
  } catch (err) {
    return NextResponse.json(
      {
        verdict: "TAMPER_DETECTED",
        checked_at: new Date().toISOString(),
        event_count: 0,
        genesis_hash: GENESIS_HASH,
        terminal_chain_hash: null,
        tampered_seq: null,
        first_invalid: null,
        error: err instanceof Error ? err.message : "verification failed",
      },
      { status: 500 }
    );
  }
}
