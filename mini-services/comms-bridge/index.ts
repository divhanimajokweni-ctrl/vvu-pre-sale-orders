// ============================================================================
// KARIEGA · comms-bridge — sandbox adapter for the WhatsApp Web bridge
//
// The production transport (whatsapp-web.js, QR pairing, Slack/Linea fan-out)
// lives in ./reference-whatsapp-bridge and is swapped in at deploy time on the
// customer host. In this sandbox no phone can pair, so this adapter exposes the
// SAME API surface and reports its TRUE transport state (fail-closed): send
// attempts are accepted into a hash-chained receipt log but NEVER claimed as
// delivered. No-Primitives Law: we do not fabricate a paired transport.
// ============================================================================

import { createHash } from 'node:crypto'

const PORT = 3021
const startedAt = Date.now()

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type',
}

// ── Hash-chained (WORM-style) receipt log ───────────────────────────────────

interface Receipt {
  seq: number
  ts: string
  to: string
  messagePreview: string
  sourceHash: string
  chainHash: string
}

const receipts: Receipt[] = []
let sentCount = 0

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex')
}

function canonicalJson(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort()
  const sorted: Record<string, unknown> = {}
  for (const k of keys) sorted[k] = obj[k]
  return JSON.stringify(sorted)
}

function chainHead(): string {
  return receipts.length > 0 ? receipts[receipts.length - 1].chainHash : sha256('comms-genesis')
}

function appendReceipt(to: string, message: string): Receipt {
  const ts = new Date().toISOString()
  const sourceHash = sha256(canonicalJson({ to, message: message.slice(0, 80), ts }))
  const chainHash = sha256(chainHead() + sourceHash)
  const receipt: Receipt = {
    seq: receipts.length + 1,
    ts,
    to,
    messagePreview: message.slice(0, 80),
    sourceHash,
    chainHash,
  }
  receipts.push(receipt)
  sentCount++
  return receipt
}

// ── Rate limit: max 10 sends / 60s ──────────────────────────────────────────

const sendTimestamps: number[] = []

function rateLimited(): boolean {
  const now = Date.now()
  while (sendTimestamps.length > 0 && now - sendTimestamps[0] > 60_000) sendTimestamps.shift()
  if (sendTimestamps.length >= 10) return true
  sendTimestamps.push(now)
  return false
}

// ── Transport state (honest: unpaired in sandbox) ───────────────────────────

const TRANSPORT_DETAIL =
  'whatsapp-web.js transport requires QR pairing on the deployment host — bridge adapter staged, send attempts are logged and receipt-chained, no messages are transmitted in sandbox'

function statusPayload() {
  return {
    service: 'comms-bridge',
    transport: 'WHATSAPP_WEB',
    paired: false,
    qrAvailable: false,
    mode: 'SANDBOX',
    detail: TRANSPORT_DETAIL,
    fanout: ['SLACK', 'LINEA'],
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    sentCount,
    chainHead: chainHead(),
  }
}

// ── HTTP server ─────────────────────────────────────────────────────────────

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...CORS },
  })
}

const server = Bun.serve({
  port: PORT,
  async fetch(req): Promise<Response> {
    const url = new URL(req.url)
    const path = url.pathname

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })

    if (path === '/health' && req.method === 'GET') {
      return json({ status: 'ok', service: 'comms-bridge', ts: new Date().toISOString() })
    }

    if (path === '/status' && req.method === 'GET') {
      return json(statusPayload())
    }

    if (path === '/send' && req.method === 'POST') {
      let body: { token?: string; to?: unknown; message?: unknown }
      try {
        body = (await req.json()) as { token?: string; to?: unknown; message?: unknown }
      } catch {
        return json({ error: 'INVALID_JSON' }, 400)
      }
      const { to, message } = body
      if (typeof to !== 'string' || to.trim() === '' || typeof message !== 'string' || message.trim() === '') {
        return json(
          { error: 'VALIDATION_FAILED', detail: "'to' and 'message' must be non-empty strings" },
          400,
        )
      }
      if (rateLimited()) {
        return json({ error: 'RATE_LIMITED', detail: 'max 10 sends per 60s' }, 429)
      }
      const receipt = appendReceipt(to, message)
      // Fail-closed honest posture: accepted into the receipt chain, never delivered.
      return json({
        accepted: true,
        paired: false,
        delivered: false,
        reason: 'TRANSPORT_UNPAIRED',
        receiptSeq: receipt.seq,
        chainHash: receipt.chainHash,
      })
    }

    if (path === '/receipts' && req.method === 'GET') {
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') ?? 20) || 20))
      const tail = receipts.slice(-limit)
      return json({ count: tail.length, chainHead: chainHead(), receipts: tail.slice().reverse() })
    }

    return json({ error: 'NOT_FOUND' }, 404)
  },
})

console.log(`[comms-bridge] listening on :${server.port} · SANDBOX adapter (unpaired, fail-closed)`)
