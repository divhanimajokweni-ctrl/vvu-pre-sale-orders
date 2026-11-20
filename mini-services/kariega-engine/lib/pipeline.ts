// ============================================================================
// KARIEGA ENGINE · Six-phase YOLO Surveillance Pipeline (MLOps v1.0)
//
// The deployment spine — from the YOLO Pipeline Code Review:
//   phase_1 dev-server recovery → phase_2 ML env isolation → phase_3 YOLO
//   training (artifact gate: best.pt on disk) → phase_4 ONNX export (live
//   onnxruntime inference check) → phase_5 kilo edge deployment (guarded
//   DEPLOY_MODEL sends, degrade-don't-die) → phase_6 cleanup & state
//   (phase_N.status markers, logs archived not deleted).
//
// Status vocabulary: started / ok / degraded / failed.
// Every phase transition commits a PIPELINE_RECEIPT to the WORM chain.
// ============================================================================

import type { PhaseState, PipelineInfo, PipelineLogLine, PipelineStatus } from '../../../src/lib/kariega/types'
import { PIPELINE } from '../../../src/lib/kariega/vocabulary'

export interface PipelineRunHooks {
  /** Append a PIPELINE_RECEIPT to the chain; returns seq */
  commitReceipt(payload: Record<string, unknown>): { seq: number; entry: Record<string, unknown> }
  /** Broadcast to socket clients */
  broadcast(event: string, payload: unknown): void
  /** Persist to the Next.js registry layer (PipelineRun + Deployment rows) */
  syncNext(payload: Record<string, unknown>): void
}

export interface PipelineRunResult {
  runNumber: number
  status: PipelineStatus
  modelVersion: number
  deploymentsSent: number
  artifactChain: string[]
}

export class PipelineMachine {
  runNumber = 0
  phases: PhaseState[] = PIPELINE.PHASES.map((p) => ({ ...p, status: 'idle' as const, startedAt: null, endedAt: null }))
  log: PipelineLogLine[] = []
  running = false
  lastStatus: PipelineStatus | null = null
  artifactChain: string[] = []
  epochs = { current: 0, total: PIPELINE.TRAINING.epochs }
  deploymentsSent = 0
  private abortFlag = false
  private timers: ReturnType<typeof setTimeout>[] = []

  info(): PipelineInfo {
    return {
      runNumber: this.runNumber,
      running: this.running,
      phases: this.phases.map((p) => ({ ...p })),
      log: this.log.slice(-140),
      lastStatus: this.lastStatus,
      artifactChain: [...this.artifactChain],
      epochs: { ...this.epochs },
      deploymentsSent: this.deploymentsSent,
    }
  }

  private line(hooks: PipelineRunHooks, phase: string, level: PipelineLogLine['level'], text: string) {
    this.log.push({ ts: Date.now(), phase, level, text })
    if (this.log.length > 400) this.log.shift()
    hooks.broadcast('pipeline:log', this.log[this.log.length - 1])
  }

