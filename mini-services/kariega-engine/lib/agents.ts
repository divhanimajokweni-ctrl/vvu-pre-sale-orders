// ============================================================================
// KARIEGA ENGINE · Six-Agent Orchestrator Mesh
//
// ATLAS (orchestrator) · SENTINEL (DVR) · ORACLE (VLM) · PIPELINE (MLOps) ·
// LINTER (code review) · FORGE (inference server). Agent activity is
// attributed to the receipts they commit — wormCommits counts WORM writes.
// ============================================================================

import type { AgentInfo } from '../../../src/lib/kariega/types'

export const AGENTS: AgentInfo[] = [
  {
    id: 'orchestrator', name: 'ATLAS', role: 'Orchestrator', color: '#f59e0b', initials: 'AT', status: 'online', version: '2.4.1',
    wormCommits: 0, lastAction: 'coordinating sub-agents',
    desc: 'Headless orchestrator with DVR + VLM + MLOps expertise. Coordinates all sub-agents. Full control access.',
  },
  {
    id: 'dvr', name: 'SENTINEL', role: 'DVR Specialist', color: '#06b6d4', initials: 'SN', status: 'online', version: '1.9.0',
    wormCommits: 0, lastAction: 'multi-camera event detection',
    desc: 'Multi-camera event detection, motion tracking, WORM log commitment.',
  },
  {
    id: 'vlm', name: 'ORACLE', role: 'VLM Captioner', color: '#a78bfa', initials: 'OR', status: 'online', version: '3.1.2',
    wormCommits: 0, lastAction: 'scene captioning',
    desc: 'Vision-language model captioning, scene understanding, semantic tagging.',
  },
  {
    id: 'mlops', name: 'PIPELINE', role: 'MLOps Runner', color: '#10b981', initials: 'PL', status: 'online', version: '1.4.7',
    wormCommits: 0, lastAction: 'idle — awaiting run',
    desc: 'Training job orchestration, model versioning, drift detection, batch inference.',
  },
  {
    id: 'reviewer', name: 'LINTER', role: 'Code Reviewer', color: '#94a3b8', initials: 'LT', status: 'online', version: '0.8.3',
    wormCommits: 0, lastAction: 'shellcheck gate · zero findings',
    desc: 'Static analysis, security review, PR suggestions, bash -n + shellcheck CI gates.',
  },
  {
    id: 'inference', name: 'FORGE', role: 'Inference Server', color: '#e77aa8', initials: 'FG', status: 'online', version: '2.1.0',
    wormCommits: 0, lastAction: 'sandbox inference serving',
    desc: 'Model serving, sandbox inference, GPU allocation, batch/streaming endpoints.',
  },
]

/** Which agent "produces" each receipt type (for wormCommits attribution). */
const ATTRIBUTION: Record<string, string> = {
  TELEMETRY: 'dvr',
  ABSENCE_RECEIPT: 'orchestrator',
  HEARTBEAT: 'orchestrator',
  LEAK_RECEIPT: 'dvr',
  BREAKER_RECEIPT: 'dvr',
  EVENT_RECEIPT: 'dvr',
  PIPELINE_RECEIPT: 'mlops',
  DEPLOY_RECEIPT: 'mlops',
  MODEL_RECEIPT: 'mlops',
  DRIFT_RECEIPT: 'mlops',
}

const ACTIONS: Record<string, string[]> = {
  orchestrator: ['coordinating sub-agents', 'operator ack processed (SIM supervisor)', 'liveness probe emitted', 'mesh health sweep'],
  dvr: ['multi-camera event detection', 'motion tracking pass', 'frame buffer flush', 'WORM log commitment'],
  vlm: ['scene captioning', 'semantic tagging pass', 'weld seam caption: continuous, no porosity (conf 0.71)', 'frame understanding batch'],
  mlops: ['idle — awaiting run', 'training job orchestration', 'model versioning', 'drift detection sweep'],
  reviewer: ['shellcheck gate · zero findings', 'static analysis sweep', 'PR review queue empty'],
  inference: ['sandbox inference serving', 'GPU allocation rebalanced', 'batch endpoint drained', 'streaming endpoint healthy'],
}

export class AgentMesh {
  agents: AgentInfo[] = AGENTS.map((a) => ({ ...a }))
  private tick = 0

  /** Attribute a committed receipt to the producing agent. */
  attribute(type: string) {
    const id = ATTRIBUTION[type]
    if (!id) return
    const agent = this.agents.find((a) => a.id === id)
    if (agent) agent.wormCommits += 1
  }

  /** Periodic mesh tick: rotate statuses + last actions. */
  tickMesh(pipelineRunning: boolean, forgeserving: boolean) {
    this.tick += 1
    for (const agent of this.agents) {
      const list = ACTIONS[agent.id] ?? ['active']
      agent.lastAction = list[(this.tick + agent.id.length) % list.length]
      if (agent.id === 'mlops') agent.status = pipelineRunning ? 'busy' : 'online'
      else if (agent.id === 'inference') agent.status = forgeserving || this.tick % 6 === 0 ? 'busy' : 'online'
      else if (agent.id === 'orchestrator') agent.status = 'online'
      else agent.status = this.tick % 7 === 0 ? 'busy' : 'online'
    }
    return this.agents
  }
}
