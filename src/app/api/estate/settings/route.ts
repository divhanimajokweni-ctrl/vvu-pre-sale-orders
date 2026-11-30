import { NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { COMPLIANCE_STANDARDS } from "@/lib/estate/chain";

export const runtime = "nodejs";

const EDGE_KEY_SETTING = "EDGE_INGEST_KEY";

function newEdgeKey(): string {
  return "vvu_edge_" + randomBytes(24).toString("hex");
}

async function getOrProvisionKey(): Promise<string> {
  const existing = await db.estateSetting.findUnique({ where: { key: EDGE_KEY_SETTING } });
  if (existing) return existing.value;
  const generated = newEdgeKey();
  const row = await db.estateSetting.upsert({
    where: { key: EDGE_KEY_SETTING },
    create: { key: EDGE_KEY_SETTING, value: generated },
    update: {},
  });
  return row.value;
}

/** GET /api/estate/settings — key presence + preview (never the full key). */
export async function GET() {
  try {
    const key = await getOrProvisionKey();
    return NextResponse.json({
      edge_key_set: true,
      edge_key_preview: `vvu_edge_\u2026${key.slice(-4)}`,
      compliance: [...COMPLIANCE_STANDARDS],
    });
  } catch (err) {
    return NextResponse.json(
      { error: "SETTINGS_FAILED", reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}

const actionSchema = z.object({ action: z.string() });

/**
 * POST /api/estate/settings { action: "reveal" | "rotate" }
 * reveal -> full key; rotate -> new key generated + stored.
 */
export async function POST(req: Request) {
  try {
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return NextResponse.json({ error: "INVALID_JSON", reason: "request body must be valid JSON" }, { status: 400 });
    }
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID_BODY", reason: 'body must be {"action":"reveal"|"rotate"}' },
        { status: 400 }
      );
    }

    if (parsed.data.action === "reveal") {
      const key = await getOrProvisionKey();
      return NextResponse.json({ edge_key: key });
    }

    if (parsed.data.action === "rotate") {
      const generated = newEdgeKey();
      await db.estateSetting.upsert({
        where: { key: EDGE_KEY_SETTING },
        create: { key: EDGE_KEY_SETTING, value: generated },
        update: { value: generated },
      });
      return NextResponse.json({ edge_key: generated, rotated: true });
    }

    return NextResponse.json(
      { error: "UNKNOWN_ACTION", reason: `unknown action "${parsed.data.action}" — expected "reveal" or "rotate"` },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: "SETTINGS_FAILED", reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}
