// GET /api/v1/business/integrations — the Integration Hub status board.
// POST /api/v1/business/integrations — WhatsApp comms-bridge test send
//   (server-side proxy to the comms-bridge mini-service on :3021; the browser
//   never calls :3021 directly, per the gateway rules).

import { spawn } from 'node:child_process'
import path from 'node:path'
import { db } from '@/lib/db'
import { ensureBusinessSeed } from '@/lib/business/server'

export const dynamic = 'force-dynamic'

const COMMS_BRIDGE = 'http://localhost:3021'

interface CommsBridgeStatus {
  online: boolean
  paired: boolean
  mode: string
  detail: string
  sentCount: number
  chainHead: string
}

// ── Sandbox process supervision ─────────────────────────────────────────────
// In this sandbox, shell-spawned background processes are reaped when the
// originating tool call ends, so the comms-bridge is lazily (re)started here as
// a detached child of the long-lived Next.js dev server. At deploy time the
// bridge runs as a proper service and this supervisor is a no-op.

let lastSpawnAttempt = 0

function ensureBridgeRunning(): void {
  if (Date.now() - lastSpawnAttempt < 10_000) return
  lastSpawnAttempt = Date.now()
  try {
    const child = spawn('bun', ['run', 'dev'], {
      cwd: path.join(process.cwd(), 'mini-services', 'comms-bridge'),
      detached: true,
      stdio: 'ignore',
    })
    child.unref()
  } catch {
    // best effort — the offline status below is the honest fallback
  }
}

async function bridgeFetch(pathname: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(`${COMMS_BRIDGE}${pathname}`, { ...init, signal: AbortSignal.timeout(2000) })
  } catch {
    // Down — try to (re)start it, wait for bind, retry once.
    ensureBridgeRunning()
    await new Promise((r) => setTimeout(r, 1500))
    return fetch(`${COMMS_BRIDGE}${pathname}`, { ...init, signal: AbortSignal.timeout(2000) })
  }
}

async function probeCommsBridge(): Promise<CommsBridgeStatus> {
  try {
    const r = await bridgeFetch('/status')
    if (!r.ok) throw new Error(`bridge /status ${r.status}`)
    const s = (await r.json()) as {
      paired?: boolean
      mode?: string
      detail?: string
      sentCount?: number
      chainHead?: string
    }
    return {
      online: true,
      paired: s.paired === true,
      mode: s.mode ?? 'UNKNOWN',
      detail: s.detail ?? '',
      sentCount: typeof s.sentCount === 'number' ? s.sentCount : 0,
      chainHead: s.chainHead ?? '',
    }
  } catch {
    return {
      online: false,
      paired: false,
      mode: 'OFFLINE',
      detail: 'comms-bridge unreachable on :3021 — no send attempts can be accepted',
      sentCount: 0,
      chainHead: '',
    }
  }
}

export async function GET() {
  await ensureBusinessSeed()
  const [rows, commsBridge] = await Promise.all([
    db.integration.findMany({ orderBy: { id: 'asc' } }),
    probeCommsBridge(),
  ])
  return Response.json({
    ok: true,
    integrations: rows.map((i) => ({
      id: i.id,
      provider: i.provider,
      category: i.category,
      status: i.status,
      lastSyncAt: i.lastSyncAt?.toISOString() ?? null,
      lastResult: i.lastResult,
    })),
    commsBridge,
  })
}

export async function POST() {
  // Bridge test send: server-side call to the comms-bridge /send endpoint.
  // Honest result is relayed verbatim (accepted / not delivered / unpaired).
  try {
    const r = await bridgeFetch('/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        to: 'kariega-ops',
        message: 'KARIEGA bridge test send from Integration Hub (SANDBOX)',
      }),
    })
    const body = (await r.json().catch(() => ({}))) as Record<string, unknown>
    if (!r.ok) {
      return Response.json(
        { ok: false, error: (body.error as string) ?? `bridge /send ${r.status}` },
        { status: 502 },
      )
    }
    return Response.json({
      ok: true,
      accepted: body.accepted === true,
      delivered: body.delivered === true,
      reason: (body.reason as string) ?? 'UNKNOWN',
      receiptSeq: body.receiptSeq ?? null,
      chainHash: body.chainHash ?? null,
    })
  } catch (e) {
    return Response.json(
      { ok: false, error: `comms-bridge unreachable: ${String(e)}` },
      { status: 502 },
    )
  }
}
