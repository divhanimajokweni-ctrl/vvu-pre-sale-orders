'use client'

// ============================================================================
// KARIEGA · Boot Terminal — the visible system initialization state.
//
// The system never renders 0 or null on login: it transitions through
// BOOTING → CONNECTING → SYNCING → READY, streaming the ACTUAL handshake
// (no fabricated lines — every value comes from GET /api/v1/boot):
//   1. [AUTH] operator verification          2. [SYS]  SHA-256 chain verify
//   3. [NET] Gqeberha edge nodes connect     4. [AI]   YOLO V8 Nano + LLaVA
// Graceful degradation: engine/VLM down → the log stops at [AI] DEGRADED,
// boot completes as DEGRADED and the console renders with Live Context
// widgets disabled. Motion-off renders instantly (no strobing for
// vestibular-sensitive users). SKIP hands control over early.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Terminal } from 'lucide-react'
import { useBootReport } from '@/lib/business/client'
import { useCommandCenter } from '@/store/command-center'
import { SimBadge } from '@/components/kariega/shared'
import { cn } from '@/lib/utils'

type Phase = 'BOOTING' | 'CONNECTING' | 'SYNCING' | 'READY' | 'DEGRADED'

interface Line {
  tag: string
  text: string
  result: string
  tone: 'ok' | 'warn' | 'bad' | 'info' | 'dim'
  atPhase: Phase
}

const PHASES: Phase[] = ['BOOTING', 'CONNECTING', 'SYNCING', 'READY']
const TAG_COLOR: Record<string, string> = {
  AUTH: 'text-[#34d399]',
  SYS: 'text-[var(--k-cyan)]',
  NET: 'text-[var(--k-amber)]',
  AI: 'text-[#a78bfa]',
  BUS: 'text-[#e77aa8]',
  BOOT: 'text-[var(--k-muted)]',
}
const RESULT_COLOR = { ok: 'text-[#34d399]', warn: 'text-[#fbbf24]', bad: 'text-[#f87171]', info: 'text-[var(--k-text)]', dim: 'text-[var(--k-faint)]' } as const

const STEP_MS = 620

