import { NextResponse } from "next/server";
import { edgeEventJsonSchemaV1, CONTRACT_ID, CONTRACT_VERSION_STRING } from "@/lib/estate/contract";

export const runtime = "nodejs";

/**
 * GET /api/contracts/edge-event-v1
 *
 * The machine-readable contract document (JSON Schema draft 2020-12).
 * Edge nodes fetch this at boot and pin it; CI gates run against it.
 * Content-Type: application/schema+json per draft convention.
 */
export async function GET() {
  const doc = edgeEventJsonSchemaV1();
  return NextResponse.json(doc, {
    headers: {
      "Content-Type": "application/schema+json; charset=utf-8",
      "X-VVU-Contract": `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
      "Cache-Control": "no-store",
    },
  });
}
