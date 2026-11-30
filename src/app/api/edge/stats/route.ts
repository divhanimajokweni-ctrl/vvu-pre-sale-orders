import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { GENESIS_HASH } from "@/lib/estate/chain";
import { verifyEventRows, countModalities, type AuditEventRow } from "@/lib/estate/audit";

export const runtime = "nodejs";

const ZERO_MODALITIES = { acoustic_db: 0, flow_lpm: 0, vibration_hz: 0, device_gps: 0, operator_notes: 0 };

/**
 * Shell-facing integrity summary. NEVER 500s: any internal failure degrades to
 * integrity "UNKNOWN" with HTTP 200 so the operator shell keeps polling.
 */
export async function GET() {
  try {
    const rows: AuditEventRow[] = await db.edgeEvent.findMany({ orderBy: { seq: "asc" } });
    const total = rows.length;

    if (total === 0) {
      return NextResponse.json({
        total: 0,
        seqEnd: null,
        genesisHash: GENESIS_HASH,
        terminalHash: null,
        lastReceivedAt: null,
        integrity: "EMPTY",
        nodes: [],
        modalities: ZERO_MODALITIES,
        hardwareRatio: null,
      });
    }

    const verification = verifyEventRows(rows);
    const last = rows[rows.length - 1];

    const nodeMap = new Map<string, { count: number; lastSeen: number }>();
    let hwCount = 0;
    let lastReceivedMs = 0;
    for (const r of rows) {
      const entry = nodeMap.get(r.nodeId) ?? { count: 0, lastSeen: 0 };
      entry.count += 1;
      const ms = new Date(r.receivedAt).getTime();
      if (ms > entry.lastSeen) entry.lastSeen = ms;
      if (ms > lastReceivedMs) lastReceivedMs = ms;
      nodeMap.set(r.nodeId, entry);
      if (r.source === "hardware-attested") hwCount += 1;
    }
    const nodes = Array.from(nodeMap.entries())
      .sort((a, b) => (b[1].count - a[1].count) || (a[0] < b[0] ? -1 : 1))
      .map(([nodeId, v]) => ({
        nodeId,
        count: v.count,
        lastSeen: new Date(v.lastSeen).toISOString(),
      }));

    return NextResponse.json({
      total,
      seqEnd: last.seq,
      genesisHash: GENESIS_HASH,
      terminalHash: verification.terminalHash,
      lastReceivedAt: lastReceivedMs > 0 ? new Date(lastReceivedMs).toISOString() : null,
      integrity: verification.verdict === "TAMPER_DETECTED" ? "TAMPER_DETECTED" : "VERIFIED_UNBROKEN",
      nodes,
      modalities: countModalities(rows),
      hardwareRatio: hwCount / total,
    });
  } catch {
    return NextResponse.json({
      total: 0,
      seqEnd: null,
      genesisHash: GENESIS_HASH,
      terminalHash: null,
      lastReceivedAt: null,
      integrity: "UNKNOWN",
      nodes: [],
      modalities: ZERO_MODALITIES,
      hardwareRatio: null,
    });
  }
}
