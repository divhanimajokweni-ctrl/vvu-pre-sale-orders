'use client'

// ============================================================================
// KARIEGA · Outreach view — business development pipeline (vertical skin)
//
// REAL data (field-researched SA industrial contacts — no simulation).
// WORM: every draft / touch / stage change appends a hash-chained receipt.
// AI drafts via server-side z-ai; honest TEMPLATE FALLBACK tagging.
// Touch logging is manual ops (we do NOT auto-send email).
// ============================================================================

import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, CircleAlert, Loader2, Mail, MessageCircle, PenLine, RefreshCw, Send, ShieldQuestion, Target, TrendingUp, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { SectionTitle, StateChip, fmtAgo, shortHash } from './shared'
import type { ActionRow, ContactRow, OutreachSnapshot } from '@/lib/outreach/engine'

type LoadPhase = 'loading' | 'ready' | 'error'

const STAGE_ORDER = ['NEW', 'DRAFTED', 'TOUCHED', 'ENGAGED', 'RETIRED'] as const

const STAGE_STYLE: Record<string, string> = {
  NEW: 'bg-[var(--k-panel-hi)] text-[var(--k-muted)] border-[var(--k-border-hi)]',
  DRAFTED: 'bg-[var(--k-amber-t)] text-[#fbbf24] border-[#f59e0b]/40',
  TOUCHED: 'bg-[var(--k-cyan-t)] text-[var(--k-cyan)] border-[var(--k-cyan)]/40',
  ENGAGED: 'bg-[var(--k-green-t)] text-[#34d399] border-[#10b981]/40',
  RETIRED: 'bg-[var(--k-red-t)] text-[#f87171] border-[#ef4444]/40',
}

function StageChip({ stage }: { stage: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide whitespace-nowrap', STAGE_STYLE[stage] ?? STAGE_STYLE.NEW)}>
      {stage}
    </span>
  )
}

const CHANNELS = [
  { id: 'EMAIL', icon: Mail },
  { id: 'WHATSAPP', icon: MessageCircle },
  { id: 'LINKEDIN', icon: UserRound },
] as const

interface DraftState {
  draft: string
  aiGenerated: boolean
  source: 'z-ai' | 'template'
}

