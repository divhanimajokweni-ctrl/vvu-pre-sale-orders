// GET /api/v1/business/twin/state — Planetary Digital Twin metadata.
//
// Returns the facet catalog (the three unified scenes) + the WORM chain head,
// fail-closed if the chain is unreachable. The twin renders receipted telemetry
// only: this endpoint is the server's attestation that the chain spine is live
// before the WebGL facets visualize anything derived from it.
//
// Constitution: every facet carries a SIM badge client-side; this endpoint does
// NOT fabricate telemetry — it returns static facet metadata + the verified
// chain head. Live sensor values arrive via the Hydro-Gateway poll separately.

import { readChainFile } from '@/lib/kariega/server'
import { ensureBusinessSeed } from '@/lib/business/server'

export const dynamic = 'force-dynamic'

interface TwinFacet {
  id: 'massing' | 'hydro' | 'observatory'
  label: string
  engine: string
  palette: string
  precincts: string[]
  structureCount: number
}

const FACETS: TwinFacet[] = [
  {
    id: 'massing',
    label: 'Urban Massing · Gqeberha',
    engine: 'WEBGL · react-three/fiber',
    palette: 'Aurora (cyan)',
    precincts: ['PE Central · Bird Street / Donkin', 'Struandale Industrial'],
    structureCount: 19,
  },
  {
    id: 'hydro',
    label: 'Hydro-Basin · Struandale 50-Yr',
    engine: 'WEBGL · react-three/fiber',
    palette: 'Aurora (basin blue)',
    structureCount: 7,
    precincts: ['Struandale · 50-Year Retention Basin'],
  },
  {
    id: 'observatory',
    label: 'Neural Observatory · Donkin',
    engine: 'WEBGL · react-three/fiber',
    palette: 'Nocturne (gold)',
    precincts: ['PE Central · Donkin Heritage Corridor'],
    structureCount: 12,
  },
]

export async function GET() {
  await ensureBusinessSeed()

  const chainFile = readChainFile()
  const entries = chainFile?.entries ?? []
  const head = entries.length
    ? String((entries[entries.length - 1] as { chain_hash?: string }).chain_hash ?? '')
    : String(chainFile?.genesis ?? '')

  if (!chainFile || !head) {
    return Response.json(
      { ok: false, error: 'WORM chain unreachable — twin metadata fails closed', facets: [] },
      { status: 503 },
    )
  }

  return Response.json({
    ok: true,
    facets: FACETS,
    chain: { seq: entries.length - 1, head, entriesCount: entries.length },
    provenance:
      'Three reference templates unified: Aurora hydro-basin viewer, SA building-extrusion tool, Nocturne neural-sequence observatory — ported to react-three/fiber. Geometry is stylized 2.5D extrusion from real Gqeberha landmarks; NOT survey-grade CAD.',
  })
}
