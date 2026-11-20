// POST /api/outreach/touch — record a manual touch (EMAIL|WHATSAPP|LINKEDIN)
import { recordTouch } from '@/lib/outreach/engine'
import { fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { contactId?: string; channel?: string }
    if (!body.contactId || !body.channel) return fail('contactId and channel are required', 400)
    const action = await recordTouch(body.contactId, body.channel)
    return ok({ ok: true, data: action })
  } catch (e) {
    return fail(`outreach touch failed: ${String(e)}`, 400)
  }
}
