// POST /api/pipeline/abort — abort the running pipeline (staged TERM→KILL)
import { engineFetch, fail, ok } from '@/lib/kariega/server'

export const dynamic = 'force-dynamic'

export async function POST() {
  const result = await engineFetch<{ ok: boolean; error?: string }>('/pipeline/abort', { method: 'POST' })
  if (!result) return fail('estate engine unreachable', 503)
  return ok(result)
}
