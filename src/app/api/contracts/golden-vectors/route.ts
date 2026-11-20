import { NextResponse } from "next/server";
import { CONTRACT_ID, CONTRACT_VERSION_STRING } from "@/lib/estate/contract";
import { goldenVectorsV1 } from "@/lib/estate/golden-vectors";

export const runtime = "nodejs";

/**
 * GET /api/contracts/golden-vectors
 *
 * The 12-fixture Phase 0 suite. Timestamps are generated fresh per request
 * so seal vectors never collide with the future-skew guard.
 */
export async function GET() {
  return NextResponse.json({
    contract: `${CONTRACT_ID}/${CONTRACT_VERSION_STRING}`,
    count: goldenVectorsV1().length,
    vectors: goldenVectorsV1(),
  });
}
