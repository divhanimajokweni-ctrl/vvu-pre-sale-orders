// POST /api/outreach/draft — generate an AI first-touch draft (z-ai, server-side)
import { generateDraft } from '@/lib/outreach/engine'
import { fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { contactId?: string }
    if (!body.contactId) return fail('contactId is required', 400)
    const result = await generateDraft(body.contactId)
    return ok({ ok: true, data: result })
  } catch (e) {
    return fail(`outreach draft failed: ${String(e)}`, 500)
  }
}
