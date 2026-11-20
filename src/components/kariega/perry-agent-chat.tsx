'use client'

// ============================================================================
// KARIEGA · Perry Agent Chat — the embodied agent mesh.
//
// Perry (the Lee Perry Smith photoreal digital twin) is the face of the
// six-agent orchestrator. The user messages an agent; the agent replies via
// the LLM (server-side), the reply is spoken aloud via TTS, and Perry
// lip-syncs to the audio — the visible proof that the twin is speaking.
// Every utterance is committed to the WORM chain (PERRY_UTTERANCE receipt).
//
// Vitals + alert state are wired to the live estate: HYD tracks the Hydro-
// Gateway posterior, the alert flag flips red on a recent fail-closed event.
//
// Layout: desktop = Perry (sticky left) + chat (right); mobile = stacked.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bot, Send, Square } from 'lucide-react'
import { PerryTwinPanel, type PerryState } from '@/components/kariega/perry-twin-panel'
import { SectionTitle, SimBadge, StateChip } from '@/components/kariega/shared'
import { useBusinessState } from '@/lib/business/client'
import { useKariega } from '@/store/kariega'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

// ── The six agents (mirrors mini-services/kariega-engine/lib/agents.ts) ───────
interface AgentDef {
  id: string
  name: string
  role: string
  color: string
  initials: string
  desc: string
}
const AGENTS: AgentDef[] = [
  { id: 'orchestrator', name: 'ATLAS', role: 'Orchestrator', color: '#f59e0b', initials: 'AT', desc: 'Coordinates all sub-agents. Full control access.' },
  { id: 'dvr', name: 'SENTINEL', role: 'DVR Specialist', color: '#06b6d4', initials: 'SN', desc: 'Multi-camera event detection, motion tracking, WORM log.' },
  { id: 'vlm', name: 'ORACLE', role: 'VLM Captioner', color: '#a78bfa', initials: 'OR', desc: 'Vision-language captioning, scene understanding, semantic tagging.' },
  { id: 'mlops', name: 'PIPELINE', role: 'MLOps Runner', color: '#10b981', initials: 'PL', desc: 'Training job orchestration, model versioning, drift detection.' },
  { id: 'reviewer', name: 'LINTER', role: 'Code Reviewer', color: '#94a3b8', initials: 'LT', desc: 'Static analysis, security review, PR suggestions, shellcheck gates.' },
  { id: 'inference', name: 'FORGE', role: 'Inference Server', color: '#e77aa8', initials: 'FG', desc: 'Model serving, sandbox inference, GPU allocation, streaming endpoints.' },
]

// ── Chat message ─────────────────────────────────────────────────────────────
interface ChatMsg {
  id: string
  role: 'user' | 'agent'
  agentId?: string
  agentName?: string
  agentColor?: string
  text: string
  wormSeq?: number
  at: number
  speaking?: boolean
}

const WELCOME: ChatMsg = {
  id: 'welcome',
  role: 'agent',
  agentId: 'orchestrator',
  agentName: 'ATLAS',
  agentColor: '#f59e0b',
  text: 'Perry online. I am ATLAS, the orchestrator. Address any of the six agents — your message is receipted to the WORM chain and I will reply through the twin.',
  at: Date.now(),
}

