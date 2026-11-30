// POST /api/assets — operator actions on the estate
//   { action: 'ack', assetId }         — acknowledge recovery after FAIL_CLOSED
//   { action: 'reset-breaker', assetId } — reset a tripped breaker
// Recovery from FAIL_CLOSED is NEVER automatic — it requires this explicit
// operator acknowledgement (fail-closed doctrine).
import { engineFetch, fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let body: { action?: string; assetId?: string }
  try { body = await request.json() } catch { return fail('invalid JSON body', 400) }
  const { action, assetId } = body
  if (!action || !assetId) return fail('action and assetId are required', 400)

  const enginePath = action === 'ack' ? '/assets/ack' : action === 'reset-breaker' ? '/assets/reset-breaker' : null
  if (!enginePath) return fail(`unknown action ${action}`, 400)

  const result = await engineFetch<{ ok: boolean; message?: string; error?: string }>(enginePath, {
    method: 'POST',
    body: JSON.stringify({ assetId }),
  })
  if (!result) return fail('estate engine unreachable', 503)
  return ok(result)
}
