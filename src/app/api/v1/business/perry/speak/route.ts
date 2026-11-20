// ============================================================================
// PERRY · TTS Speak Route
// POST /api/v1/business/perry/speak
//
// Synthesizes speech via the z-ai-web-dev-sdk TTS endpoint and returns the raw
// WAV binary as an audio/wav Response. Perry's default voice is "jam" — an
// English gentleman accent fitting the digital-twin avatar. Voice and speed
// are tightly validated: the upstream TTS API errors on out-of-range values,
// so we reject early with a 400 instead of surfacing an opaque 500.
//
// FORMAT NOTE: the upstream glm-tts API only accepts response_format values
// 'wav' and 'pcm' (per the SDK README). The value 'mp3' is rejected with API
// error code 1214 ("response_format value not supported"), so we request
// 'wav' and serve the bytes truthfully as audio/wav. WAV plays natively in
// every modern browser via <audio> / Audio().
//
// Body: { text: string; voice?: string; speed?: number }
// Returns: binary audio/wav (HTTP 200) OR { ok: false, error } (JSON)
// ============================================================================

import ZAI from 'z-ai-web-dev-sdk'

export const dynamic = 'force-dynamic'

const VALID_VOICES = new Set([
  'tongtong',
  'chuichui',
  'xiaochen',
  'jam',
  'kazi',
  'douji',
  'luodo',
])

const DEFAULT_VOICE = 'jam'
const DEFAULT_SPEED = 1.0
const TTS_HARD_LIMIT = 1024
const TTS_SLICE_TO = 1020 // leave a small margin under the hard limit
const MIN_SPEED = 0.5
const MAX_SPEED = 2.0

// Module-level SDK singleton — lazy so a cold config error does not break boot.
let zaiInstance: ZAI | null = null
async function getZai(): Promise<ZAI> {
  if (!zaiInstance) zaiInstance = await ZAI.create()
  return zaiInstance
}

interface SpeakBody {
  text?: unknown
  voice?: unknown
  speed?: unknown
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}) as SpeakBody) as SpeakBody

  // 1. Validate + normalize text
  let text = typeof body.text === 'string' ? body.text : ''
  text = text.trim()
  if (!text) {
    return Response.json(
      { ok: false, error: 'text is required and must be a non-empty string' },
      { status: 400 },
    )
  }
  if (text.length > TTS_HARD_LIMIT) text = text.slice(0, TTS_SLICE_TO)

  // 2. Validate voice
  const voice =
    typeof body.voice === 'string' && VALID_VOICES.has(body.voice)
      ? body.voice
      : DEFAULT_VOICE

  // 3. Validate speed (number, finite, in range)
  let speed = DEFAULT_SPEED
  if (typeof body.speed === 'number' && Number.isFinite(body.speed)) {
    speed = body.speed
  }
  if (speed < MIN_SPEED || speed > MAX_SPEED) {
    return Response.json(
      {
        ok: false,
        error: `speed must be between ${MIN_SPEED} and ${MAX_SPEED} (got ${speed})`,
      },
      { status: 400 },
    )
  }

  // 4. Synthesize via the TTS SDK. The SDK returns the raw fetch Response; we
  //    pull its arrayBuffer and re-emit as an audio/wav binary Response.
  //    response_format is 'wav' — the upstream API rejects 'mp3' (code 1214)
  //    and only documents 'wav' / 'pcm' as supported.
  try {
    const zai = await getZai()
    const ttsResponse = (await zai.audio.tts.create({
      input: text,
      voice,
      speed,
      response_format: 'wav',
      stream: false,
    })) as Response

    if (!ttsResponse || !ttsResponse.ok) {
      const status = ttsResponse?.status ?? 0
      const detail = ttsResponse ? await ttsResponse.text().catch(() => '') : ''
      return Response.json(
        {
          ok: false,
          error: `TTS provider returned an error (status ${status})${detail ? `: ${detail}` : ''}`,
        },
        { status: 502 },
      )
    }

    const arrayBuffer = await ttsResponse.arrayBuffer()
    const buffer = Buffer.from(new Uint8Array(arrayBuffer))

    if (buffer.length === 0) {
      return Response.json(
        { ok: false, error: 'TTS provider returned an empty audio stream' },
        { status: 502 },
      )
    }

    // 5. Emit the WAV binary — no caching, audio is per-utterance.
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-cache',
      },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'TTS synthesis failed'
    return Response.json(
      { ok: false, error: `Perry TTS unreachable — fails closed: ${msg}` },
      { status: 500 },
    )
  }
}
