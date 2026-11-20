// POST /api/hydro/ingest — real sensor push (LIVE production path)
//
// The hydro-gateway hardware (or the ops manual-push form in the UI) POSTs
// acoustic + pressure here. The engine stamps state.lastGoodAt so the 15s
// fail-closed window resets, recomputes the Bayesian posterior, and appends
// a HydroIngestLog row (WORM, append-only).
//
// In LIVE mode: a posterior that crosses the threshold auto-triggers a real
// HydroEvent — the gateway owns the decision (a real sensor spike fires the
// event, the camera CONFIRMS it). In SIM mode the ingest is logged but does
// not auto-trigger (the operator uses the explicit FORCE TRIGGER control).
//
// Body: { acousticDb: number, pressureKpa: number, source?: string }
import { fail, ok } from '@/lib/kariega/server'
import { getOperationalMode, ingestSensor, tick, triggerEvent } from '@/lib/hydro/engine'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  await tick() // heartbeat — in LIVE this does NOT fabricate, just updates lastTickAt
  let body: { acousticDb?: number; pressureKpa?: number; source?: string }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return fail('body must be JSON: { acousticDb: number, pressureKpa: number, source?: string }', 400)
  }
  const { acousticDb, pressureKpa, source } = body
  if (typeof acousticDb !== 'number' || typeof pressureKpa !== 'number') {
    return fail('acousticDb and pressureKpa must be numbers', 400)
  }

  const operationalMode = getOperationalMode()
  const { posterior, live } = await ingestSensor(
    acousticDb,
    pressureKpa,
    source ?? 'hydro-gateway-01',
  )

  // In LIVE mode the gateway owns the decision: a real sensor spike that
  // crosses the posterior threshold auto-creates a HydroEvent (PENDING until
  // the ESP32-S3-CAM POSTs frames to /api/hydro/camera). In SIM mode the
  // operator uses the explicit FORCE TRIGGER control — no auto-trigger.
  let event: Awaited<ReturnType<typeof triggerEvent>>['event'] | undefined
  let autoTriggerReason: string | undefined
  if (operationalMode === 'LIVE') {
    const trig = await triggerEvent(false)
    if (trig.triggered) {
      event = trig.event
    } else {
      autoTriggerReason = trig.reason
    }
  }

  return ok({
    ok: true,
    data: {
      posterior,
      live,
      operationalMode,
      autoTriggered: !!event,
      autoTriggerReason,
      event,
    },
  })
}
