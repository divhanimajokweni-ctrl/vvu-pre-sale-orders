// POST /api/pipeline/run — trigger a six-phase YOLO pipeline run
// Records the run in the Prisma registry layer, then starts the engine machine.
import { db } from '@/lib/db'
import { engineFetch, fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let trigger = 'operator'
  try { trigger = (await request.json())?.trigger ?? 'operator' } catch { /* default */ }

  const running = await engineFetch<{ running: boolean }>('/state')
  if (!running) return fail('estate engine unreachable — cannot start a run', 503)
  if (running.running) return fail('pipeline already running', 409)

  const lastRun = await db.pipelineRun.findFirst({ orderBy: { runNumber: 'desc' } })
  const runNumber = (lastRun?.runNumber ?? 0) + 1

  await db.pipelineRun.create({
    data: {
      runNumber,
      trigger,
      status: 'running',
      phases: '[]',
      artifactChain: '[]',
    },
  })

  const result = await engineFetch<{ ok: boolean; runNumber: number }>('/pipeline/run', {
    method: 'POST',
    body: JSON.stringify({ trigger }),
  })
  if (!result?.ok) return fail('engine rejected the run request', 502)

  return ok({ ok: true, runNumber, trigger })
}
