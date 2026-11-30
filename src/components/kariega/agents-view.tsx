'use client'

// KARIEGA · Agents view — the six-agent orchestrator mesh
// ATLAS · SENTINEL · ORACLE · PIPELINE · LINTER · FORGE

import { Bot, GitCommitHorizontal } from 'lucide-react'
import { useKariega } from '@/store/kariega'
import { SectionTitle, SimBadge, Stat, fmtAgo } from './shared'
import { cn } from '@/lib/utils'
import type { AgentInfo } from '@/lib/kariega/types'

const STATUS_DOT: Record<string, string> = {
  online: 'k-dot-live',
  busy: 'k-dot-warn',
  offline: 'k-dot-bad',
}

export function AgentsView() {
  const agents = useKariega((s) => s.agents)
  const bootedAt = useKariega((s) => s.bootedAt)
  const totalCommits = agents.reduce((n, a) => n + a.wormCommits, 0)
  const online = agents.filter((a) => a.status !== 'offline').length

  return (
    <div className="space-y-4">
      <div className="k-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <Bot className="h-4 w-4 text-[var(--k-amber)]" aria-hidden />
            <span className="text-sm font-semibold">Agent Mesh · Agent-Human Orchestration</span>
            <SimBadge />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat label="Agents" value={agents.length} tone="cyan" />
          <Stat label="Online" value={online} tone="good" />
          <Stat label="WORM commits" value={totalCommits} />
          <Stat label="Engine booted" value={bootedAt ? fmtAgo(bootedAt) : '—'} />
        </div>
      </div>

      <div className="k-panel p-4">
        <SectionTitle right={<span className="k-label">every outbound message carries a WORM hash generated on send</span>}>Orchestrator</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
        </div>
      </div>
    </div>
  )
}

function AgentCard({ agent }: { agent: AgentInfo }) {
  return (
    <div className="k-panel-hi p-3.5 relative overflow-hidden">
      <div className="absolute top-0 left-0 right-0 h-0.5" style={{ background: agent.color, opacity: 0.7 }} aria-hidden />
      <div className="flex items-center gap-2.5 mb-2">
        <span
          className="grid place-items-center h-9 w-9 rounded-lg font-mono text-[11px] font-bold shrink-0"
          style={{ background: `${agent.color}20`, color: agent.color, border: `1px solid ${agent.color}44` }}
          aria-hidden
        >
          {agent.initials}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-bold truncate">{agent.name}</span>
            <span className="k-value text-[9px] text-[var(--k-faint)] shrink-0">v{agent.version}</span>
          </div>
          <div className="text-[10px] text-[var(--k-muted)] truncate">{agent.role}</div>
        </div>
        <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold tracking-widest uppercase shrink-0',
          agent.status === 'online' ? 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]'
            : agent.status === 'busy' ? 'border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24]'
              : 'border-[#ef4444]/40 bg-[var(--k-red-t)] text-[#f87171]',
        )}>
          <span className={cn('k-dot', STATUS_DOT[agent.status])} aria-hidden />
          {agent.status}
        </span>
      </div>

      <p className="text-[10px] text-[var(--k-faint)] leading-snug mb-2.5 min-h-[26px]">{agent.desc}</p>

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--k-border)]">
        <span className="text-[9px] text-[var(--k-muted)] truncate flex-1" title={agent.lastAction}>{agent.lastAction}</span>
        <span className="k-value text-[9px] text-[var(--k-cyan)] shrink-0 flex items-center gap-1">
          <GitCommitHorizontal className="h-3 w-3" aria-hidden /> {agent.wormCommits}
        </span>
      </div>
    </div>
  )
}
