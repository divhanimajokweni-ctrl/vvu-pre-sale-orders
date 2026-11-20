// POST /api/hydro/inject — SIM scenario control: toggle leak injection
// body: { on: boolean }
import { fail, ok } from '@/lib/kariega/server'
import { injectLeak, tick } from '@/lib/hydro/engine'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  await tick()
  let on: boolean | undefined
  try {
    const body = (await req.json()) as { on?: boolean }
    on = body.on
  } catch {
    // fall through
  }
  if (typeof on !== 'boolean') return fail('body must be { on: boolean }', 400)
  return ok({ ok: true, data: injectLeak(on) })
}
