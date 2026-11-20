// ============================================================================
// KARIEGA · edge ingestion — alarm → WORM bridge
//
// The single append path to the WORM chain is the engine's
// POST http://127.0.0.1:3012/business/append. This module POSTs an ingested
// alarm as a receipt of type ALARM_INGESTED, carrying the shared HMAC token
// (header x-kariega-token) so the engine can authorize the producer.
//
// Failures are honest: a failed bridge does NOT silently retry or fabricate a
// receipt — the alarm stays in telemetry.jsonl but is reported as not-on-chain.
// The ingestion service NEVER writes to chain.jsonl directly (single-writer
// invariant — only the engine appends to the chain).
// ============================================================================

const ENGINE_APPEND_URL = process.env.KARIEGA_APPEND_URL ?? 'http://127.0.0.1:3012/business/append'
const DEFAULT_TOKEN = 'kariega-dev-token'

// Module-level stats for the /health endpoint
let lastSeq: number | null = null
let bridgedCount = 0
let failedCount = 0

export interface BridgeResult {
  ok: boolean
  seq?: number
  error?: string
}

export interface BridgeStats {
  bridgedCount: number
  failedCount: number
  lastSeq: number | null
}

export function getBridgeStats(): BridgeStats {
  return { bridgedCount, failedCount, lastSeq }
}

function resolveToken(): string {
  const t = process.env.KARIEGA_APPEND_TOKEN
  if (!t) {
    console.warn('[BRIDGE] WARNING: KARIEGA_APPEND_TOKEN unset — using default dev token. Production must set a real shared HMAC token.')
    return DEFAULT_TOKEN
  }
  return t
}

/**
 * Bridge an ingested alarm to the WORM chain via the engine's append endpoint.
 * Returns { ok, seq } on success, { ok: false, error } on failure (network,
 * auth, timeout, or engine-side rejection).
 */
export async function bridgeToWorm(alarm: Record<string, unknown>): Promise<BridgeResult> {
  const token = resolveToken()
  const provenance = (alarm.provenance as string | undefined) ?? 'SIM'
  const body = {
    type: 'ALARM_INGESTED',
    payload: { ...alarm, provenance, source: 'ingestion-bridge' },
    sim: provenance !== 'EDGE',
    actor: 'ingestion',
  }

  try {
    const res = await fetch(ENGINE_APPEND_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-kariega-token': token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })

    const text = await res.text()
    let json: { ok?: boolean; seq?: number; error?: string } = {}
    try { json = JSON.parse(text) } catch { /* non-JSON body */ }

    if (!res.ok || !json.ok) {
      const error = json.error ?? `HTTP ${res.status}: ${text.slice(0, 200)}`
      failedCount += 1
      console.log(`[BRIDGE] FAILED: ${error}`)
      return { ok: false, error }
    }

    const seq = typeof json.seq === 'number' ? json.seq : null
    if (seq == null) {
      const error = 'engine returned ok but no seq'
      failedCount += 1
      console.log(`[BRIDGE] FAILED: ${error}`)
      return { ok: false, error }
    }

    lastSeq = seq
    bridgedCount += 1
    console.log(`[BRIDGE] alarm → WORM seq ${seq}`)
    return { ok: true, seq }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    failedCount += 1
    console.log(`[BRIDGE] FAILED: ${error}`)
    return { ok: false, error }
  }
}
