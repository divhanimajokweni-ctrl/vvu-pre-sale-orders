// GET /api/hydro/state — gateway snapshot (sensors, posterior, config, chain head)
import { ok } from '@/lib/kariega/server'
import { getState, tick } from '@/lib/hydro/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  await tick()
  return ok({ ok: true, data: await getState() })
}