export function PerryAgentChat() {
  const [activeAgent, setActiveAgent] = useState<AgentDef>(AGENTS[0])
  const [messages, setMessages] = useState<ChatMsg[]>([WELCOME])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [perryExpr, setPerryExpr] = useState<PerryState>('idle')
  const [hydroPosterior, setHydroPosterior] = useState<number | null>(null)

  const { data: business } = useBusinessState()
  const engine = useKariega()
  const { toast } = useToast()
  const scrollRef = useRef<HTMLDivElement>(null)
  const blobUrlRef = useRef<string | null>(null)

  const wormHead = business?.worm?.head ?? business?.chain?.head ?? ''
  const agentsOnline = engine.agents.filter((a) => a.status !== 'offline').length
  // alert if a recent fail-closed/leak event (< 5s)
  const lastNotice = engine.lastEventNotice
  const alert = !!(lastNotice && Date.now() - lastNotice.ts < 5000)

  // ── poll hydro posterior (drives Perry's HYD vital) ────────────────────────
  useEffect(() => {
    let alive = true
    const poll = async () => {
      try {
        const r = await fetch('/api/hydro/state', { cache: 'no-store' })
        if (!r.ok) return
        const j = await r.json()
        const p = j?.data?.posterior
        if (alive && typeof p === 'number') setHydroPosterior(p)
      } catch {
        /* network blip — Perry keeps the last good vital, never fabricates */
      }
    }
    const immediate = setTimeout(() => void poll(), 0)
    const id = setInterval(() => void poll(), 4000)
    return () => {
      alive = false
      clearTimeout(immediate)
      clearInterval(id)
    }
  }, [])

  // ── auto-scroll the chat to the latest message ─────────────────────────────
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  // ── revoke the previous blob URL when a new one is set ─────────────────────
  useEffect(() => {
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
    }
  }, [])

  // ── send a message → agent reply → Perry speaks ────────────────────────────
  const send = useCallback(async () => {
    const text = input.trim()
    if (!text || busy) return
    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: 'user', text, at: Date.now() }
    setMessages((m) => [...m, userMsg])
    setInput('')
    setBusy(true)
    setPerryExpr('listening')

    try {
      // 1. agent reply (LLM + WORM receipt, server-side)
      const res = await fetch('/api/v1/business/perry/respond', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: text, agentId: activeAgent.id }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || `respond ${res.status}`)
      }
      const agentMsg: ChatMsg = {
        id: `a-${Date.now()}`,
        role: 'agent',
        agentId: activeAgent.id,
        agentName: data.agentName ?? activeAgent.name,
        agentColor: activeAgent.color,
        text: data.reply,
        wormSeq: data.wormSeq,
        at: Date.now(),
      }
      setMessages((m) => [...m, agentMsg])

      // 2. TTS audio (server-side) → blob → Perry lip-syncs
      const sres = await fetch('/api/v1/business/perry/speak', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: data.reply }),
      })
      if (!sres.ok) {
        // reply succeeded but TTS failed — Perry shows the text but stays idle
        toast({ title: 'Perry voice unavailable', description: 'Reply committed to WORM; audio synthesis failed.', variant: 'destructive' })
        setPerryExpr('idle')
        return
      }
      const blob = await sres.blob()
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
      const url = URL.createObjectURL(blob)
      blobUrlRef.current = url
      setAudioUrl(url) // Perry panel picks this up → plays → lip-syncs
      // expression flips to 'talking' internally when playback starts; until then 'listening'
    } catch (err) {
      toast({
        title: 'Agent unreachable',
        description: err instanceof Error ? err.message : 'Perry could not reach the agent mesh.',
        variant: 'destructive',
      })
      setPerryExpr('alert')
      setTimeout(() => setPerryExpr('idle'), 2500)
    } finally {
      setBusy(false)
    }
  }, [activeAgent, busy, input, toast])

  const onSpeakingChange = useCallback((speaking: boolean) => {
    setPerryExpr(speaking ? 'talking' : 'idle')
  }, [])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    void send()
  }

  return (
    <div className="space-y-3 k-fade-in" aria-label="perry agent chat">
      {/* ── header ──────────────────────────────────────────────────────────── */}
      <header className="k-panel px-3 py-2.5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="font-mono text-[13px] font-black tracking-[0.08em] text-[var(--k-text)] flex items-center gap-2">
              <Bot className="h-4 w-4 text-[#f59e0b]" aria-hidden /> PERRY · EMBODIED AGENT MESH
            </h1>
            <p className="font-mono text-[9.5px] text-[var(--k-muted)] mt-0.5 leading-snug max-w-[62ch]">
              Perry is the twin; the floor is the immutable verification layer. Message any of the six agents — the reply
              is generated server-side, spoken via TTS, and lip-synced by the avatar. Every utterance is a WORM receipt.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StateChip state="LIVE" size="sm" />
            <SimBadge />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 mt-2.5">
          <MiniStat label="AGENTS ONLINE" value={`${agentsOnline}/${AGENTS.length}`} />
          <MiniStat label="WORM SEQ" value={business?.chain?.seq ?? '—'} />
          <MiniStat label="DRIFT" value="0.00" />
        </div>
      </header>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,360px)_1fr]">
        {/* ── left: Perry twin panel (sticky on desktop) ──────────────────────── */}
        <div className="lg:sticky lg:top-3 self-start">
          <PerryTwinPanel
            audioUrl={audioUrl}
            expression={perryExpr}
            alert={alert}
            hydroPosterior={hydroPosterior}
            wormHead={wormHead}
            onSpeakingChange={onSpeakingChange}
            height={300}
          />
          {/* agent quick-select under Perry */}
          <div className="k-panel p-2 mt-3">
            <SectionTitle right={<span className="k-label !text-[9px]">{AGENTS.length} agents</span>}>SPEAK TO</SectionTitle>
            <div className="grid grid-cols-3 gap-1.5">
              {AGENTS.map((a) => {
                const active = a.id === activeAgent.id
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setActiveAgent(a)}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded border px-1.5 py-2 transition-colors',
                      active ? 'border-[var(--k-amber)]/60 bg-[var(--k-amber-t)]' : 'border-[var(--k-border)] bg-[var(--k-panel-hi)] hover:bg-[var(--k-panel-hi2)]',
                    )}
                    aria-pressed={active}
                    title={`${a.name} · ${a.role}`}
                  >
                    <span
                      className="grid place-items-center h-6 w-6 rounded font-mono text-[9px] font-bold"
                      style={{ background: `${a.color}22`, color: a.color, border: `1px solid ${a.color}55` }}
                      aria-hidden
                    >
                      {a.initials}
                    </span>
                    <span className={cn('font-mono text-[8.5px] font-bold tracking-wide', active ? 'text-[#fbbf24]' : 'text-[var(--k-muted)]')}>{a.name}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* ── right: the chat ───────────────────────────────────────────────── */}
        <section className="k-panel flex flex-col" aria-label="agent chat transcript">
          {/* chat header */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--k-border)]">
            <div className="flex items-center gap-2">
              <span
                className="grid place-items-center h-6 w-6 rounded font-mono text-[9px] font-bold"
                style={{ background: `${activeAgent.color}22`, color: activeAgent.color, border: `1px solid ${activeAgent.color}55` }}
                aria-hidden
              >
                {activeAgent.initials}
              </span>
              <span className="font-mono text-[11px] font-bold tracking-wide">{activeAgent.name}</span>
              <span className="font-mono text-[9px] text-[var(--k-faint)]">· {activeAgent.role}</span>
            </div>
            <span className="font-mono text-[8.5px] text-[var(--k-faint)] truncate max-w-[40%]" title={activeAgent.desc}>{activeAgent.desc}</span>
          </div>

          {/* message scroll */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[44vh] lg:max-h-[52vh] k-scroll"
            role="log"
            aria-live="polite"
            aria-label="agent chat messages"
          >
            {messages.map((m) => (
              <MsgBubble key={m.id} msg={m} />
            ))}
            {busy && (
              <div className="flex items-center gap-2 text-[var(--k-faint)]">
                <span className="grid place-items-center h-6 w-6 rounded font-mono text-[9px] font-bold" style={{ background: `${activeAgent.color}22`, color: activeAgent.color }} aria-hidden>
                  {activeAgent.initials}
                </span>
                <span className="font-mono text-[9px] animate-pulse">{activeAgent.name} thinking…</span>
              </div>
            )}
          </div>

          {/* input row */}
          <form onSubmit={submit} className="flex items-end gap-2 p-2 border-t border-[var(--k-border)]">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
              rows={1}
              placeholder={`Message ${activeAgent.name}…  (Enter to send · Shift+Enter for newline)`}
              className="flex-1 resize-none bg-[var(--k-panel-hi)] border border-[var(--k-border)] rounded px-2.5 py-2 text-[12px] text-[var(--k-text)] placeholder:text-[var(--k-faint)] focus:outline-none focus:border-[var(--k-cyan)]/50 max-h-24"
              aria-label={`message to ${activeAgent.name}`}
              disabled={busy}
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className={cn(
                'inline-flex items-center gap-1.5 rounded border px-3 py-2 font-mono text-[10px] font-bold tracking-wide shrink-0 transition-colors',
                busy || !input.trim()
                  ? 'border-[var(--k-border)] bg-[var(--k-panel-hi)] text-[var(--k-faint)] cursor-not-allowed'
                  : 'border-[#f59e0b]/50 bg-[var(--k-amber-t)] text-[#fbbf24] hover:bg-[var(--k-amber-t)]/80',
              )}
            >
              {busy ? <Square className="h-3 w-3" aria-hidden /> : <Send className="h-3 w-3" aria-hidden />}
              {busy ? 'SENDING' : 'SEND'}
            </button>
          </form>
        </section>
      </div>
    </div>
  )
}

