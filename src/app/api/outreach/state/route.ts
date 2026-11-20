// GET /api/outreach/state — full outreach pipeline snapshot (seeds on first call)
import { getOutreachState } from '@/lib/outreach/engine'
import { fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const state = await getOutreachState()
    return ok({ ok: true, data: state })
  } catch (e) {
    return fail(`outreach engine error: ${String(e)}`, 500)
  }
}