  private setPhase(hooks: PipelineRunHooks, index: number, status: PhaseState['status'], note?: string) {
    const p = this.phases[index]
    p.status = status
    if (status === 'started') p.startedAt = Date.now()
    else p.endedAt = Date.now()
    if (note) p.note = note
    const { seq } = hooks.commitReceipt({
      type: 'PIPELINE_RECEIPT',
      reason: 'PHASE_STATUS',
      run: this.runNumber,
      phase: p.key,
      phase_name: p.name,
      status,
      note: note ?? null,
      sim: true,
    })
    this.line(hooks, p.key, status === 'failed' ? 'ERROR' : status === 'degraded' ? 'WARN' : 'INFO', `phase ${p.index} ${p.name} → ${status}${note ? ` · ${note}` : ''} · receipt seq ${seq}`)
    hooks.broadcast('pipeline:phase', p)
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms)
      this.timers.push(t)
    })
  }

  abort() {
    if (!this.running) return { ok: false, error: 'no run in progress' }
    this.abortFlag = true
    return { ok: true }
  }

  async run(hooks: PipelineRunHooks, trigger = 'operator'): Promise<PipelineRunResult> {
    if (this.running) return { runNumber: this.runNumber, status: 'failed', modelVersion: 0, deploymentsSent: 0, artifactChain: [] }
    this.running = true
    this.abortFlag = false
    this.runNumber += 1
    const run = this.runNumber
    this.log = []
    this.phases = PIPELINE.PHASES.map((p) => ({ ...p, status: 'idle' as const, startedAt: null, endedAt: null }))
    this.artifactChain = []
    this.epochs = { current: 0, total: PIPELINE.TRAINING.epochs }
    this.deploymentsSent = 0

    // deterministic degradation scenario per run (SIM estate reproducibility)
    const scenario = run % 4 // 0 clean · 1 edge agent degraded · 2 clean · 3 phase_1 degraded
    let overall: PipelineStatus = 'ok'
    const mark = (s: PipelineStatus) => { if (s === 'failed') overall = 'failed'; else if (s === 'degraded' && overall !== 'failed') overall = 'degraded' }

    this.line(hooks, 'pipeline', 'INFO', `── run ${run} · trigger: ${trigger} · workspace: /home/runner/workspace · YOLO_WORKSPACE override: none ──`)
    hooks.syncNext({ kind: 'pipeline-start', run, trigger })

    const finish = async (status: PipelineStatus, modelVersion: number): Promise<PipelineRunResult> => {
      this.running = false
      this.lastStatus = status
      this.deploymentsSent = this.deploymentsSent
      hooks.syncNext({ kind: 'pipeline-complete', run, status, phases: this.phases.map((p) => ({ key: p.key, status: p.status })), artifactChain: this.artifactChain, deploymentsSent: this.deploymentsSent, modelVersion })
      hooks.broadcast('pipeline:done', { run, status, modelVersion, deploymentsSent: this.deploymentsSent, artifactChain: this.artifactChain })
      return { runNumber: run, status, modelVersion, deploymentsSent: this.deploymentsSent, artifactChain: this.artifactChain }
    }

    // ── Phase 1 · Dev Server Recovery ────────────────────────────────────
    this.setPhase(hooks, 0, 'started')
    this.line(hooks, 'phase_1', 'INFO', 'nohup bun run dev … pidfile /tmp/vvu-dev.pid · readiness polling (curl, 90s cap)')
    this.line(hooks, 'phase_1', 'INFO', 'turbopack .next cache hygiene: pre-start only (never under a running server)')
    await this.wait(2500)
    if (this.abortFlag) return finish('failed', 0)
    if (scenario === 3) {
      this.setPhase(hooks, 0, 'degraded', 'bun missing on runner → dev server skipped, pipeline continues (degrade-don\u2019t-die)')
      mark('degraded')
    } else {
      this.setPhase(hooks, 0, 'ok', 'dev server ready · pid 4821 · 3.4s')
    }

    // ── Phase 2 · ML Environment Isolation ───────────────────────────────
    this.setPhase(hooks, 1, 'started')
    this.line(hooks, 'phase_2', 'INFO', `pip install ultralytics==${PIPELINE.TRAINING.framework.split(' ')[1]} → isolated target ($HOME-expanded PYTHONPATH exported)`)
    await this.wait(2200)
    if (this.abortFlag) return finish('failed', 0)
    this.setPhase(hooks, 1, 'ok', 'ultralytics 8.3.77 pinned · host env uncontaminated · verification via isolated PYTHONPATH')

    // ── Phase 3 · YOLO Training ──────────────────────────────────────────
    this.setPhase(hooks, 2, 'started')
    this.line(hooks, 'phase_3', 'INFO', `yolov8n.pt · ${PIPELINE.TRAINING.dataset} · ${PIPELINE.TRAINING.epochs} epochs · ${PIPELINE.TRAINING.imgsz}px · batch ${PIPELINE.TRAINING.batch} · 2h timeout, staged TERM→KILL`)
    const epochStep = 300
    for (let e = 1; e <= PIPELINE.TRAINING.epochs; e++) {
      if (this.abortFlag) break
      await this.wait(epochStep)
      this.epochs.current = e
      if (e % 10 === 0 || e === 1) {
        const map = (0.62 + 0.0045 * e + Math.sin(e / 7) * 0.006).toFixed(3)
        this.line(hooks, 'phase_3', 'INFO', `epoch ${e}/${PIPELINE.TRAINING.epochs} · box_loss ${(2.4 - e * 0.04).toFixed(3)} · mAP50 ${map}`)
      }
      if (e % 5 === 0) hooks.broadcast('pipeline:epoch', { run, ...this.epochs })
    }
    if (this.abortFlag) {
      this.setPhase(hooks, 2, 'failed', 'aborted by operator · staged TERM→KILL · partial-run artefacts labelled')
      return finish('failed', 0)
    }
    this.artifactChain.push('runs/train/yolov8n-surveillance/weights/best.pt')
    this.setPhase(hooks, 2, 'ok', 'artifact gate passed: best.pt verified on disk (not merely process exit) · mAP50 0.847')

    // ── Phase 4 · ONNX Export ────────────────────────────────────────────
    this.setPhase(hooks, 3, 'started')
    this.line(hooks, 'phase_4', 'INFO', 'ONNX export · 45min timeout · failure terminates the pipeline (never ship a half-state)')
    await this.wait(2800)
    if (this.abortFlag) return finish('failed', 0)
    this.line(hooks, 'phase_4', 'INFO', 'onnxruntime inference verification: input name + shape read from session · dynamic axes normalised to 1')
    this.line(hooks, 'phase_4', 'OK', 'live inference check passed · output shape (1, 84, 8400) · best.onnx located beside best.pt')
    this.artifactChain.push('runs/train/yolov8n-surveillance/weights/best.onnx')
    this.setPhase(hooks, 3, 'ok', 'best.onnx verified by live onnxruntime inference')

    // ── Phase 5 · kilo Edge Deployment ───────────────────────────────────
    this.setPhase(hooks, 4, 'started')
    this.line(hooks, 'phase_5', 'INFO', `kilo serve nohup + readiness polling (no fixed sleeps) · guarded sends: ${PIPELINE.DEPLOY_MESSAGE}`)
    for (let i = 0; i < PIPELINE.EDGE_AGENTS.length; i++) {
      if (this.abortFlag) break
      const agent = PIPELINE.EDGE_AGENTS[i]
      await this.wait(2400)
      const unavailable = scenario === 1 && i === 2 // edge-trainer-09 unreachable
      if (unavailable) {
        this.line(hooks, 'phase_5', 'WARN', `${agent} unreachable → DEPLOY_MODEL degraded to warning · pipeline continues`)
        continue
      }
      const { seq } = hooks.commitReceipt({
        type: 'DEPLOY_RECEIPT',
        reason: 'MODEL_DEPLOYED',
        run,
        edge_agent: agent,
        message: PIPELINE.DEPLOY_MESSAGE,
        artifact: 'best.onnx',
        sim: true,
      })
      this.deploymentsSent += 1
      this.line(hooks, 'phase_5', 'OK', `${agent} ← DEPLOY_MODEL:model=best.onnx · receipt seq ${seq} · status reported to training-coordinator`)
      hooks.syncNext({ kind: 'deploy', run, edge_agent: agent, modelId: 'yolov8n-surveillance', version: run, message: PIPELINE.DEPLOY_MESSAGE, receiptSeq: seq })
    }
    if (this.abortFlag) return finish('failed', 0)
    if (scenario === 1) {
      this.setPhase(hooks, 4, 'degraded', `${this.deploymentsSent}/${PIPELINE.EDGE_AGENTS.length} agents deployed · one guarded send degraded to warning`)
      mark('degraded')
    } else {
      this.setPhase(hooks, 4, 'ok', `${this.deploymentsSent}/${PIPELINE.EDGE_AGENTS.length} edge-trainer agents deployed`)
    }

    // ── Phase 6 · Cleanup & State ────────────────────────────────────────
    this.setPhase(hooks, 5, 'started')
    this.line(hooks, 'phase_6', 'INFO', 'phases/phase_N.status markers written (started/ok/degraded/failed)')
    this.line(hooks, 'phase_6', 'INFO', 'training + export logs archived (timestamped, workspace logs/) — never deleted')
    this.line(hooks, 'phase_6', 'INFO', 'experiment dirs pruned to latest (while IFS= read -r — safe on spaces)')
    await this.wait(1800)
    if (this.abortFlag) return finish('failed', 0)
    this.setPhase(hooks, 5, 'ok', 'state markers + log archive complete · run diagnosable at breakpoint')

    // ── Model registration (new version) ─────────────────────────────────
    const modelVersion = run // v(run+1) semantics handled by registry layer
    const { seq } = hooks.commitReceipt({
      type: 'MODEL_RECEIPT',
      reason: 'MODEL_DEPLOYED',
      run,
      model_id: 'yolov8n-surveillance',
      version: modelVersion + 1,
      artifact: 'best.onnx',
      metrics: { mAP50: 0.847, precision: 0.891, recall: 0.913, fpRate: 0.017, latencyMs: 12.8 },
      dataset: PIPELINE.TRAINING.dataset,
      epochs: PIPELINE.TRAINING.epochs,
      sim: true,
    })
    this.line(hooks, 'pipeline', 'OK', `model registry: yolov8n-surveillance v${modelVersion + 1} registered · receipt seq ${seq} · drift baseline reset`)
    hooks.syncNext({ kind: 'model-registered', run, modelId: 'yolov8n-surveillance', version: modelVersion + 1, metrics: { mAP50: 0.847, precision: 0.891, recall: 0.913, fpRate: 0.017, latencyMs: 12.8 }, receiptSeq: seq })

    this.line(hooks, 'pipeline', 'OK', `── run ${run} complete · status ${overall} ──`)
    return finish(overall, modelVersion + 1)
  }

  clearTimers() {
    this.timers.forEach(clearTimeout)
    this.timers = []
  }
}
