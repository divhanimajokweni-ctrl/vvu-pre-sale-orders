// POST /api/outreach/contact — stage transition (NEW|DRAFTED|TOUCHED|ENGAGED|RETIRED)
import { setStage } from '@/lib/outreach/engine'
import { fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { contactId?: string; stage?: string }
    if (!body.contactId || !body.stage) return fail('contactId and stage are required', 400)
    const action = await setStage(body.contactId, body.stage)
    return ok({ ok: true, data: action })
  } catch (e) {
    return fail(`outreach stage change failed: ${String(e)}`, 400)
  }
}
