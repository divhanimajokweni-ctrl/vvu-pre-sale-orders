// GET /api/chain/export — hand the auditor the files: chain + identity + epoch
// "An auditor takes chain.jsonl + identity.json + epoch.json, runs
//  verify-chain.js, and gets ✅ CHAIN INTACT. No phone call. No API key.
//  No trust. Just math."
import { chainDir, readChainFile, readIdentityFile, fail } from '@/lib/kariega/server'
import { readEpochFile } from '@/lib/kariega/chain'
import * as fs from 'node:fs'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const which = url.searchParams.get('file') ?? 'bundle'
  const dir = chainDir()

  const rawFiles: Record<string, { path: string; type: string }> = {
    // v2: the live chain is the append-only JSONL (chain.json is retired)
    chain: { path: `${dir}/chain.jsonl`, type: 'application/x-ndjson' },
    identity: { path: `${dir}/identity.json`, type: 'application/json' },
    epoch: { path: `${dir}/epoch.json`, type: 'application/json' },
  }

  if (which !== 'bundle' && rawFiles[which]) {
    const f = rawFiles[which]
    try {
      const content = fs.readFileSync(f.path, 'utf8')
      return new NextResponse(content, {
        headers: {
          'content-type': f.type,
          'content-disposition': `attachment; filename="${which === 'chain' ? 'chain.jsonl' : `${which}.json`}"`,
        },
      })
    } catch {
      return fail(`${f.path} not found`, 404)
    }
  }

  // bundle (default): all files together with the verify instructions
  const chain = readChainFile()
  const identity = readIdentityFile()
  const epoch = readEpochFile(dir)
  if (!chain || !identity) return fail('chain files not found', 404)

  const bundle = {
    note: 'KARIEGA WORM chain export · verify offline: node scripts/verify-chain.js db/chain.jsonl db/identity.json db/epoch.json',
    exportedAt: new Date().toISOString(),
    identity,
    ...(epoch ? { epoch } : {}),
    chain,
  }
  return new NextResponse(JSON.stringify(bundle, null, 2), {
    headers: {
      'content-type': 'application/json',
      'content-disposition': 'attachment; filename="kariega-chain-bundle.json"',
    },
  })
}