export function OutreachView() {
  const { toast } = useToast()
  const [phase, setPhase] = useState<LoadPhase>('loading')
  const [snap, setSnap] = useState<OutreachSnapshot | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [channel, setChannel] = useState<'EMAIL' | 'WHATSAPP' | 'LINKEDIN'>('EMAIL')

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent && phase === 'loading') setPhase('loading')
    try {
      const res = await fetch('/api/outreach/state', { cache: 'no-store' })
      const json = await res.json()
      if (!json.ok) throw new Error(json.error ?? 'outreach engine error')
      setSnap(json.data as OutreachSnapshot)
      setPhase('ready')
    } catch (e) {
      setPhase('error')
      if (!silent) throw e
    }
  }, [phase])

  useEffect(() => {
    void fetchAll(true).catch(() => undefined)
    const t = setInterval(() => void fetchAll(true).catch(() => undefined), 5000)
    return () => clearInterval(t)
  }, [fetchAll])

  const selected = snap?.contacts.find((c) => c.id === selectedId) ?? null

  const act = async (key: string, fn: () => Promise<Response>, onOk?: (data: unknown) => void) => {
    setBusy(key)
    try {
      const res = await fn()
      const json = await res.json()
      if (!json.ok) throw new Error(json.error ?? 'outreach error')
      onOk?.(json.data)
      await fetchAll(true).catch(() => undefined)
    } catch (e) {
      toast({ title: 'Outreach action failed', description: String(e), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  const generateDraft = () => {
    if (!selected) return
    void act(
      'draft',
      () => fetch('/api/outreach/draft', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contactId: selected.id }),
      }),
      (data) => {
        const d = data as DraftState
        setDraft(d)
        toast({
          title: d.aiGenerated ? 'AI draft generated (z-ai)' : 'Template fallback draft',
          description: `Draft appended to the WORM chain · chain ${shortHash(snap?.chainHead ?? undefined)}`,
        })
      },
    )
  }

  const recordTouch = () => {
    if (!selected) return
    void act(
      'touch',
      () => fetch('/api/outreach/touch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contactId: selected.id, channel }),
      }),
      () => toast({ title: `Touch recorded · ${channel}`, description: 'Manual ops logging — no email is auto-sent.' }),
    )
  }

  const setStage = (stage: string) => {
    if (!selected) return
    void act(
      `stage-${stage}`,
      () => fetch('/api/outreach/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contactId: selected.id, stage }),
      }),
      () => toast({ title: `Stage → ${stage}`, description: 'STAGE_CHANGE receipt appended to the WORM chain.' }),
    )
  }

  // ── Loading / error ──────────────────────────────────────────────────────

  if (phase === 'loading') {
    return (
      <div className="space-y-4" aria-busy="true" aria-live="polite">
        <div className="k-panel p-4 h-16 animate-pulse" />
        <div className="k-panel p-4 h-64 animate-pulse" />
        <div className="k-panel p-4 h-32 animate-pulse" />
      </div>
    )
  }
  if (phase === 'error' || !snap) {
    return (
      <div className="k-panel p-6 flex flex-col items-center gap-3 text-center" role="alert">
        <CircleAlert className="h-5 w-5 text-[#f87171]" aria-hidden />
        <p className="text-sm text-[var(--k-muted)]">Outreach pipeline unreachable.</p>
        <Button variant="outline" size="sm" onClick={() => void fetchAll().catch(() => undefined)} className="h-9 font-mono text-[10px]">
          <RefreshCw className="h-3.5 w-3.5 mr-1.5" aria-hidden /> RETRY
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header + stage funnel */}
      <div className="k-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Target className="h-4 w-4 text-[var(--k-cyan)] shrink-0" aria-hidden />
            <span className="text-sm font-semibold whitespace-nowrap">Outreach · Business Development</span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] px-2 py-0.5 font-mono text-[9px] font-bold tracking-widest text-[var(--k-muted)]"
              title="Real field-researched contacts — no simulation"
            >
              REAL DATA · field-researched contacts
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" aria-label="stage funnel">
            {STAGE_ORDER.map((s) => (
              <span key={s} className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide', STAGE_STYLE[s])}>
                {s} {snap.stages[s]}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Contact table */}
      <div className="k-panel p-4">
        <SectionTitle right={<span className="k-label !text-[9px]">{snap.contacts.length} contacts · chain {shortHash(snap.chainHead)}</span>}>
          PROSPECT PIPELINE
        </SectionTitle>
        <div className="max-h-96 overflow-y-auto custom-scrollbar -mx-1 px-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="k-label !text-[9px]">
                <th className="py-1.5 pr-3 font-semibold">COMPANY</th>
                <th className="py-1.5 pr-3 font-semibold">CONTACT</th>
                <th className="py-1.5 pr-3 font-semibold">EMAIL</th>
                <th className="py-1.5 pr-3 font-semibold">STAGE</th>
                <th className="py-1.5 font-semibold">LAST TOUCH</th>
              </tr>
            </thead>
            <tbody>
              {snap.contacts.map((c) => (
                <tr
                  key={c.id}
                  tabIndex={0}
                  role="button"
                  aria-pressed={c.id === selectedId}
                  onClick={() => { setSelectedId(c.id === selectedId ? null : c.id); setDraft(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedId(c.id === selectedId ? null : c.id); setDraft(null) } }}
                  className={cn(
                    'cursor-pointer border-t border-[var(--k-border)] transition-colors',
                    c.id === selectedId ? 'bg-[var(--k-cyan)]/10' : 'hover:bg-[var(--k-panel-hi)]',
                  )}
                >
                  <td className="py-1.5 pr-3 text-[11px] font-medium text-[var(--k-text)] whitespace-nowrap">{c.company}</td>
                  <td className="py-1.5 pr-3 min-w-0">
                    <div className="text-[11px] text-[var(--k-text)] truncate">{c.name}</div>
                    <div className="text-[9px] text-[var(--k-faint)] truncate max-w-[220px]">{c.title}</div>
                  </td>
                  <td className="py-1.5 pr-3">
                    <span className={cn('inline-flex items-center gap-1 rounded border px-1.5 py-px font-mono text-[9px] font-semibold tracking-wide',
                      c.emailConfidence === 'published'
                        ? 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]'
                        : 'border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24]')}>
                      {c.emailConfidence === 'published' ? <BadgeCheck className="h-2.5 w-2.5" aria-hidden /> : <ShieldQuestion className="h-2.5 w-2.5" aria-hidden />}
                      {c.emailConfidence.toUpperCase()}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3"><StageChip stage={c.stage} /></td>
                  <td className="py-1.5 font-mono text-[10px] text-[var(--k-muted)] whitespace-nowrap">{c.lastTouchAt ? fmtAgo(c.lastTouchAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail panel */}
      {selected && (
        <div className="k-panel p-4" aria-live="polite">
          <SectionTitle right={<StageChip stage={selected.stage} />}>
            {selected.company.toUpperCase()} · {selected.name.toUpperCase()}
          </SectionTitle>
          <div className="grid gap-4 md:grid-cols-2">
            {/* Buyer notes */}
            <div className="space-y-2">
              <div className="k-label">WHY THEY ARE THE BUYER</div>
              <p className="text-[11px] leading-relaxed text-[var(--k-muted)]">
                {(BUYER_NOTE_FALLBACK[selected.company] ?? GENERIC_NOTE).why}
              </p>
              <div className="k-label pt-1">RECOMMENDED FIRST TOUCH</div>
              <p className="text-[11px] leading-relaxed text-[var(--k-muted)]">
                {(BUYER_NOTE_FALLBACK[selected.company] ?? GENERIC_NOTE).touch}
              </p>
            </div>

            {/* Actions */}
            <div className="space-y-3">
              <Button
                variant="outline" size="sm" disabled={busy !== null}
                onClick={generateDraft}
                className="h-9 w-full font-mono text-[10px] tracking-wide border-[var(--k-cyan)]/40 text-[var(--k-cyan)] hover:bg-[var(--k-cyan)]/10 hover:text-[var(--k-cyan)]"
              >
                {busy === 'draft' ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden /> : <PenLine className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                GENERATE AI DRAFT
              </Button>

              {draft && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="k-label !text-[9px]">FIRST-TOUCH DRAFT</span>
                    <span className={cn('inline-flex items-center gap-1 rounded border px-1.5 py-px font-mono text-[9px] font-bold tracking-widest',
                      draft.aiGenerated
                        ? 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]'
                        : 'border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24]')}>
                      {draft.aiGenerated ? 'AI-GENERATED (z-ai)' : 'TEMPLATE FALLBACK'}
                    </span>
                  </div>
                  <pre className="rounded-md border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] p-3 font-mono text-[10px] leading-relaxed text-[var(--k-text)] whitespace-pre-wrap">{draft.draft}</pre>
                </div>
              )}

              {/* Touch logging — honest manual ops */}
              <div className="space-y-2">
                <div className="k-label !text-[9px]">RECORD TOUCH (manual ops — no auto-send)</div>
                <div className="flex flex-wrap gap-1.5">
                  {CHANNELS.map(({ id, icon: Icon }) => (
                    <button
                      key={id}
                      onClick={() => setChannel(id)}
                      aria-pressed={channel === id}
                      className={cn('inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[9px] font-semibold tracking-wide transition-colors',
                        channel === id
                          ? 'border-[var(--k-cyan)]/60 bg-[var(--k-cyan)]/15 text-[var(--k-cyan)]'
                          : 'border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:text-[var(--k-text)]')}
                    >
                      <Icon className="h-3 w-3" aria-hidden /> {id}
                    </button>
                  ))}
                  <Button
                    variant="outline" size="sm" disabled={busy !== null}
                    onClick={recordTouch}
                    className="h-8 ml-1 font-mono text-[10px] tracking-wide"
                  >
                    {busy === 'touch' ? <Loader2 className="h-3 w-3 mr-1 animate-spin" aria-hidden /> : <Send className="h-3 w-3 mr-1" aria-hidden />}
                    RECORD
                  </Button>
                </div>
              </div>

              {/* Stage controls */}
              <div className="space-y-2">
                <div className="k-label !text-[9px]">STAGE</div>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="outline" size="sm" disabled={busy !== null || selected.stage === 'ENGAGED'} onClick={() => setStage('ENGAGED')}
                    className="h-8 font-mono text-[10px] border-[#10b981]/40 text-[#34d399] hover:bg-[#10b981]/10 hover:text-[#34d399]">
                    {busy === 'stage-ENGAGED' ? <Loader2 className="h-3 w-3 mr-1 animate-spin" aria-hidden /> : <TrendingUp className="h-3 w-3 mr-1" aria-hidden />}
                    ENGAGED
                  </Button>
                  <Button variant="outline" size="sm" disabled={busy !== null || selected.stage === 'RETIRED'} onClick={() => setStage('RETIRED')}
                    className="h-8 font-mono text-[10px] border-[#ef4444]/40 text-[#f87171] hover:bg-[#ef4444]/15 hover:text-[#f87171]">
                    {busy === 'stage-RETIRED' ? <Loader2 className="h-3 w-3 mr-1 animate-spin" aria-hidden /> : <CircleAlert className="h-3 w-3 mr-1" aria-hidden />}
                    RETIRE
                  </Button>
                </div>
                <p className="text-[9px] text-[var(--k-faint)] font-mono">WORM: contacts are retired, never deleted. Draft → DRAFTED, touch → TOUCHED automatically.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Action ledger tail */}
      <div className="k-panel p-4">
        <SectionTitle right={<span className="k-label !text-[9px]">chain head {shortHash(snap.chainHead)}</span>}>
          ACTION LEDGER · LAST {snap.actions.length}
        </SectionTitle>
        <div className="max-h-56 overflow-y-auto custom-scrollbar space-y-1" aria-live="polite">
          {snap.actions.length === 0 && <p className="k-label !text-[9px]">no actions yet — the chain starts at the first draft or touch</p>}
          {snap.actions.map((a) => (
            <ActionLine key={a.id} action={a} contacts={snap.contacts} />
          ))}
        </div>
      </div>
    </div>
  )
}

function ActionLine({ action, contacts }: { action: ActionRow; contacts: ContactRow[] }) {
  const contact = contacts.find((c) => c.id === action.contactId)
  const payload = JSON.parse(action.payload) as { channel?: string; stage?: string; aiGenerated?: boolean }
  const detail =
    action.type === 'TOUCH' ? (payload.channel ?? '')
    : action.type === 'DRAFT' ? (payload.aiGenerated ? 'z-ai' : 'template')
    : (payload.stage ?? '')
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--k-border)] pb-1 font-mono text-[10px]">
      <span className="text-[var(--k-faint)] shrink-0">{new Date(action.actedAt).toLocaleTimeString('en-ZA', { hour12: false })}</span>
      <span className="text-[var(--k-text)] truncate max-w-[180px]">{contact ? contact.company : action.contactId.slice(0, 8)}</span>
      <StateChip state={action.type} />
      {detail && <span className="text-[var(--k-muted)]">{detail}</span>}
      <span className="ml-auto text-[var(--k-faint)] shrink-0" title={`chainHash ${action.chainHash}`}>⛓ {shortHash(action.chainHash, 12)}</span>
    </div>
  )
}

