// GET /api/v1/business/state — the aggregate Command Center state:
// profile, Trust Gates, nodes (live temps), integrations, churn, lock state.
// Polled every 5s; sockets carry the sub-second wire.

import { buildBusinessState } from '@/lib/business/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const state = await buildBusinessState()
    return Response.json(state)
  } catch (err) {
    return Response.json({ ok: false, error: `business state failed: ${String(err)}` }, { status: 500 })
  }
}
