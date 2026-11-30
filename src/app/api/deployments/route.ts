// GET /api/deployments — edge deployment history (kilo DEPLOY_MODEL sends)
import { db } from '@/lib/db'
import { ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const deployments = await db.deployment.findMany({
    orderBy: { deployedAt: 'desc' },
    take: 60,
  })
  return ok({ deployments })
}
