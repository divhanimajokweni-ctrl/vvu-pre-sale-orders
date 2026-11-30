// ============================================================================
// KARIEGA ENGINE · CV Surveillance Event Stream (SENTINEL)
//
// The 35% confidence threshold is the calibration policy that trades missed
// detections against alarm fatigue. Events above threshold are labelled
// ALARM SENT and committed to the WORM chain (EVENT_RECEIPT); events below
// are SNIPPED (visible in the stream, not evidence-worthy).
// Every 10 events, a Merkle root is computed over the event hashes so the
// event stream is verifiable end-to-end.
// ============================================================================

import { createHash } from 'node:crypto'
import canonicalize from 'canonicalize'
import type { CVEventInfo } from '../../../src/lib/kariega/types'
import { PIPELINE, WINDOWS } from '../../../src/lib/kariega/vocabulary'

export interface EventHooks {
  commitReceipt(payload: Record<string, unknown>, metaExtra?: Record<string, unknown>): { seq: number }
  broadcast(event: string, payload: unknown): void
  syncNext(payload: Record<string, unknown>): void
}

interface CameraDef {
  id: string
  siteId: string
  assetId: string
  classes: string[]
  label: string
}

export const CAMERAS: CameraDef[] = [
  { id: 'cam_gantry_01', siteId: 'SITE-STN-01', assetId: 'PRESS-L01', classes: ['vehicle', 'forklift'], label: 'Gantry North' },
  { id: 'cam_press_02', siteId: 'SITE-STN-01', assetId: 'PRESS-L03', classes: ['person', 'intrusion'], label: 'Press Hall' },
  { id: 'cam_weld_03', siteId: 'SITE-STS-02', assetId: 'WELD-C01', classes: ['defect', 'person'], label: 'Weld Bay' },
  { id: 'cam_test_04', siteId: 'SITE-AL-03', assetId: 'TEST-S01', classes: ['defect', 'person'], label: 'Test Floor' },
  { id: 'cam_pump_05', siteId: 'SITE-DMA-04', assetId: 'PUMP-N01', classes: ['person', 'intrusion'], label: 'Pump Intake' },
]

export function eventHash(e: Omit<CVEventInfo, 'id' | 'merkleRoot' | 'receiptSeq'> & { id: string }): string {
  return createHash('sha256').update(canonicalize({
    ts: e.ts, cameraId: e.cameraId, className: e.className, confidence: e.confidence, threshold: e.threshold, outcome: e.outcome,
  }) ?? '').digest('hex')
}

export function merkleRoot(hashes: string[]): string {
  // SHA-256 over the ordered concatenation of per-event hashes
  return createHash('sha256').update(hashes.join('')).digest('hex')
}

export class EventStream {
  events: CVEventInfo[] = []
  private batch: string[] = [] // event hashes of the current batch
  private batchAlarms = 0
  private batchSnipped = 0
  private counter = 0
  private rngState = 20261115 // seeded — deterministic-ish stream

  private rng() {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0
    return this.rngState / 4294967296
  }

  recent(n = 60): CVEventInfo[] {
    return this.events.slice(-n).reverse()
  }

  /** Generate one event. Returns the event (or null when throttled). */
  tick(hooks: EventHooks, now: number): CVEventInfo | null {
    const cam = CAMERAS[Math.floor(this.rng() * CAMERAS.length)]
    const className = cam.classes[Math.floor(this.rng() * cam.classes.length)]
    // confidence distribution: mostly sub-threshold noise, occasional alarms
    const r = this.rng()
    const confidence = r < 0.62
      ? Number((0.05 + this.rng() * 0.28).toFixed(2)) // noise → SNIPPED
      : Number((0.36 + this.rng() * 0.58).toFixed(2)) // signal → ALARM SENT
    const outcome = confidence >= PIPELINE.CONFIDENCE_THRESHOLD ? 'ALARM_SENT' : 'SNIPPED'
    this.counter += 1
    const evt: CVEventInfo = {
      id: `ev-${this.counter.toString(36).padStart(5, '0')}`,
      ts: now,
      cameraId: cam.id,
      assetId: cam.assetId,
      className,
      confidence,
      threshold: PIPELINE.CONFIDENCE_THRESHOLD,
      outcome,
    }
    this.events.push(evt)
    if (this.events.length > 240) this.events.shift()

    const hash = eventHash(evt)
    this.batch.push(hash)
    if (outcome === 'ALARM_SENT') this.batchAlarms += 1; else this.batchSnipped += 1

    if (outcome === 'ALARM_SENT') {
      const { seq } = hooks.commitReceipt({
        type: 'EVENT_RECEIPT',
        reason: 'CV_DETECTION',
        camera_id: cam.id,
        asset_id: cam.assetId,
        class: className,
        confidence,
        threshold: PIPELINE.CONFIDENCE_THRESHOLD,
        outcome,
        frame_ref: `safeguard://frames/${cam.id}/${Math.floor(now / 1000)}.jpg`,
        sim: true,
      })
      evt.receiptSeq = seq
    }

    // Merkle batch every N events — event-stream integrity marker
    if (this.batch.length >= WINDOWS.EVENT_BATCH_SIZE) {
      const root = merkleRoot(this.batch)
      const alarms = this.batchAlarms
      const snipped = this.batchSnipped
      this.batch = []
      this.batchAlarms = 0
      this.batchSnipped = 0
      const { seq } = hooks.commitReceipt({
        type: 'EVENT_RECEIPT',
        reason: 'CV_DETECTION',
        batch: true,
        batch_size: WINDOWS.EVENT_BATCH_SIZE,
        alarms,
        snipped,
        merkle_root: root,
        threshold: PIPELINE.CONFIDENCE_THRESHOLD,
        sim: true,
      })
      const last = this.events[this.events.length - 1]
      if (last) last.merkleRoot = root
      hooks.broadcast('events:merkle', { root, seq, alarms, snipped })
      hooks.syncNext({ kind: 'event-batch', root, seq, alarms, snipped, threshold: PIPELINE.CONFIDENCE_THRESHOLD })
    }

    hooks.broadcast('event:cv', evt)
    if (evt.outcome === 'ALARM_SENT') {
      hooks.syncNext({ kind: 'event', event: evt })
    }
    return evt
  }
}
