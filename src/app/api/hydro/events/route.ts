// GET /api/hydro/events?limit=20 — WORM ledger (append-only, hash-chained)
import { ok } from '@/lib/kariega/server'
import { recentEvents, tick } from '@/lib/hydro/engine'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  await tick()
  const url = new URL(req.url)
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 20))
  return ok({ ok: true, data: await recentEvents(limit) })
}
