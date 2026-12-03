'use client'

// KARIEGA · Chain view — the WORM audit trail
// "An auditor takes the chain.json file, runs the verifier, and gets
//  ✅ CHAIN INTACT: N entries verified. No phone call. No API key. No trust.
//  Just math."
// The tamper-test runs the verifier on an in-memory COPY — the real chain on
// disk is never modified.

import { useCallback, useEffect, useState } from 'react'
import { ShieldCheck, Download, FileJson, FlaskConical, Link2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { useKariega } from '@/store/kariega'
import { apiGet, apiPost } from '@/lib/kariega/client'
import type { ChainEntry, VerifyResult } from '@/lib/kariega/types'
import { ReceiptChip, SectionTitle, SimBadge, Stat, fmtTime, shortHash } from './shared'
import { cn } from '@/lib/utils'

interface ChainPage {
  meta: {
    genesis: string
    seq: number
    head: string
    entriesCount: number
    identity: { publicKey: string; createdAt: string } | null
    chainPath: string
    epoch?: number
    algorithm?: string
    signaturePolicy?: string
    previousEpochFrozenAs?: string
  }
  entries: ChainEntry[]
}

export function ChainView() {
  const chainMeta = useKariega((s) => s.chainMeta)
  const liveFeed = useKariega((s) => s.chainFeed)
  const { toast } = useToast()

  const [page, setPage] = useState<ChainPage | null>(null)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<(VerifyResult & { summary?: string }) | null>(null)
  const [tamper, setTamper] = useState<{ mode: string; description: string; summary: string } | null>(null)
  const [tamperBusy, setTamperBusy] = useState(false)

  const loadChain = useCallback(async (off: number) => {
    setLoading(true)
    try {
      const r = await apiGet<ChainPage>(`/api/chain?offset=${off}&limit=30`)
      setPage(r)
    } catch (e) {
      toast({ title: 'Chain read failed', description: String(e), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { void loadChain(0) }, [loadChain])

  const verify = async () => {
    setVerifying(true)
    setTamper(null)
    try {
      const r = await apiGet<VerifyResult & { summary: string }>('/api/chain/verify')
      setVerifyResult(r)
      toast({
        title: r.ok ? `✅ CHAIN INTACT: ${r.entriesCount} entries verified` : '❌ VERIFICATION FAILED',
        description: r.ok ? (r.warnings[0] ?? 'No warnings') : (r.failure ? `${r.failure.mode} at seq ${r.failure.atSeq ?? '—'}: ${r.failure.message}` : ''),
        variant: r.ok ? 'default' : 'destructive',
      })
    } catch (e) {
      toast({ title: 'Verify failed', description: String(e), variant: 'destructive' })
    } finally {
      setVerifying(false)
    }
  }

  const tamperTest = async (mode: string) => {
    setTamperBusy(true)
    try {
      const r = await apiPost<{ mode: string; description: string; summary: string; note: string }>('/api/chain/tamper-test', { mode })
      setTamper({ mode: r.mode, description: r.description, summary: r.summary })
      toast({ title: `Tamper test · ${mode}`, description: `${r.summary} · ${r.note}` })
    } catch (e) {
      toast({ title: 'Tamper test failed', description: String(e), variant: 'destructive' })
    } finally {
      setTamperBusy(false)
    }
  }

  const meta = page?.meta ?? chainMeta
  const entries = page?.entries ?? []

  return (
    <div className="space-y-4">
      {/* Verifier panel */}
      <div className="k-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[var(--k-green)]" aria-hidden />
            <span className="text-sm font-semibold">WORM Chain · Evidence Spine</span>
            <SimBadge />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm" disabled={verifying}
              onClick={verify}
              className="h-9 border-none font-mono text-[10px] tracking-widest"
              style={{ background: 'linear-gradient(135deg, #10b981, #047857)', color: '#000', fontWeight: 700 }}
            >
              <ShieldCheck className="h-3.5 w-3.5 mr-1.5" aria-hidden /> VERIFY CHAIN
            </Button>
            <a href="/api/chain/export?file=chain" download="chain.jsonl">
              <Button variant="outline" size="sm" className="h-9 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] font-mono text-[9px] tracking-widest">
                <Download className="h-3 w-3 mr-1.5" aria-hidden /> CHAIN.JSONL
              </Button>
            </a>
            <a href="/api/chain/export?file=epoch" download="epoch.json">
              <Button variant="outline" size="sm" className="h-9 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] font-mono text-[9px] tracking-widest">
                <Download className="h-3 w-3 mr-1.5" aria-hidden /> EPOCH
              </Button>
            </a>
            <a href="/api/chain/export?file=identity" download="identity.json">
              <Button variant="outline" size="sm" className="h-9 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] font-mono text-[9px] tracking-widest">
                <FileJson className="h-3 w-3 mr-1.5" aria-hidden /> IDENTITY
              </Button>
            </a>
            <a href="/api/chain/export" download="kariega-chain-bundle.json">
              <Button variant="outline" size="sm" className="h-9 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] font-mono text-[9px] tracking-widest">
                <Download className="h-3 w-3 mr-1.5" aria-hidden /> BUNDLE
              </Button>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-3">
          <Stat label="Entries" value={meta?.entriesCount ?? 0} tone="cyan" />
          <Stat label="Seq" value={meta?.seq ?? 0} />
          <Stat label="Head" value={<span title={meta?.head}>{shortHash(meta?.head, 10)}</span>} />
          <Stat label="Identity (Ed25519)" value={<span title={meta?.identity?.publicKey}>{shortHash(meta?.identity?.publicKey, 12)}</span>} />
          <Stat
            label="Epoch"
            value={
              typeof meta?.epoch === 'number' && meta.epoch >= 1
                ? <span title={`${meta.algorithm ?? 'vvu-worm-2.0-hybrid'} · ${meta.signaturePolicy ?? ''}${meta.previousEpochFrozenAs ? ` · epoch 0 frozen as ${meta.previousEpochFrozenAs}` : ''}`}>{meta.epoch} · hybrid</span>
                : '0 · legacy'
            }
            tone="cyan"
          />
        </div>

        {verifyResult && (
          <div className={cn(
            'rounded-md border px-3 py-2.5 font-mono text-[11px] mb-3',
            verifyResult.ok ? 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]' : 'border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171]',
          )} role="status">
            <div className="font-bold">{verifyResult.summary ?? (verifyResult.ok ? '✅ CHAIN INTACT' : '❌ VERIFICATION FAILED')}</div>
            {verifyResult.ok && verifyResult.warnings.map((w, i) => (
              <div key={i} className="text-[10px] text-[#fbbf24] mt-1">⚠ {w}</div>
            ))}
            {!verifyResult.ok && verifyResult.failure && (
              <div className="text-[10px] mt-1">{verifyResult.failure.mode} at seq {verifyResult.failure.atSeq ?? '—'} · {verifyResult.failure.message}</div>
            )}
            <div className="text-[9px] text-[var(--k-faint)] mt-1.5">
              Verified {fmtTime(verifyResult.verifiedAt)} · offline verifier: node scripts/verify-chain.js db/chain.jsonl db/identity.json db/epoch.json
            </div>
          </div>
        )}

        {/* Tamper test row */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="k-label flex items-center gap-1"><FlaskConical className="h-3 w-3" aria-hidden /> tamper tests (in-memory copy)</span>
          {(['tamper', 'delete', 'splice', 'spoof'] as const).map((mode) => (
            <Button
              key={mode} variant="outline" size="sm" disabled={tamperBusy}
              onClick={() => void tamperTest(mode)}
              className="h-7 px-2.5 border-[#ef4444]/30 bg-[var(--k-red-t)]/50 text-[#f87171]/90 hover:bg-[var(--k-red-t)] hover:text-[#f87171] font-mono text-[9px] tracking-widest uppercase"
            >
              {mode}
            </Button>
          ))}
        </div>
        {tamper && (
          <div className="mt-2.5 rounded-md border border-[#ef4444]/40 bg-[var(--k-red-t)] px-3 py-2 font-mono text-[10px] text-[#f87171]" role="status">
            <div className="font-bold">{tamper.summary}</div>
            <div className="text-[9px] text-[#fda4a4]/80 mt-1">attack: {tamper.description}</div>
            <div className="text-[9px] text-[var(--k-faint)] mt-1">Operated on an in-memory copy — the real chain on disk was not modified.</div>
          </div>
        )}
      </div>

      {/* Entries feed */}
      <div className="k-panel p-4">
        <SectionTitle
          right={
            <div className="flex items-center gap-2">
              <span className="k-label hidden sm:flex items-center gap-1"><Link2 className="h-3 w-3" aria-hidden /> RFC 8785 · SHA-256 · Ed25519 + P-384</span>
              <span className="k-label flex items-center gap-1"><Lock className="h-3 w-3" aria-hidden /> VVU-SOURCE-v1 / VVU-CHAIN-v1</span>
            </div>
          }
        >
          Chain Entries
        </SectionTitle>

        {/* live prepend indicator */}
        {liveFeed.length > 0 && (
          <div className="mb-2 flex items-center gap-2 text-[9px] font-mono text-[#34d399]">
            <span className="k-dot k-dot-live" aria-hidden /> live: seq {liveFeed[0].seq} · {liveFeed[0].type} · {shortHash(liveFeed[0].chain_hash, 10)}
          </div>
        )}

        <div className="max-h-[480px] overflow-y-auto space-y-1 pr-1" role="log" aria-label="chain entries">
          {loading && !page ? (
            <p className="text-[11px] text-[var(--k-faint)]">Reading chain.json from disk…</p>
          ) : entries.length === 0 ? (
            <p className="text-[11px] text-[var(--k-faint)]">No entries at this offset.</p>
          ) : entries.map((e) => {
            const isLivePrepended = liveFeed.slice(0, 30).some((l) => l.seq === e.seq)
            return (
              <div
                key={e.seq}
                className={cn(
                  'flex items-center gap-2.5 rounded-md border px-2.5 py-1.5',
                  isLivePrepended ? 'k-slide-in border-[#10b981]/25 bg-[var(--k-green-t)]/30' : 'border-[var(--k-border)] bg-[var(--k-panel-hi)]/50',
                )}
              >
                <span className="k-value text-[9px] text-[var(--k-faint)] shrink-0 w-[38px] text-right">{e.seq}</span>
                <ReceiptChip type={String(e.type)} />
                <span className="k-value text-[9px] text-[var(--k-muted)] truncate flex-1 min-w-0" title={JSON.stringify(e)}>
                  {summarizeEntry(e)}
                </span>
                <span className="k-value text-[8.5px] text-[var(--k-faint)] shrink-0 hidden sm:inline">{fmtTime(e.timestamp as string)}</span>
                <span className="k-value text-[9px] text-[var(--k-cyan)] shrink-0 hidden md:inline" title={e.chain_hash}>{shortHash(e.chain_hash, 8)}</span>
                <span className={cn('k-value text-[8px] shrink-0 px-1 rounded border', (e.meta as { sim?: boolean })?.sim ? 'border-[#f59e0b]/40 text-[#fbbf24]' : 'border-[var(--k-border-hi)] text-[var(--k-faint)]')}>
                  {(e.meta as { sim?: boolean })?.sim ? 'SIM' : '—'}
                </span>
              </div>
            )
          })}
        </div>

        {/* pagination */}
        <div className="mt-3 flex items-center justify-between">
          <span className="k-label">
            showing newest {offset}–{offset + entries.length} of {meta?.entriesCount ?? 0}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline" size="sm" disabled={loading || offset + entries.length >= (meta?.entriesCount ?? 0)}
              onClick={() => { const off = offset + 30; setOffset(off); void loadChain(off) }}
              className="h-7 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] font-mono text-[9px] tracking-widest"
            >
              LOAD OLDER
            </Button>
            {offset > 0 && (
              <Button
                variant="outline" size="sm" disabled={loading}
                onClick={() => { const off = Math.max(0, offset - 30); setOffset(off); void loadChain(off) }}
                className="h-7 border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] font-mono text-[9px] tracking-widest"
              >
                NEWER
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function summarizeEntry(e: ChainEntry): string {
  const parts: string[] = []
  if (e.source) parts.push(String(e.source))
  if (e.reason) parts.push(String(e.reason))
  if (e.phase) parts.push(`${e.phase} ${e.status ?? ''}`)
  if (e.absent_metrics && Array.isArray(e.absent_metrics) && (e.absent_metrics as string[]).length) parts.push(`absent: ${(e.absent_metrics as string[]).join(',')}`)
  if (e.metrics && typeof e.metrics === 'object') parts.push(`${Object.keys(e.metrics as object).length} asset${Object.keys(e.metrics as object).length === 1 ? '' : 's'}`)
  if (e.edge_agent) parts.push(String(e.edge_agent))
  if (e.camera_id) parts.push(`${e.camera_id} ${e.class ?? ''} ${typeof e.confidence === 'number' ? e.confidence.toFixed(2) : ''}`)
  if (e.merkle_root) parts.push(`merkle ${shortHash(String(e.merkle_root), 6)}`)
  if (e.model_id) parts.push(`${e.model_id} v${e.version ?? ''}`)
  if (e.pipe) parts.push(String(e.pipe))
  return parts.join(' · ') || String(e.type)
}
