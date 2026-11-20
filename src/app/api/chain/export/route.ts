// GET /api/chain/export — hand the auditor the files: chain.json + identity.json
// "An auditor takes the chain.json file, runs verify-chain.js, and gets
//  ✅ CHAIN INTACT. No phone call. No API key. No trust. Just math."
import { chainDir, readChainFile, readIdentityFile, fail } from '@/lib/kariega/server'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const which = url.searchParams.get('file') ?? 'bundle'

  if (which === 'chain' || which === 'identity') {
    const dir = chainDir()
    const filePath = `${dir}/${which === 'chain' ? 'chain.json' : 'identity.json'}`
    try {
      const content = await import('node:fs').then((fs) => fs.readFileSync(filePath, 'utf8'))
      return new NextResponse(content, {
        headers: {
          'content-type': 'application/json',
          'content-disposition': `attachment; filename="${which}.json"`,
        },
      })
    } catch {
      return fail(`${which}.json not found`, 404)
    }
  }

  // bundle (default): both files together with the verify instructions
  const chain = readChainFile()
  const identity = readIdentityFile()
  if (!chain || !identity) return fail('chain files not found', 404)

  const bundle = {
    note: 'KARIEGA WORM chain export · verify offline: node scripts/verify-chain.js db/chain.json db/identity.json',
    exportedAt: new Date().toISOString(),
    identity,
    chain,
  }
  return new NextResponse(JSON.stringify(bundle, null, 2), {
    headers: {
      'content-type': 'application/json',
      'content-disposition': 'attachment; filename="kariega-chain-bundle.json"',
    },
  })
}