// ── Message bubble ───────────────────────────────────────────────────────────
function MsgBubble({ msg }: { msg: ChatMsg }) {
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] rounded-lg rounded-br-sm bg-[var(--k-amber-t)] border border-[#f59e0b]/30 px-2.5 py-1.5">
          <p className="text-[12px] text-[var(--k-text)] leading-snug whitespace-pre-wrap break-words">{msg.text}</p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-2">
      <span
        className="grid place-items-center h-6 w-6 rounded font-mono text-[9px] font-bold shrink-0 mt-0.5"
        style={{ background: `${msg.agentColor}22`, color: msg.agentColor, border: `1px solid ${msg.agentColor}55` }}
        aria-hidden
      >
        {AGENTS.find((a) => a.id === msg.agentId)?.initials ?? 'AT'}
      </span>
      <div className="max-w-[82%] rounded-lg rounded-bl-sm bg-[var(--k-panel-hi)] border border-[var(--k-border)] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className="font-mono text-[9px] font-bold" style={{ color: msg.agentColor }}>{msg.agentName}</span>
          {msg.wormSeq != null && (
            <span className="font-mono text-[8px] text-[#34d399] inline-flex items-center gap-1" title="PERRY_UTTERANCE WORM receipt">
              · WORM #{msg.wormSeq}
            </span>
          )}
        </div>
        <p className="text-[12px] text-[var(--k-text)] leading-snug whitespace-pre-wrap break-words">{msg.text}</p>
      </div>
    </div>
  )
}

// ── Mini stat ────────────────────────────────────────────────────────────────
function MiniStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="k-label truncate">{label}</div>
      <div className="k-value text-sm font-semibold text-[var(--k-text)] mt-0.5">{value}</div>
    </div>
  )
}