// Buyer notes mirrored client-side (rendering only — the engine owns the truth)
const GENERIC_NOTE = { why: 'Industrial operations and asset reliability.', touch: 'A short introductory call.' }
const BUYER_NOTE_FALLBACK: Record<string, { why: string; touch: string }> = {
  'BMW Group South Africa': { why: 'Plant efficiency, quality, CAPEX for automation/IoT at Rosslyn plant; board-level sign-off on strategic automation investments.', touch: 'Email 3-line value prop referencing Rosslyn plant operations; LinkedIn InMail for the MD.' },
  'Isuzu Motors South Africa': { why: 'Plant throughput, supplier quality, continuous improvement, CAPEX.', touch: 'Email ROI angle (downtime reduction); LinkedIn InMail on production goals.' },
  'Volkswagen Group Africa': { why: 'MES, IIoT, data analytics digital roadmap; budget for transformation; transition period openness to new vendors.', touch: 'LinkedIn InMail: peer benchmark + 10-min call; email: technical whitepaper.' },
  'Toyota South Africa Motors': { why: 'Supplier performance, logistics, lean/TPM initiatives; lean budget holder.', touch: 'Email: lean operations case study + cost-of-inefficiency snapshot; follow-up call.' },
  'Ford Motor Company of Southern Africa': { why: 'Vehicle telematics, connected features, IT infrastructure; CAPEX; board-level influence on manufacturing & IT strategy.', touch: 'Email: connected vehicle architecture overview + integration guide; LinkedIn referencing Ford Africa strategy.' },
  'Kumba Iron Ore Sishen Mine': { why: 'Mine digitization, predictive maintenance, OT/IT convergence; safety uptime; senior financial oversight.', touch: 'Email: mine digital transformation brief + predictive maintenance ROI and safety/uptime impact.' },
  'De Beers Venetia Mine': { why: 'Processing plant efficiency, equipment uptime, automation; CAPEX; equipment procurement.', touch: 'Email: processing plant uptime case study + maintenance ROI.' },
  'Garmin Southern Africa': { why: 'Distribution tech, inventory systems, customer platforms; digital retail.', touch: 'Email: distribution tech stack overview + implementation timeline.' },
}
