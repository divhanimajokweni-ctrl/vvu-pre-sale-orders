'use client'

// ============================================================================
// KARIEGA · The Onboarding Funnel — "The Kariega Protocol".
//
// Day 0 doctrine: a new account owns NO data, NO cameras, NO revenue. The
// console refuses to render zeros as if they were truth — it renders the
// PROTOCOL: the Trust Gate progression (3A identity → evidence → settlement,
// 3B recurring revenue, 3C telemetry soak) that gates every capability of
// the Constitution until STEADY_STATE_LOCKED.
//
// Every action below is a REAL state transition: POST-only, WORM-receipted,
// invalidated through React Query. Step completion is DERIVED from the
// business state — never from local optimism. RBAC: Class A executes;
// Class B observes read-only; Operators do not run the Protocol.
// ============================================================================

import { useMemo, useRef, useState } from 'react'
import type { DragEvent, ChangeEvent } from 'react'
import {
  BadgeCheck,
  Building2,
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  Factory,
  FileUp,
  Globe2,
  Landmark,
  Lock,
  LockOpen,
  Map,
  Rocket,
  ScrollText,
  Thermometer,
  Timer,
  UploadCloud,
} from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { SimBadge, StateChip } from '@/components/kariega/shared'
import { useBusinessAction, useBusinessState } from '@/lib/business/client'
import { useCommandCenter } from '@/store/command-center'
import type { BusinessNode, TrustGateInfo, UserRole } from '@/lib/business/types'
import { cn } from '@/lib/utils'

const HOUSE_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded border px-3 py-1.5 font-mono text-[9.5px] font-bold tracking-widest uppercase whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_PRIMARY = `${HOUSE_BTN} border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399] hover:bg-[#10b981]/20`
const BTN_SECONDARY = `${HOUSE_BTN} border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] hover:text-[var(--k-text)]`
const BTN_AMBER = `${HOUSE_BTN} border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24] hover:bg-[#f59e0b]/20`

