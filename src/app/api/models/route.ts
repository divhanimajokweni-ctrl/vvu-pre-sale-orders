// GET  /api/models — the multi-tenant model registry (seeds on first read)
// POST /api/models — register a model version manually
import { db } from '@/lib/db'
import { fail, ok } from '@/lib/kariega/server'
import { seedRegistryIfEmpty } from '@/lib/kariega/registry-seed'

export const dynamic = 'force-dynamic'

export async function GET() {
  const count = await seedRegistryIfEmpty()
  const models = await db.modelVersion.findMany({
    orderBy: [{ modelId: 'asc' }, { version: 'desc' }],
    include: { deployments: { orderBy: { deployedAt: 'desc' }, take: 3 } },
  })
  return ok({ models, count })
}

export async function POST(request: Request) {
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return fail('invalid JSON body', 400) }
  const { modelId, name, version, taskType, params, artifact, metrics, sites } = body as Record<string, string | number>
  if (!modelId || !name) return fail('modelId and name are required', 400)

  const created = await db.modelVersion.create({
    data: {
      modelId: String(modelId),
      name: String(name),
      version: Number(version ?? 1),
      taskType: String(taskType ?? 'detection'),
      params: String(params ?? '—'),
      artifact: String(artifact ?? 'best.onnx'),
      metrics: String(metrics ?? '{}'),
      baseline: String(metrics ?? '{}'),
      status: 'registered',
      sites: String(sites ?? ''),
    },
  })
  return ok({ ok: true, model: created })
}
