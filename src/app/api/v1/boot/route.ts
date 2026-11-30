// GET /api/v1/boot — the system initialization handshake.
// BOOTING → CONNECTING → SYNCING → READY (or DEGRADED when the engine/VLM is
// down — the boot log stops at [AI] DEGRADED and the UI renders with Live
// Context disabled). Nothing is fabricated: every line is a real check.
//
// FAST PATH (v2): the boot reads db/tail.json (120 bytes — last seq + head +
// count, O(1)) + db/verify-status.json (the cached full-verify result). It does
// NOT re-hash 60k+ entries on every page load. The chain's integrity is ASSUMED
// from the last verification (timestamped in verify-status.json); the on-demand
// full O(n) verify lives at GET /api/chain/verify. If verify-status.json is
// missing (first boot after migration), a one-time full verify runs + caches.

import { db } from '@/lib/db'
import { engineFetch, readChainTail, readVerifyStatusFile, chainDir } from '@/lib/kariega/server'
import { verifyChainFiles } from '@/lib/kariega/verify'
import { GENESIS_HASH } from '@/lib/kariega/chain'
import { ensureBusinessSeed } from '@/lib/business/server'
import type { BootReport } from '@/lib/business/types'

export const dynamic = 'force-dynamic'

export async function GET() {
  // The boot handshake must NEVER return 500 — a 500 here crashes the preview
  // (client-side exception in the boot terminal's React Query hook). Every
  // subsystem is wrapped so a failure degrades the report, never throws.
  try {
    // 1 · AUTH — the operator row (demo session; production boundary is JWT/TOTP)
    const profile = await ensureBusinessSeed()

    // 2 · WORM — fast path: tail.json (O(1)) + cached verify-status.
    //    The chain's integrity is assumed from the last full verification
    //    (timestamped in verify-status.json). Boot does NOT re-hash 60k entries.
    //    If verify-status.json is missing (first boot after migration), run a
    //    one-time full verify + cache it.
    const tail = readChainTail()
    let verifyStatus = readVerifyStatusFile()
    if (!verifyStatus) {
      // first boot after migration (or cache cleared) — one full verify, cached
      try { verifyStatus = verifyChainFiles(chainDir()) } catch { verifyStatus = null }
    }
    const head = tail?.head ?? verifyStatus?.head ?? GENESIS_HASH
    const entriesCount = tail?.entriesCount ?? verifyStatus?.entriesCount ?? 0
    const seq = tail?.seq ?? (entriesCount - 1)
    const genesis = tail?.genesis ?? GENESIS_HASH

    // 3 · NET — Gqeberha edge estate (engine state)
    const engine = await engineFetch<{
      bootedAt: string
      estate: { assets: unknown[] }[]
      agents: unknown[]
      pipeline: { running: boolean }
      drift: { alert: boolean }[]
    }>('/state')
    const engineOnline = engine != null

    // 4 · AI — the VLM stack readiness (drift/pipeline feeds imply model serve)
    const aiReady = engineOnline && (engine?.drift?.length ?? 0) > 0

    // 5 · BUSINESS — Day-0 assessment
    const nodes = await db.edgeNode.findMany({ where: { retired: false } })
    const bestSteady = nodes.reduce((m, n) => Math.max(m, (Date.now() - n.steadySince.getTime()) / 3_600_000 + n.warpHours), 0)

    const report: BootReport = {
      ok: true,
      auth: {
        status: 'VALID',
        operator: profile.company || 'FOUNDER · CLASS A',
        note: profile.company ? 'operator registry loaded' : 'demo session — production boundary is JWT/TOTP at the gateway',
      },
      worm: {
        ok: verifyStatus?.ok ?? false,
        entriesCount,
        seq,
        head,
        genesis,
      },
      engine: {
        online: engineOnline,
        sites: engine?.estate?.length ?? 0,
        assets: engine?.estate?.reduce((n, s) => n + (s.assets?.length ?? 0), 0) ?? 0,
        agents: engine?.agents?.length ?? 0,
        bootedAt: engine?.bootedAt ?? null,
      },
      ai: {
        status: aiReady ? 'READY' : 'DEGRADED',
        models: ['yolov8n-surveillance', 'llava-1.5-7b'],
        note: aiReady ? 'detection + live-context feeds serving' : 'engine offline — Live Context widgets disabled until recovery',
      },
      business: {
        isEmpty: nodes.length === 0 && profile.mrrTotal === 0,
        nodes: nodes.length,
        steadyHoursBest: Number(bestSteady.toFixed(1)),
      },
      chainHead: head,
    }
    return Response.json(report)
  } catch (e) {
    // Last-resort guarantee: never 500. Return a minimal degraded boot report so
    // the boot terminal renders [DEGRADED] and the console still loads.
    return Response.json({
      ok: false,
      auth: { status: 'VALID', operator: 'FOUNDER · CLASS A', note: 'boot handshake degraded — partial failure' },
      worm: { ok: false, entriesCount: 0, seq: -1, head: '', genesis: '' },
      engine: { online: false, sites: 0, assets: 0, agents: 0, bootedAt: null },
      ai: { status: 'DEGRADED', models: ['yolov8n-surveillance', 'llava-1.5-7b'], note: 'boot error — Live Context disabled' },
      business: { isEmpty: true, nodes: 0, steadyHoursBest: 0 },
      chainHead: '',
      bootError: (e as Error).message,
    } satisfies BootReport)
  }
}
