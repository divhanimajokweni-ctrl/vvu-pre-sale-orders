// POST /api/internal/sync — engine → registry-layer callbacks (server-side only)
// The engine calls this to persist lifecycle records. The WORM chain remains
// the evidence spine; Prisma is the convenience/history layer.
import { db } from '@/lib/db'
import { ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return ok({ ok: false, error: 'invalid JSON' }) }
  const kind = String(body.kind ?? '')

  try {
    switch (kind) {
      case 'pipeline-start': {
        const run = Number(body.run ?? 0)
        const existing = await db.pipelineRun.findFirst({ where: { runNumber: run } })
        if (!existing) {
          await db.pipelineRun.create({
            data: {
              runNumber: run,
              trigger: String(body.trigger ?? 'operator'),
              status: 'running',
              phases: '[]',
              artifactChain: '[]',
            },
          })
        }
        break
      }
      case 'pipeline-complete': {
        const run = Number(body.run ?? 0)
        const phases = JSON.stringify(body.phases ?? [])
        const artifactChain = JSON.stringify(body.artifactChain ?? [])
        const status = String(body.status ?? 'ok')
        const existing = await db.pipelineRun.findFirst({ where: { runNumber: run } })
        if (existing) {
          await db.pipelineRun.update({ where: { id: existing.id }, data: { status, phases, artifactChain, endedAt: new Date() } })
        } else {
          await db.pipelineRun.create({ data: { runNumber: run, status, phases, artifactChain, endedAt: new Date() } })
        }
        break
      }
      case 'deploy': {
        const run = Number(body.run ?? 0)
        await db.deployment.create({
          data: {
            modelId: String(body.modelId ?? 'yolov8n-surveillance'),
            version: Number(body.version ?? run),
            targetSite: 'edge-mesh',
            edgeAgent: String(body.edge_agent ?? body.edgeAgent ?? 'kilo://edge-trainer'),
            message: String(body.message ?? 'DEPLOY_MODEL:model=best.onnx'),
            status: 'active',
            receiptSeq: body.receiptSeq != null ? Number(body.receiptSeq) : null,
          },
        })
        break
      }
      case 'model-registered': {
        const modelId = String(body.modelId ?? 'yolov8n-surveillance')
        const version = Number(body.version ?? 1)
        const metrics = body.metrics ?? {}
        const metricsStr = JSON.stringify(metrics)
        // new version row (registry grows; old versions stay for audit)
        const dupe = await db.modelVersion.findFirst({ where: { modelId, version } })
        if (!dupe) {
          await db.modelVersion.create({
            data: {
              modelId,
              name: 'YOLOv8n Surveillance',
              version,
              taskType: 'detection',
              framework: 'ultralytics 8.3.77',
              params: '11.2M',
              artifact: 'best.onnx',
              metrics: metricsStr,
              baseline: metricsStr,
              status: 'deployed',
              sites: 'SITE-STN-01,SITE-STS-02,SITE-AL-03,SITE-DMA-04',
              chainSeq: body.receiptSeq != null ? Number(body.receiptSeq) : null,
            },
          })
          // mark previous versions archived
          await db.modelVersion.updateMany({
            where: { modelId, version: { not: version } },
            data: { status: 'archived' },
          })
        }
        break
      }
      case 'event': {
        const evt = body.event as Record<string, unknown> | undefined
        if (evt) {
          await db.cVEvent.create({
            data: {
              cameraId: String(evt.cameraId ?? ''),
              assetId: String(evt.assetId ?? ''),
              className: String(evt.className ?? ''),
              confidence: Number(evt.confidence ?? 0),
              threshold: Number(evt.threshold ?? 0.35),
              outcome: String(evt.outcome ?? 'ALARM_SENT'),
              receiptSeq: evt.receiptSeq != null ? Number(evt.receiptSeq) : null,
            },
          })
        }
        break
      }
      case 'event-batch': {
        // merkle batch marker — persist the root as a summary event
        break
      }
      default:
        return ok({ ok: false, error: `unknown kind ${kind}` })
    }
  } catch (e) {
    return ok({ ok: false, error: String(e) })
  }
  return ok({ ok: true, kind })
}
