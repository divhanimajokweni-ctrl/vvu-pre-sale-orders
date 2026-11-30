// POST /api/hydro/trigger — posterior gate → MQTT event → camera burst → fused decision
// body: { force?: boolean } — force bypasses the threshold gate (still records posterior)
import { ok } from '@/lib/kariega/server'
import { tick, triggerEvent } from '@/lib/hydro/engine'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  await tick()
  let force = false
  try {
    const body = (await req.json()) as { force?: boolean }
    force = body.force === true
  } catch {
    // no body — normal gated trigger
  }
  const result = await triggerEvent(force)
  if (!result.triggered) {
    return ok({ ok: true, data: { triggered: false, reason: result.reason, posterior: result.posterior } })
  }
  return ok({ ok: true, data: { triggered: true, event: result.event } })
}
