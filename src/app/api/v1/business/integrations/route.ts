// GET /api/v1/business/integrations — the Integration Hub status board.

import { db } from '@/lib/db'
import { ensureBusinessSeed } from '@/lib/business/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  await ensureBusinessSeed()
  const rows = await db.integration.findMany({ orderBy: { id: 'asc' } })
  return Response.json({
    ok: true,
    integrations: rows.map((i) => ({
      id: i.id,
      provider: i.provider,
      category: i.category,
      status: i.status,
      lastSyncAt: i.lastSyncAt?.toISOString() ?? null,
      lastResult: i.lastResult,
    })),
  })
}
