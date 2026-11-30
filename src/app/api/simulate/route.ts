// POST /api/simulate — SIM estate controls (fault injection / scenario controls)
// Every action here operates on the SIMULATED estate only — the demo estate is
// tagged SIM in the value, the ledger, and the UI (No-Primitives Law).
import { engineFetch, fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

const ACTIONS = ['fault', 'restore', 'leak-start', 'leak-stop', 'overcurrent-start', 'overcurrent-stop', 'drift-burst']

export async function POST(request: Request) {
  let body: { action?: string; target?: string }
  try { body = await request.json() } catch { return fail('invalid JSON body', 400) }
  const { action, target } = body
  if (!action || !ACTIONS.includes(action)) return fail(`unknown action ${action ?? '(none)'}`, 400)

  const result = await engineFetch<{ ok: boolean; message?: string; error?: string }>('/simulate', {
    method: 'POST',
    body: JSON.stringify({ action, target: target ?? '' }),
  })
  if (!result) return fail('estate engine unreachable', 503)
  return ok(result)
}
