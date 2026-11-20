// POST /api/hydro/camera — real ESP32-S3-CAM frame upload (LIVE production path)
//
// Real ESP32-S3-CAM POSTs here with event id + frame index + JPEG. The
// classifier hook is pluggable via the `score` field: if provided, we trust
// it (the real ROCm inference runs upstream on the gateway or a GPU node);
// otherwise the engine derives a deterministic heuristic from the JPEG byte
// length as a placeholder (TODO: replace with the real ROCm classifier call).
//
// The JPEG image itself is NOT stored in SQLite (size) — only its byte length
// is logged as metadata. The frame is appended to HydroFrame (WORM, append-
// only), and the parent HydroEvent's visualScores JSON + fusedScore + decision
// are recomputed.
//
// Body: { eventId: string, frameIndex: number, score?: number, jpegBase64?: string, source?: string }
import { fail, ok } from '@/lib/kariega/server'
import { ingestCameraFrame, tick } from '@/lib/hydro/engine'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  await tick() // heartbeat — in LIVE this does NOT fabricate, just updates lastTickAt
  let body: {
    eventId?: string
    frameIndex?: number
    score?: number
    jpegBase64?: string
    source?: string
  }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return fail(
      'body must be JSON: { eventId: string, frameIndex: number, score?: number, jpegBase64?: string, source?: string }',
      400,
    )
  }
  const { eventId, frameIndex, score, jpegBase64, source } = body
  if (typeof eventId !== 'string' || !eventId) {
    return fail('eventId must be a non-empty string', 400)
  }
  if (typeof frameIndex !== 'number' || !Number.isInteger(frameIndex) || frameIndex < 1) {
    return fail('frameIndex must be a positive integer', 400)
  }

  // If a JPEG is provided, compute its byte length for the metadata log.
  // The image blob itself is NOT persisted (SQLite size discipline).
  let bytesLen: number | undefined
  if (typeof jpegBase64 === 'string' && jpegBase64.length > 0) {
    try {
      bytesLen = Buffer.byteLength(Buffer.from(jpegBase64, 'base64'))
    } catch {
      return fail('jpegBase64 is not valid base64', 400)
    }
  }

  const result = await ingestCameraFrame(
    eventId,
    frameIndex,
    typeof score === 'number' ? score : undefined,
    bytesLen,
    source ?? 'esp32-s3-cam',
  )

  if (!result.ok) {
    return ok({ ok: true, data: { ok: false, reason: result.reason } })
  }

  return ok({
    ok: true,
    data: {
      ok: true,
      frame: result.frame,
      event: result.event,
      bytesLen,
    },
  })
}
