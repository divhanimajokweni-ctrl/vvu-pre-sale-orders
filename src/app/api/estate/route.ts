// GET /api/estate — full console snapshot: engine state + Prisma registry layer
import { db } from '@/lib/db'
import { engineFetch, fail, ok } from '@/lib/kariega/server'
import { seedRegistryIfEmpty } from '@/lib/kariega/registry-seed'
import type { EngineSnapshot } from '@/lib/kariega/types'

export const dynamic = 'force-dynamic'

export async function GET() {
  const snapshot = await engineFetch<EngineSnapshot>('/state')
  if (!snapshot) return fail('estate engine unreachable (port 3012) — the WORM chain on disk remains verifiable via /api/chain/verify', 503)

  const models = await seedRegistryIfEmpty().catch(() => 0)
  const [deployments, pipelineRuns] = await Promise.all([
    db.deployment.count(),
    db.pipelineRun.count(),
  ]).catch(() => [0, 0])

  return ok({
    ...snapshot,
    registry: {
      models,
      deployments,
      pipelineRuns,
    },
  })
}
