// Smoke test: chain append + verify + all five failure modes (run: bun scripts/smoke-chain.ts)
import { KariegaChain, GENESIS_HASH } from '../src/lib/kariega/chain'
import { verifyChainObject } from '../src/lib/kariega/verify'
import * as fs from 'node:fs'

const dir = '/tmp/kariega-smoke-chain'
fs.rmSync(dir, { recursive: true, force: true })

const chain = KariegaChain.open(dir)
const e0 = chain.append({ type: 'TELEMETRY', timestamp: new Date().toISOString(), source: 'plc_tap_N02', metrics: { flow_in: 41.3, flow_out: 33.3 }, sim: true, batch: true }, { sim: true, device_id: 'engine-01' })
const e1 = chain.append({ type: 'ABSENCE_RECEIPT', timestamp: new Date().toISOString(), reason: 'SENSOR_ABSENT', absent_metrics: ['flow_out'], source: 'plc_tap_N02', sim: true }, { sim: true })
const eMid = chain.append({ type: 'TELEMETRY', timestamp: new Date().toISOString(), source: 'plc_tap_N02', metrics: { flow_in: 42.1, flow_out: 33.4 }, sim: true, batch: true }, { sim: true })
void eMid; void e1
console.log('entries:', chain.entriesCount, 'head:', chain.head.slice(0, 12))

const pub = chain.identity.publicKey

// clean verify
let r = verifyChainObject(chain.raw(), pub)
console.log('clean:', r.ok ? 'INTACT ' + r.entriesCount : 'FAIL', r.warnings.length ? `warnings=${r.warnings.length}` : '')

// tamper: edit a metric
{
  const c2 = JSON.parse(JSON.stringify(chain.raw()))
  ;(c2.entries[0].metrics as { flow_in: number }).flow_in = 99
  r = verifyChainObject(c2, pub)
  console.log('tamper →', r.failure?.mode, r.failure?.atSeq)
}

// delete a middle entry
{
  const c2 = JSON.parse(JSON.stringify(chain.raw()))
  c2.entries.splice(1, 1)
  r = verifyChainObject(c2, pub)
  console.log('delete →', r.failure?.mode)
}

// splice: forge an entry's chain_hash only (payload intact) — CHAIN_LINK_BROKEN
{
  const c2 = JSON.parse(JSON.stringify(chain.raw()))
  c2.entries[1].chain_hash = 'deadbeef'.repeat(8)
  r = verifyChainObject(c2, pub)
  console.log('splice →', r.failure?.mode, r.failure?.atSeq)
}

// spoof: signature from a different key
{
  const c2 = JSON.parse(JSON.stringify(chain.raw()))
  c2.entries[0].meta.signature = Buffer.from('garbage-signature').toString('base64')
  r = verifyChainObject(c2, pub)
  console.log('spoof →', r.failure?.mode)
}

// wrong chain: different genesis
{
  const c2 = JSON.parse(JSON.stringify(chain.raw()))
  c2.genesis = GENESIS_HASH.replace(/^.{4}/, 'ffff')
  r = verifyChainObject(c2, pub)
  console.log('wrong-chain →', r.failure?.mode)
}

// persistence: reopen and continue appending (offline-first reconciliation)
{
  const chain2 = KariegaChain.open(dir)
  const e2 = chain2.append({ type: 'HEARTBEAT', timestamp: new Date().toISOString(), reason: 'LIVENESS', source: 'searm_engine', sim: true }, { sim: true })
  const r2 = verifyChainObject(chain2.raw(), pub)
  console.log('reopen+append → seq', e2.seq, '· verify:', r2.ok ? 'INTACT ' + r2.entriesCount : 'FAIL')
}
