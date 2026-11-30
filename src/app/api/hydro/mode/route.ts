// POST /api/hydro/mode — switch the Hydro-Gateway operational mode (SIM | LIVE).
// Class A only in the UI; this endpoint is the server-side write that persists
// the mode to HydroConfig so every route/module instance agrees on the mode.
import { setOperationalMode, tick } from '@/lib/hydro/engine'
import { fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  await tick()
  let body: { mode?: string }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return fail('body must be JSON: { mode: "SIM" | "LIVE" }', 400)
  }
  const mode = body.mode
  if (mode !== 'SIM' && mode !== 'LIVE') {
    return fail('mode must be "SIM" or "LIVE"', 400)
  }
  await setOperationalMode(mode)
  return ok({ operationalMode: mode })
}