export function OnboardingFunnel() {
  const { role } = useCommandCenter()
  const { data: business, isLoading, isError, refetch } = useBusinessState()
  const action = useBusinessAction()
  const { toast } = useToast()
  const isClassA = role === 'FOUNDER_CLASS_A'

  // ── local interaction state (completion is server-derived, this is not) ──
  const [identity, setIdentity] = useState({ company: '', cipc: '', bbbee: 'Level 1', vat: '' })
  const [identityBusy, setIdentityBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [evidenceBusy, setEvidenceBusy] = useState(false)
  const [uploaded, setUploaded] = useState<{ name: string; sha256: string }[]>([])
  const [provisionBusy, setProvisionBusy] = useState(false)
  const [warpBusy, setWarpBusy] = useState<number | null>(null)
  const [payBusy, setPayBusy] = useState<number | null>(null)
  const [payProvider, setPayProvider] = useState<'PAYSTACK' | 'STITCH'>('PAYSTACK')
  const [dossier, setDossier] = useState<string | null>(null)
  const [twinBusy, setTwinBusy] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const gates = business?.gates ?? []
  const gate = (id: '3A' | '3B' | '3C') => gates.find((g) => g.id === id)
  const activeNodes = useMemo(() => (business?.nodes ?? []).filter((n: BusinessNode) => !n.retired && n.status !== 'RETIRED'), [business?.nodes])
  const bestSoak = activeNodes.reduce((m, n) => Math.max(m, n.steadyHours), 0)
  const steadyCount = activeNodes.filter((n) => n.status === 'STEADY_STATE').length
  const allCertified = gates.length > 0 && gates.every((g) => g.state === 'CERTIFIED')

  const identityVerified = business?.profile.cipcStatus === 'VERIFIED'
  const evidenceOnTrail = (gate('3A')?.progress ?? 0) >= 0.67 || gate('3A')?.state === 'CERTIFIED'

  // ── actions (each appends a WORM receipt server-side, then invalidates) ───
  async function submitIdentity() {
    if (!identity.company.trim() || !identity.cipc.trim()) {
      toast({ title: 'Identity incomplete', description: 'Company name and CIPC registration number are required for ProofBridge verification.', variant: 'destructive' })
      return
    }
    setIdentityBusy(true)
    const res = await action.run<{ ok?: boolean; cipcVerified?: boolean; error?: string }>('/api/v1/business/identity', identity)
    setIdentityBusy(false)
    if (res.ok) {
      toast({
        title: res.cipcVerified ? 'IDENTITY_VERIFIED · ProofBridge' : 'ProofBridge: format unregistered',
        description: res.cipcVerified
          ? 'CIPC registry match — 30s verification window closed. The Compliance module is unlocked and Gate 3A moved to PENDING.'
          : 'Manual review path — the CIPC number did not match the registry format. Receipt on chain regardless.',
        variant: res.cipcVerified ? 'default' : 'destructive',
      })
    } else {
      toast({ title: 'Identity verification failed closed', description: res.error, variant: 'destructive' })
    }
  }

  async function uploadEvidence(files: File[]) {
    if (!files.length) return
    setEvidenceBusy(true)
    try {
      const fd = new FormData()
      files.slice(0, 6).forEach((f) => fd.append('files', f))
      const res = await fetch('/api/v1/business/evidence', { method: 'POST', body: fd })
      const body = (await res.json()) as { ok?: boolean; files?: { name: string; sha256: string }[]; error?: string }
      if (body.ok) {
        setUploaded(body.files ?? [])
        toast({ title: 'INVOICE_VERIFIED · evidence on trail', description: `${body.files?.length ?? 0} file(s) committed by SHA-256 content hash. Gate 3A progress advanced to 67%.` })
      } else {
        toast({ title: 'Evidence upload failed closed', description: body.error, variant: 'destructive' })
      }
    } catch (err) {
      toast({ title: 'Evidence upload failed closed', description: err instanceof Error ? err.message : String(err), variant: 'destructive' })
    } finally {
      setEvidenceBusy(false)
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    void uploadEvidence([...e.dataTransfer.files])
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    void uploadEvidence([...(e.target.files ?? [])])
    e.target.value = ''
  }

  async function simulatePayment(amountZar: number, trustGate: string) {
    setPayBusy(amountZar)
    const res = await action.run<{ ok?: boolean; duplicate?: boolean; error?: string }>('/api/v1/business/integrations/simulate-payment', { provider: payProvider, amountZar, trustGate, nodeId: activeNodes[0]?.code ?? 'GQE-N01' })
    setPayBusy(null)
    if (res.ok) {
      toast({
        title: res.duplicate ? 'Replay suppressed — idempotent' : `PAYMENT_SUCCESS · ${payProvider} · R${amountZar.toLocaleString('en-ZA')}`,
        description: res.duplicate
          ? 'The same event_id already settled — MRR unchanged (no double-count).'
          : trustGate === '3A'
            ? 'First R5,000 settled on the trail — Gate 3A CERTIFIED.'
            : 'Verified webhook settlement — MRR accumulator advanced toward Gate 3B.',
      })
    } else {
      toast({ title: 'Settlement failed closed', description: res.error, variant: 'destructive' })
    }
  }

  async function provisionNode() {
    setProvisionBusy(true)
    const res = await action.run<{ ok?: boolean; node?: { code: string; site: string }; error?: string }>('/api/v1/business/nodes', { simulated: true })
    setProvisionBusy(false)
    if (res.ok && res.node) {
      toast({ title: `NODE_PROVISIONED · ${res.node.code}`, description: `${res.node.site} — live APU telemetry registered on the engine wire (SIM-tagged). Gate 3C soak clock running.` })
    } else {
      toast({ title: 'Provisioning failed closed', description: res.error, variant: 'destructive' })
    }
  }

  async function warp(hours: number) {
    setWarpBusy(hours)
    const res = await action.run<{ ok?: boolean; hours?: number; error?: string }>('/api/v1/business/time-warp', { hours })
    setWarpBusy(null)
    if (res.ok) toast({ title: `SIM_TIME_WARP · +${hours}h`, description: 'Soak drill advanced — SIM-tagged, never conflated with live time. A dropout below STEADY_STATE still resets the clock.' })
    else toast({ title: 'Warp failed closed', description: res.error, variant: 'destructive' })
  }

  async function initTwin(source: 'openfreemap' | 'cad') {
    setTwinBusy(source)
    const res = await action.run<{ ok?: boolean; source?: string; error?: string }>('/api/v1/business/spatial-twin', { source })
    setTwinBusy(null)
    if (res.ok) toast({ title: 'SPATIAL_TWIN_INITIALIZED', description: `${res.source} · Gqeberha Automotive & Industrial Corridor — the GIS widget now renders real estate telemetry.` })
    else toast({ title: 'Twin initialization failed closed', description: res.error, variant: 'destructive' })
  }

  async function generateDossier() {
    const res = await action.run<{ ok?: boolean; dossier?: string; error?: string }>('/api/v1/business/capability-statement')
    if (res.ok && res.dossier) setDossier(res.dossier)
    else toast({ title: 'Dossier failed closed', description: res.error, variant: 'destructive' })
  }

  // ── shared step scaffold ────────────────────────────────────────────────────
  function StepShell({ index, title, icon: Icon, state, children }: {
    index: number
    title: string
    icon: typeof Building2
    state: 'LOCKED' | 'PENDING' | 'CERTIFIED' | 'DONE' | 'TODO'
    children: React.ReactNode
  }) {
    const complete = state === 'CERTIFIED' || state === 'DONE'
    return (
      <section className="k-panel p-4 sm:p-5" data-widget>
        <div className="flex items-start gap-3 mb-3">
          <span
            className={cn(
              'grid place-items-center h-8 w-8 rounded-md border shrink-0',
              complete ? 'border-[#10b981]/50 bg-[var(--k-green-t)] text-[#34d399]' : state === 'PENDING' ? 'border-[#f59e0b]/50 bg-[var(--k-amber-t)] text-[#fbbf24]' : 'border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] text-[var(--k-faint)]',
            )}
            aria-hidden
          >
            {complete ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="k-label !text-[9px] text-[var(--k-faint)]">STEP {index}</span>
              <h3 className="text-[13px] font-bold tracking-tight">{title}</h3>
              {state === 'CERTIFIED' && <StateChip state="CERTIFIED" />}
              {state === 'PENDING' && <StateChip state="PENDING" />}
              {state === 'LOCKED' && <StateChip state="LOCKED" />}
            </div>
            {children}
          </div>
        </div>
      </section>
    )
  }

  // ── loading / error states (the funnel never pretends) ─────────────────────
  if (isLoading) {
    return (
      <div className="space-y-4 max-w-[860px] mx-auto" aria-busy="true" aria-label="loading the Kariega protocol">
        <Skeleton className="h-8 w-64 bg-[var(--k-panel-hi2)]" />
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36 w-full bg-[var(--k-panel-hi2)]" />)}
      </div>
    )
  }
  if (isError || !business) {
    return (
      <div className="k-panel p-6 text-center space-y-3 max-w-lg mx-auto">
        <p className="text-sm font-semibold">Business registry unreachable</p>
        <p className="text-[11px] text-[var(--k-muted)]">The funnel state is derived from the verified registry — nothing renders without it.</p>
        <button onClick={() => void refetch()} className={BTN_SECONDARY}>RETRY</button>
      </div>
    )
  }

  const gate3A = gate('3A')
  const gate3B = gate('3B')
  const gate3C = gate('3C')

  return (
    <div className="space-y-4 max-w-[860px] mx-auto k-fade-in">
      {/* ── Day 0 hero ──────────────────────────────────────────────────────── */}
      <div className="k-panel p-5 sm:p-6 relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-[#f59e0b] via-[#f59e0b]/20 to-transparent" aria-hidden />
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <Rocket className="h-4 w-4 text-[#fbbf24]" aria-hidden />
          <h2 className="text-[15px] font-black tracking-tight">
            {business.isEmpty ? 'DAY 0 — WELCOME TO KARIEGA' : allCertified ? 'STEADY_STATE_LOCKED — TERMINAL CONTROL' : 'THE KARIEGA PROTOCOL'}
          </h2>
          <SimBadge />
          {!isClassA && <span className="k-label !text-[9px] text-[#fbbf24] border border-[#f59e0b]/40 bg-[var(--k-amber-t)] rounded px-2 py-0.5">CLASS A EXECUTION REQUIRED — OBSERVER MODE</span>}
        </div>
        <p className="text-[12px] text-[var(--k-muted)] leading-relaxed max-w-2xl">
          {business.isEmpty
            ? 'Your console is live and honest: it shows exactly what exists — nothing. No fabricated cameras, no invented revenue. The Protocol below is the only road to STEADY_STATE_LOCKED: each Trust Gate you certify appends verifiable receipts to the WORM chain, unlocking the next capability of the Constitution.'
            : allCertified
              ? 'All Trust Gates certified. The business operates under full constitutional governance — every capability unlocked, every transition receipted, the terminal control state reached.'
              : 'Trust Gates are the progression system: identity, evidence, revenue and telemetry must each be PROVEN — never declared. Every action below is a state transition on the WORM chain.'}
        </p>
      </div>

      {/* ── Gate rail ───────────────────────────────────────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[gate3A, gate3B, gate3C].map((g) => g ? <GateCard key={g.id} gate={g} /> : null)}
      </div>

      {/* ── Phase 1 · Identity (Gate 3A prep) ────────────────────────────────── */}
      <StepShell index={1} title="IDENTITY — ProofBridge verification" icon={Building2} state={identityVerified ? 'DONE' : 'TODO'}>
        <p className="text-[11px] text-[var(--k-muted)] mb-3 leading-relaxed">
          Register the trading entity: CIPC number, B-BBEE level and VAT status. ProofBridge verifies against the registry —
          a verified identity unlocks the Compliance module and moves Gate 3A to PENDING.
        </p>
        {identityVerified ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-x-6 gap-y-1.5 font-mono text-[10px]">
              <span className="text-[var(--k-muted)]">COMPANY <span className="text-[var(--k-text)]">{business.profile.company}</span></span>
              <span className="text-[var(--k-muted)]">CIPC <span className="text-[#34d399]">{business.profile.cipc} [VERIFIED]</span></span>
              <span className="text-[var(--k-muted)]">B-BBEE <span className="text-[var(--k-text)]">{business.profile.bbbee || '—'}</span></span>
              <span className="text-[var(--k-muted)]">VAT <span className={business.profile.vatStatus === 'VERIFIED' ? 'text-[#34d399]' : 'text-[var(--k-muted)]'}>{business.profile.vat || '—'} [{business.profile.vatStatus}]</span></span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-[#34d399] font-mono">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> COMPLIANCE MODULE UNLOCKED
            </div>
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="COMPANY NAME"><Input value={identity.company} onChange={(e) => setIdentity((s) => ({ ...s, company: e.target.value }))} placeholder="Vaguely Vanity LLC (Pty) Ltd" className="h-8 bg-[var(--k-panel-hi)] border-[var(--k-border-hi)] text-[12px] font-mono" disabled={!isClassA} /></Field>
            <Field label="CIPC REG NO (YYYY/NNNNNN/NN)"><Input value={identity.cipc} onChange={(e) => setIdentity((s) => ({ ...s, cipc: e.target.value }))} placeholder="2026/259053/07" className="h-8 bg-[var(--k-panel-hi)] border-[var(--k-border-hi)] text-[12px] font-mono" disabled={!isClassA} /></Field>
            <Field label="B-BBEE LEVEL">
              <Select value={identity.bbbee} onValueChange={(v) => setIdentity((s) => ({ ...s, bbbee: v }))} disabled={!isClassA}>
                <SelectTrigger className="h-8 bg-[var(--k-panel-hi)] border-[var(--k-border-hi)] text-[12px] font-mono"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-[var(--k-panel-hi)] border-[var(--k-border-hi)]">
                  {['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Non-compliant'].map((l) => <SelectItem key={l} value={l} className="text-[11px] font-mono">{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="VAT REG NO (4XXXXXXXXX)"><Input value={identity.vat} onChange={(e) => setIdentity((s) => ({ ...s, vat: e.target.value }))} placeholder="48201234567" className="h-8 bg-[var(--k-panel-hi)] border-[var(--k-border-hi)] text-[12px] font-mono" disabled={!isClassA} /></Field>
            <button onClick={() => void submitIdentity()} disabled={!isClassA || identityBusy} className={BTN_PRIMARY + ' sm:col-span-2 justify-self-start'}>
              <Landmark className="h-3 w-3" aria-hidden />
              {identityBusy ? 'VERIFYING VIA PROOFBRIDGE…' : 'VERIFY VIA PROOFBRIDGE'}
            </button>
          </div>
        )}
      </StepShell>

      {/* ── Phase 2 · Evidence (Gate 3A) ─────────────────────────────────────── */}
      <StepShell index={2} title="EVIDENCE — pilot invoice + settlement" icon={FileUp} state={gate3A?.state ?? 'LOCKED'}>
        <p className="text-[11px] text-[var(--k-muted)] mb-3 leading-relaxed">
          Upload the Pilot Invoice and Proof of Payment — files are committed by SHA-256 content hash (INVOICE_VERIFIED on the
          trail). Settlement arrives via the payment rails: a verified charge.success webhook certifies Gate 3A at R5,000.
        </p>
        {!evidenceOnTrail ? (
          <div
            className="k-dropzone p-5 text-center space-y-2"
            data-dragging={dragging}
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <UploadCloud className={cn('h-6 w-6 mx-auto', dragging ? 'text-[#fbbf24]' : 'text-[var(--k-faint)]')} aria-hidden />
            <p className="font-mono text-[10.5px] text-[var(--k-muted)]">Drag &amp; drop evidence — or</p>
            <button onClick={() => fileRef.current?.click()} disabled={!isClassA || evidenceBusy} className={BTN_SECONDARY}>
              <UploadCloud className="h-3 w-3" aria-hidden /> {evidenceBusy ? 'HASHING + COMMITTING…' : 'BROWSE FILES'}
            </button>
            <p className="font-mono text-[9px] text-[var(--k-faint)]">never stored raw · never deletable · content-addressed</p>
            <input ref={fileRef} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx" className="sr-only" onChange={onPick} aria-label="evidence files" />
          </div>
        ) : (
          <div className="space-y-3">
            {uploaded.length > 0 && (
              <div className="font-mono text-[10px] space-y-1">
                {uploaded.map((f) => (
                  <div key={f.sha256} className="flex items-center gap-2 flex-wrap">
                    <ScrollText className="h-3 w-3 text-[var(--k-cyan)]" aria-hidden />
                    <span className="text-[var(--k-text)]">{f.name}</span>
                    <span className="text-[var(--k-faint)]">sha256 {f.sha256.slice(0, 16)}…</span>
                  </div>
                ))}
              </div>
            )}
            {gate3A?.state === 'CERTIFIED' ? (
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#34d399]">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> GATE 3A CERTIFIED — first R5,000 settled on the trail
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] text-[var(--k-muted)]">awaiting settlement —</span>
                <Select value={payProvider} onValueChange={(v) => setPayProvider(v as 'PAYSTACK' | 'STITCH')} disabled={!isClassA}>
                  <SelectTrigger className="h-7 w-[120px] bg-[var(--k-panel-hi)] border-[var(--k-border-hi)] text-[10px] font-mono"><SelectValue /></SelectTrigger>
                  <SelectContent className="bg-[var(--k-panel-hi)] border-[var(--k-border-hi)]">
                    <SelectItem value="PAYSTACK" className="text-[10px] font-mono">PAYSTACK (card)</SelectItem>
                    <SelectItem value="STITCH" className="text-[10px] font-mono">STITCH (pay-by-bank)</SelectItem>
                  </SelectContent>
                </Select>
                <button onClick={() => void simulatePayment(5000, '3A')} disabled={!isClassA || payBusy != null} className={BTN_AMBER}>
                  <CreditCard className="h-3 w-3" aria-hidden />
                  {payBusy === 5000 ? 'SETTLING…' : 'SIMULATE SETTLEMENT · R5,000'}
                </button>
                <span className="font-mono text-[9px] text-[var(--k-faint)]">HMAC-SHA512 verified · idempotent · SIM-tagged drill</span>
              </div>
            )}
          </div>
        )}
        {gate3A && <GateDetail gate={gate3A} />}
      </StepShell>

      {/* ── Phase 3 · Revenue (Gate 3B) ─────────────────────────────────────── */}
      <StepShell index={3} title="REVENUE — R50,000 verified MRR" icon={CreditCard} state={gate3B?.state ?? 'LOCKED'}>
        <p className="text-[11px] text-[var(--k-muted)] mb-3 leading-relaxed">
          Gate 3B counts VERIFIED recurring revenue only — every rand landed via a signed, idempotent webhook. Accumulate
          settlements toward the R50,000 threshold (or connect the live rails in the Integration Hub).
        </p>
        {gate3B?.state === 'CERTIFIED' ? (
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#34d399]">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> GATE 3B CERTIFIED — R50,000 verified MRR
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {[5000, 15000, 25000].map((amt) => (
                <button key={amt} onClick={() => void simulatePayment(amt, '3B')} disabled={!isClassA || payBusy != null} className={BTN_SECONDARY}>
                  <CreditCard className="h-3 w-3" aria-hidden />
                  {payBusy === amt ? 'SETTLING…' : `SIM ${payProvider} · R${amt.toLocaleString('en-ZA')}`}
                </button>
              ))}
              <span className="font-mono text-[9px] text-[var(--k-faint)]">replays suppressed on event_id — no double-count</span>
            </div>
          </div>
        )}
        {gate3B && <GateDetail gate={gate3B} />}
      </StepShell>

      {/* ── Phase 4 · Telemetry (Gate 3C) ────────────────────────────────────── */}
      <StepShell index={4} title="TELEMETRY — 3 nodes · 72.0h soak" icon={Thermometer} state={gate3C?.state ?? 'LOCKED'}>
        <p className="text-[11px] text-[var(--k-muted)] mb-3 leading-relaxed">
          Spin up three corridor edge nodes (engine-simulated APUs or physical RTSP units). Each node must HOLD
          STEADY_STATE for 72.0 continuous hours — a single dropout resets its clock. The SIM time-warp drills
          compress the wait without ever conflating with live time.
        </p>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <button onClick={() => void provisionNode()} disabled={!isClassA || provisionBusy || activeNodes.length >= 6} className={BTN_PRIMARY}>
            <Factory className="h-3 w-3" aria-hidden />
            {provisionBusy ? 'PROVISIONING…' : `PROVISION EDGE NODE${activeNodes.length ? ` (${activeNodes.length}/6)` : ''}`}
          </button>
          {[1, 8, 24, 48].map((h) => (
            <button key={h} onClick={() => void warp(h)} disabled={!isClassA || warpBusy != null || !activeNodes.length} className={BTN_SECONDARY}>
              <Timer className="h-3 w-3" aria-hidden />
              {warpBusy === h ? 'WARPING…' : `SIM WARP +${h}h`}
            </button>
          ))}
        </div>

        {activeNodes.length > 0 && (
          <div className="border border-[var(--k-border)] rounded-md overflow-hidden">
            <table className="w-full text-left font-mono text-[10px]">
              <thead className="bg-[var(--k-panel-hi)]">
                <tr className="text-[var(--k-muted)]">
                  <th className="px-2.5 py-1.5 font-semibold">NODE</th>
                  <th className="px-2.5 py-1.5 font-semibold">SITE</th>
                  <th className="px-2.5 py-1.5 font-semibold">FSM</th>
                  <th className="px-2.5 py-1.5 font-semibold">APU °C</th>
                  <th className="px-2.5 py-1.5 font-semibold">SOAK</th>
                </tr>
              </thead>
              <tbody>
                {activeNodes.map((n) => (
                  <tr key={n.code} className="border-t border-[var(--k-border)]/60">
                    <td className="px-2.5 py-1.5 text-[var(--k-text)]">{n.code}</td>
                    <td className="px-2.5 py-1.5 text-[var(--k-muted)] truncate max-w-[180px]">{n.site}</td>
                    <td className="px-2.5 py-1.5"><StateChip state={n.status} /></td>
                    <td className={cn('px-2.5 py-1.5', n.breaching ? 'text-[#f87171] font-bold' : n.tempC != null ? 'text-[var(--k-text)]' : 'text-[var(--k-faint)]')}>
                      {n.tempC != null ? n.tempC.toFixed(1) : '—'}{n.breaching ? ' ⚠' : ''}
                    </td>
                    <td className="px-2.5 py-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-[var(--k-text)] tabular-nums">{n.steadyHours.toFixed(1)}h</span>
                        <span className="text-[var(--k-faint)]">/ {n.steadyTarget}h</span>
                        <span className="k-gate-progress w-14 inline-block align-middle"><div style={{ width: `${Math.min(100, (n.steadyHours / n.steadyTarget) * 100)}%`, background: n.steadyHours >= n.steadyTarget ? '#10b981' : '#f59e0b' }} /></span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-2.5 py-1.5 border-t border-[var(--k-border)]/60 text-[9px] text-[var(--k-faint)] font-mono">
              steady {steadyCount}/{gate3C ? 3 : 3} · best soak {bestSoak.toFixed(1)}h / 72.0h — a dropout below STEADY_STATE resets that node&apos;s clock (NODE_STATUS receipt)
            </p>
          </div>
        )}
        {gate3C && <GateDetail gate={gate3C} />}
      </StepShell>

      {/* ── Phase 5 · Spatial twin + dossier CTAs ─────────────────────────────── */}
      <StepShell index={5} title="CAPABILITY DOSSIER &amp; SPATIAL TWIN" icon={Map} state={business.profile.hasDossier ? 'DONE' : 'TODO'}>
        <p className="text-[11px] text-[var(--k-muted)] mb-3 leading-relaxed">
          The dossier is generated from VERIFIED state only — every number traceable to the chain, zero unverified claims.
          Initialize the Spatial Twin to render the corridor GIS (CAD import or OpenFreeMap tiles).
        </p>
        <div className="flex flex-wrap gap-2">
          {!business.profile.spatialTwin ? (
            <>
              <button onClick={() => void initTwin('openfreemap')} disabled={!isClassA || twinBusy != null} className={BTN_SECONDARY}>
                <Globe2 className="h-3 w-3" aria-hidden /> {twinBusy === 'openfreemap' ? 'INITIALIZING…' : 'CONNECT OPENFREMAP'}
              </button>
              <button onClick={() => void initTwin('cad')} disabled={!isClassA || twinBusy != null} className={BTN_SECONDARY}>
                <Map className="h-3 w-3" aria-hidden /> {twinBusy === 'cad' ? 'IMPORTING…' : 'UPLOAD CAD (DXF/DWG)'}
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#34d399]">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> SPATIAL TWIN LIVE — corridor GIS rendering in the Command widget
            </span>
          )}
          <button onClick={() => void generateDossier()} disabled={!isClassA} className={BTN_AMBER}>
            <ScrollText className="h-3 w-3" aria-hidden /> {business.profile.hasDossier ? 'REGENERATE DOSSIER' : 'GENERATE CAPABILITY STATEMENT'}
          </button>
        </div>
      </StepShell>

      {/* ── Terminal state ─────────────────────────────────────────────────── */}
      {allCertified && (
        <div className="k-panel p-5 border-[#10b981]/40 bg-[var(--k-green-t)]/5 text-center space-y-2">
          <LockOpen className="h-5 w-5 text-[#34d399] mx-auto" aria-hidden />
          <h3 className="font-mono text-[12px] font-black tracking-[0.18em] text-[#34d399]">STEADY_STATE_LOCKED · TERMINAL CONTROL</h3>
          <p className="text-[11px] text-[var(--k-muted)] max-w-md mx-auto leading-relaxed">
            All Trust Gates certified — the Constitution now governs at full capability. Every future transition remains
            receipted; the grid, integrations and ops modules are yours to operate.
          </p>
        </div>
      )}

      {/* ── Dossier dialog ──────────────────────────────────────────────────── */}
      <Dialog open={dossier != null} onOpenChange={(o) => { if (!o) setDossier(null) }}>
        <DialogContent className="max-w-lg !bg-[var(--k-panel)] !border-[var(--k-border-hi)] max-h-[80dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-mono tracking-tight">CAPABILITY STATEMENT · WORM-VERIFIED</DialogTitle>
            <DialogDescription className="font-mono text-[9.5px]">Every figure below re-derivable from the WORM chain.</DialogDescription>
          </DialogHeader>
          <pre className="whitespace-pre-wrap font-mono text-[9.5px] leading-relaxed text-[var(--k-text)]/90 bg-[var(--k-panel-hi)] border border-[var(--k-border)] rounded-md p-3">{dossier}</pre>
          <div className="flex justify-end">
            <button
              onClick={() => { void navigator.clipboard?.writeText(dossier ?? '') }}
              className={BTN_SECONDARY}
            >
              <Copy className="h-3 w-3" aria-hidden /> COPY DOSSIER
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ── Gate card + detail (progress bars per the spec) ───────────────────────────

function GateCard({ gate }: { gate: TrustGateInfo }) {
  const color = gate.state === 'CERTIFIED' ? '#10b981' : gate.state === 'PENDING' ? '#f59e0b' : '#3a4056'
  return (
    <div className="k-panel p-3.5" data-widget>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[11px] font-black" style={{ color: gate.state === 'CERTIFIED' ? '#34d399' : gate.state === 'PENDING' ? '#fbbf24' : 'var(--k-faint)' }}>{gate.id}</span>
          <span className="text-[11px] font-semibold truncate">{gate.name}</span>
        </div>
        {gate.state === 'CERTIFIED' ? <LockOpen className="h-3.5 w-3.5 text-[#34d399] shrink-0" aria-hidden /> : gate.state === 'PENDING' ? <Timer className="h-3.5 w-3.5 text-[#fbbf24] shrink-0" aria-hidden /> : <Lock className="h-3.5 w-3.5 text-[var(--k-faint)] shrink-0" aria-hidden />}
      </div>
      <div className="k-gate-progress mb-2"><div style={{ width: `${Math.round(gate.progress * 100)}%`, background: color }} /></div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="font-mono text-[9px] text-[var(--k-muted)]">{Math.round(gate.progress * 100)}%</span>
        <StateChip state={gate.state} />
      </div>
      <p className="text-[9.5px] text-[var(--k-faint)] leading-snug line-clamp-2">{gate.requirement}</p>
    </div>
  )
}

function GateDetail({ gate }: { gate: TrustGateInfo }) {
  return (
    <p className="mt-3 pt-2 border-t border-[var(--k-border)]/60 font-mono text-[9.5px] text-[var(--k-muted)]">
      <span className="text-[var(--k-cyan)]">GATE {gate.id}</span> · {gate.detail}
    </p>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <Label className="k-label !text-[8.5px]">{label}</Label>
      {children}
    </label>
  )
}
