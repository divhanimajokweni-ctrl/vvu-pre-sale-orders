'use client'

// ============================================================================
// KARIEGA · FAIL_CLOSED overlay — the Constitution, Rule 3.
//
// APU temp > 85°C or churn > 40% → the system LOCKS. Full-screen red field,
// scanlines, the breach detail, and exactly one exit: the Class A TOTP
// override. The unlock code is seeded from the WORM head (last 6 hex — a
// code only someone reading the chain could know), and the override itself
// is a receipt (FAIL_CLOSED_OVERRIDE) on that same chain.
// While an override window is active the overlay lifts into a read-only
// preservation banner — evidence is still safe, mutations stay closed.
// ============================================================================

import { useEffect, useState } from 'react'
import { Lock, ShieldAlert, Unlock } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { apiGet, apiPost } from '@/lib/kariega/client'
import { useCommandCenter } from '@/store/command-center'
import type { BusinessState, UserRole } from '@/lib/business/types'
import { cn } from '@/lib/utils'

export function FailClosedOverlay({ business, role, now }: { business: BusinessState; role: UserRole; now: number }) {
  const { toast } = useToast()
  const { unlockUntil, setUnlockUntil } = useCommandCenter()
  const [code, setCode] = useState('')
  const [hint, setHint] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const overrideActive = unlockUntil != null && now < unlockUntil
  const active = business.locked.active && !overrideActive

  // fetch the Class A hint lazily (the hint IS the chain tail — deliberately)
  useEffect(() => {
    if (!active || role !== 'FOUNDER_CLASS_A' || hint != null) return
    apiGet<{ hint: string }>('/api/v1/system/unlock').then((r) => setHint(r.hint)).catch(() => setHint('unavailable — chain unreachable'))
  }, [active, role, hint])

  // clear a stale override window
  useEffect(() => {
    if (unlockUntil != null && now >= unlockUntil) setUnlockUntil(null)
  }, [unlockUntil, now, setUnlockUntil])

  async function unlock() {
    if (code.trim().length !== 6) {
      setError('6-hex TOTP required')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await apiPost<{ ok: boolean; until?: number; error?: string }>('/api/v1/system/unlock', { code: code.trim(), role })
      if (res.ok && res.until) {
        setUnlockUntil(res.until)
        toast({
          title: 'FAIL_CLOSED override accepted',
          description: `Receipt on chain · read-only preservation until ${new Date(res.until).toLocaleTimeString('en-ZA', { hour12: false })}. Remediate the breach — the lock re-engages if the threshold still reads.`,
        })
        setCode('')
      } else {
        setError(res.error ?? 'override rejected')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'override failed')
    } finally {
      setBusy(false)
    }
  }

  if (!active && !overrideActive) return null

  // ── override window: the console is readable, mutations stay closed ──────
  if (!active && overrideActive) {
    const mins = Math.max(0, Math.ceil(((unlockUntil ?? 0) - now) / 60_000))
    return (
      <div
        role="status"
        className="flex items-center gap-2 px-3 h-8 border-b border-[#f59e0b]/40 bg-[var(--k-amber-t)] font-mono text-[9.5px] font-bold tracking-widest text-[#fbbf24] shrink-0"
      >
        <Unlock className="h-3 w-3" aria-hidden />
        <span>CLASS A OVERRIDE ACTIVE — READ-ONLY PRESERVATION · {mins} MIN REMAINING · MUTATIONS FAIL CLOSED</span>
      </div>
    )
  }

  // ── the lock itself ───────────────────────────────────────────────────────
  const isThermal = business.locked.reason === 'APU_TEMP'
  return (
    <div className="k-lockfield fixed inset-0 z-[100] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-label="system locked — fail closed">
      <span className="k-scanbar" aria-hidden />
      <div className="absolute inset-x-0 top-0 h-1 bg-[#ef4444]/80" aria-hidden />

      <div className="relative w-full max-w-lg k-panel !bg-[#0b0c12]/95 !border-[#ef4444]/50 p-6 sm:p-8 text-center space-y-5 shadow-[0_0_60px_rgba(239,68,68,0.25)]">
        <ShieldAlert className="h-10 w-10 text-[#f87171] mx-auto" aria-hidden />
        <div>
          <h1 className="text-lg font-black tracking-tight text-[#f87171]">SYSTEM LOCKED</h1>
          <p className="k-label !text-[9.5px] mt-1.5 !text-[#fca5a5]">
            {isThermal ? 'THERMAL' : 'FINANCIAL'} THRESHOLD BREACHED — PRESERVING POPIA COMPLIANCE
          </p>
        </div>

        <p className="font-mono text-[11px] leading-relaxed text-[var(--k-text)]/90 border border-[var(--k-border)] bg-black/40 rounded-md p-3 text-left">
          {business.locked.detail}
        </p>

        <div className="font-mono text-[10px] text-[var(--k-muted)] leading-relaxed text-left space-y-1">
          <p>· The estate renders read-only. Every mutation endpoint fails closed.</p>
          <p>· Evidence spine intact: WORM chain seq {business.chain.seq} · head {business.chain.head.slice(0, 12)}…</p>
          <p>· Only CLASS A may unlock — via TOTP seeded from the chain itself.</p>
        </div>

        {role === 'FOUNDER_CLASS_A' ? (
          <div className="space-y-2 text-left">
            <label htmlFor="totp" className="k-label !text-[9px]">CLASS A TOTP OVERRIDE</label>
            <div className="flex gap-2">
              <input
                id="totp"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6))}
                onKeyDown={(e) => { if (e.key === 'Enter') void unlock() }}
                placeholder="______"
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                className="flex-1 rounded-md border border-[#ef4444]/50 bg-black/60 px-3 py-2.5 font-mono text-[15px] tracking-[0.4em] text-[#f87171] placeholder:text-[var(--k-faint)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#ef4444]"
              />
              <button
                onClick={() => void unlock()}
                disabled={busy || code.length !== 6}
                className={cn(
                  'inline-flex items-center gap-2 rounded-md border border-[#ef4444]/60 bg-[var(--k-red-t)] px-4 py-2.5 font-mono text-[10px] font-bold tracking-widest text-[#f87171] hover:bg-[#ef4444]/25 disabled:opacity-40',
                  busy && 'animate-pulse',
                )}
              >
                <Unlock className="h-3.5 w-3.5" aria-hidden />
                {busy ? 'VERIFYING…' : 'UNLOCK'}
              </button>
            </div>
            {hint && <p className="font-mono text-[9.5px] text-[var(--k-faint)]">hint · {hint}</p>}
            {error && <p className="font-mono text-[9.5px] text-[#f87171]">{error}</p>}
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-[var(--k-muted)] border border-[var(--k-border)] rounded-md px-3 py-2.5">
            <Lock className="h-3.5 w-3.5 text-[#f87171]" aria-hidden />
            CLASS A OVERRIDE REQUIRED — CONTACT THE FOUNDER
          </div>
        )}

        <p className="font-mono text-[8.5px] text-[var(--k-faint)] tracking-widest">
          THE LOCK IS THE FEATURE · FAIL-CLOSED DOCTRINE · THE OVERRIDE IS A RECEIPT
        </p>
      </div>
    </div>
  )
}