export function BootTerminal() {
  const { data: report, isError, isLoading } = useBootReport()
  const { bootPhase, setBootPhase, setBootReport, motionOff, visualMode } = useCommandCenter()
  const [lines, setLines] = useState<Line[]>([])
  const [done, setDone] = useState(false)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  // the handshake script — built ONLY from the verified boot report
  const script = useMemo<Line[]>(() => {
    if (!report) return []
    const degraded = !report.engine.online || report.ai.status !== 'READY'
    const arr: Line[] = [
      { tag: 'BOOT', text: 'KARIEGA COMMAND CENTER · SYSTEM INITIALIZATION', result: 'v3.1.7', tone: 'dim', atPhase: 'BOOTING' },
      { tag: 'BOOT', text: 'Gqeberha corridor console · WORM-verified state machine', result: '', tone: 'dim', atPhase: 'BOOTING' },
      { tag: 'AUTH', text: 'Verifying operator credentials (JWT/TOTP boundary)…', result: `[VALID] ${report.auth.operator}`, tone: 'ok', atPhase: 'BOOTING' },
      { tag: 'SYS', text: 'Verifying SHA-256 hash chain (offline — pure math)…', result: report.worm.ok ? `[VALID] ${report.worm.entriesCount} entries` : '[TAMPERED]', tone: report.worm.ok ? 'ok' : 'bad', atPhase: 'CONNECTING' },
      { tag: 'SYS', text: `Chain head ${report.worm.head.slice(0, 16)}…`, result: `genesis ${report.worm.genesis.slice(0, 8)}…`, tone: 'dim', atPhase: 'CONNECTING' },
      { tag: 'NET', text: 'Connecting to Gqeberha Edge Nodes…', result: report.engine.online ? `[${report.engine.sites} SITES · ${report.engine.assets} ASSETS · ${report.engine.agents} AGENTS]` : '[OFFLINE]', tone: report.engine.online ? 'ok' : 'bad', atPhase: 'CONNECTING' },
      { tag: 'AI', text: `Loading ${report.ai.models.join(' + ')}…`, result: report.ai.status === 'READY' ? '[READY]' : '[DEGRADED]', tone: report.ai.status === 'READY' ? 'ok' : 'warn', atPhase: 'SYNCING' },
    ]
    if (!report.engine.online || report.ai.status !== 'READY') {
      arr.push({ tag: 'SYS', text: 'Graceful degradation engaged — Live Context widgets disabled until recovery', result: '[DEGRADED]', tone: 'warn', atPhase: 'SYNCING' })
    }
    arr.push(
      { tag: 'BUS', text: 'Hydrating business registry (operator · gates · nodes · rails)…', result: report.business.isEmpty ? '[DAY 0 — ONBOARDING FUNNEL ARMED]' : `[${report.business.nodes} NODES · SOAK ${report.business.steadyHoursBest}h]`, tone: report.business.isEmpty ? 'warn' : 'info', atPhase: 'SYNCING' },
      { tag: 'SYS', text: degraded ? 'Handshake complete — degraded mode' : 'Handshake complete — all subsystems verified', result: degraded ? '[DEGRADED]' : '[READY]', tone: degraded ? 'warn' : 'ok', atPhase: 'READY' },
    )
    return arr
  }, [report])

  // handshake completion — derived once the streamed script reaches its end
  const finish = useCallback((s: Line[]) => {
    const degraded = s.some((l) => l.tone === 'warn' && (l.tag === 'SYS' || l.tag === 'AI') && l.result.includes('DEGRADED'))
    setBootPhase(degraded ? 'DEGRADED' : 'READY')
    setDone(true)
  }, [setBootPhase])

  // stream the script line-by-line — every transition is timeout-scheduled
  // (async by construction); motion-off / query failure render instantly.
  useEffect(() => {
    if (!script.length) return
    let cancelled = false
    const local: ReturnType<typeof setTimeout>[] = []
    const delay = (ms: number, fn: () => void) => {
      local.push(setTimeout(() => { if (!cancelled) fn() }, ms))
    }
    const finishStream = () => finish(script)

    if (motionOff || isError) {
      delay(0, () => {
        setLines(script)
        finishStream()
      })
    } else {
      let i = 0
      const next = () => {
        if (i >= script.length) {
          finishStream()
          return
        }
        const idx = i
        delay(0, () => {
          setLines(script.slice(0, idx + 1))
          setBootPhase(script[idx].atPhase)
        })
        delay(idx === 0 ? 260 : STEP_MS, next)
        i += 1
      }
      delay(0, next)
    }
    return () => {
      cancelled = true
      local.forEach(clearTimeout)
    }
  }, [script, motionOff, isError, finish, setBootPhase])

  // error path — the handshake itself failed (API unreachable): fail visible
  useEffect(() => {
    if (!isError) return
    const t = setTimeout(() => {
      setBootPhase('DEGRADED')
      setDone(true)
    }, 0)
    return () => clearTimeout(t)
  }, [isError, setBootPhase])

  // keep the terminal pinned to the newest line
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines])

  // report arrival → hand it to the console
  useEffect(() => {
    if (report) setBootReport(report)
  }, [report, setBootReport])

  const progress = script.length ? Math.round((lines.length / script.length) * 100) : 0
  const activePhase = bootPhase === 'IDLE' ? 'BOOTING' : bootPhase
  const visiblePhase = done ? (activePhase === 'DEGRADED' ? 'DEGRADED' : 'READY') : activePhase

  return (
    <div className="kariega h-[100dvh] flex flex-col bg-[var(--k-bg-deep)]" data-visual={visualMode} data-motion={motionOff ? 'off' : 'on'} style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }} role="status" aria-busy={!done}>
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-6 max-w-3xl mx-auto w-full">
        {/* brand mark */}
        <div className="flex items-center gap-3 mb-6">
          <div
            className="grid place-items-center h-9 w-9 rounded-md font-mono text-[14px] font-black text-black k-brand-glow"
            style={{ background: 'linear-gradient(135deg, #f59e0b, #b45309)' }}
            aria-hidden
          >
            K3
          </div>
          <div>
            <div className="text-[15px] font-bold tracking-tight">KARIEGA</div>
            <div className="k-label">MLOps COMMAND &amp; CONTROL</div>
          </div>
          <SimBadge />
        </div>

        {/* phase rail */}
        <ol className="flex items-center gap-1.5 mb-4 flex-wrap justify-center" aria-label="boot phases">
          {PHASES.map((p, i) => {
            const reached = PHASES.indexOf(visiblePhase === 'DEGRADED' ? 'SYNCING' : visiblePhase) >= i || (done && visiblePhase === 'DEGRADED' && i >= PHASES.indexOf('SYNCING'))
            return (
              <li key={p} className="flex items-center gap-1.5">
                <span
                  className={cn(
                    'font-mono text-[9px] font-bold tracking-widest px-2 py-0.5 rounded border',
                    visiblePhase === p
                      ? p === 'READY' ? 'border-[#10b981]/50 bg-[var(--k-green-t)] text-[#34d399]' : 'border-[var(--k-amber)]/50 bg-[var(--k-amber-t)] text-[#fbbf24]'
                      : reached ? 'border-[#10b981]/30 text-[#34d399]/80' : 'border-[var(--k-border)] text-[var(--k-faint)]',
                  )}
                >
                  {p}
                </span>
                {i < PHASES.length - 1 && <span className="text-[var(--k-faint)] text-[9px]" aria-hidden>→</span>}
              </li>
            )
          })}
          {visiblePhase === 'DEGRADED' && (
            <li className="font-mono text-[9px] font-bold tracking-widest px-2 py-0.5 rounded border border-[#ef4444]/50 bg-[var(--k-red-t)] text-[#f87171]">DEGRADED</li>
          )}
        </ol>

        {/* progress bar */}
        <div className="w-full mb-3">
          <div className="k-boot-bar"><div style={{ width: `${progress}%` }} /></div>
        </div>

        {/* the terminal */}
        <div
          ref={scrollRef}
          className="k-terminal w-full k-panel !bg-[var(--k-bg-deep)] p-4 sm:p-5 text-[11px] sm:text-[12px] max-h-[46dvh] overflow-y-auto custom-scrollbar"
          aria-label="boot handshake log"
        >
          {isLoading && !lines.length && (
            <div className="k-terminal-line text-[var(--k-faint)]">
              <span className="k-terminal-tag text-[var(--k-faint)]">BOOT</span>
              <span>establishing channel to command center…</span>
              <span className="k-terminal-cursor" aria-hidden />
            </div>
          )}
          {lines.map((l, i) => (
            <div key={i} className="k-terminal-line">
              <span className={cn('k-terminal-tag', TAG_COLOR[l.tag] ?? 'text-[var(--k-muted)]')}>{l.tag}</span>
              <span className="text-[var(--k-text)]/90">{l.text}</span>
              {l.result && <span className={cn('ml-auto pl-4 font-bold', RESULT_COLOR[l.tone])}>{l.result}</span>}
            </div>
          ))}
          {!done && (
            <div className="k-terminal-line">
              <span className="k-terminal-tag text-[var(--k-faint)]">···</span>
              <span className="k-terminal-cursor" aria-hidden />
            </div>
          )}
          {done && (
            <div className="k-terminal-line mt-2 pt-2 border-t border-[var(--k-border)]">
              <span className="k-terminal-tag text-[#34d399]">OK</span>
              <span className="text-[var(--k-muted)]">entering console —</span>
              <span className="text-[#fbbf24]">SIM ESTATE</span>
              <span className="text-[var(--k-muted)]">· ZERO-PRIMITIVES LAW · FAIL-CLOSED DOCTRINE</span>
            </div>
          )}
        </div>

        {/* skip / enter */}
        <div className="mt-4 flex items-center gap-3">
          <button
            onClick={() => { setLines(script); if (script.length) finish(script) }}
            disabled={done || !script.length}
            className="font-mono text-[10px] tracking-widest text-[var(--k-muted)] border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] rounded px-3 py-1.5 hover:text-[var(--k-text)] hover:bg-[var(--k-panel-hi2)] disabled:opacity-40"
          >
            {done ? 'ENTERING CONSOLE…' : 'SKIP BOOT ▸'}
          </button>
          {done && <Terminal className="h-3.5 w-3.5 text-[#34d399]" aria-hidden />}
        </div>
      </div>

      <footer className="flex items-center justify-center gap-2 h-8 border-t border-[var(--k-border)] bg-[var(--k-panel)] k-label !text-[8.5px] shrink-0" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <span>VISIBLE VERIFICATION BUILDS TRUST — VVU ETHOS</span>
      </footer>
    </div>
  )
}
