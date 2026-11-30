// ============================================================================
// KARIEGA · Vertical Vocabulary — Industrial / IoT skin (SEARM Skill 8)
// One engine, many skins. The skin changes the narrative; the estate — the
// chain, the verifier, the math — stays constant.
//
// Canonical receipt types / reasons below follow the SEARM vertical table
// exactly. Kariega-specific MLOps strings are DOCUMENTED ADDITIONS to the
// vocabulary file (per the skinning discipline: new verticals add their
// component vocabulary to the vocabulary file before use — they never
// modify the engine, the chain format, or the failure modes).
// ============================================================================

// ── Receipt types (chain entry `type` field) ────────────────────────────────
export const RECEIPT_TYPES = {
  // canonical (SEARM core — do not paraphrase)
  TELEMETRY: 'TELEMETRY',
  ABSENCE_RECEIPT: 'ABSENCE_RECEIPT',
  HEARTBEAT: 'HEARTBEAT',
  LEAK_RECEIPT: 'LEAK_RECEIPT',
  BREAKER_RECEIPT: 'BREAKER_RECEIPT',
  WATER_LOSS_RECEIPT: 'WATER_LOSS_RECEIPT',
  NODE_UNREACHABLE_RECEIPT: 'NODE_UNREACHABLE_RECEIPT',
  TSA_ANCHOR: 'TSA_ANCHOR',
  // documented Kariega Industrial-MLOps additions (vocabulary file additions)
  PIPELINE_RECEIPT: 'PIPELINE_RECEIPT', // six-phase pipeline phase_N.status transitions
  DEPLOY_RECEIPT: 'DEPLOY_RECEIPT', // kilo DEPLOY_MODEL guarded edge deployment
  DRIFT_RECEIPT: 'DRIFT_RECEIPT', // model drift detection without cloud backhaul
  EVENT_RECEIPT: 'EVENT_RECEIPT', // CV detection above the 35% threshold (ALARM SENT)
  MODEL_RECEIPT: 'MODEL_RECEIPT', // model registry registration
  // documented Kariega Command-Center business-layer additions (v2)
  IDENTITY_VERIFIED: 'IDENTITY_VERIFIED', // ProofBridge CIPC/B-BBEE/VAT verification (Gate 3A prep)
  INVOICE_VERIFIED: 'INVOICE_VERIFIED', // pilot invoice + proof of payment evidence upload (Gate 3A)
  PAYMENT_SUCCESS: 'PAYMENT_SUCCESS', // verified inbound payment webhook (Paystack/Stitch — HMAC + idempotent)
  NODE_PROVISIONED: 'NODE_PROVISIONED', // business edge node provisioned (Gate 3C telemetry)
  NODE_RETIRED: 'NODE_RETIRED', // WORM doctrine: nodes are retired, never deleted
  PROFILE_UPDATED: 'PROFILE_UPDATED', // inline consent-basis change (POPIA lawful basis)
  NODE_STATUS: 'NODE_STATUS', // node degraded/restored (steady-state timer reset rule)
  THERMAL_BREACH: 'THERMAL_BREACH', // APU temp > 85°C — fail-closed lock trigger
  FAIL_CLOSED_TRIGGERED: 'FAIL_CLOSED_TRIGGERED', // system lock engaged (thermal or financial churn)
  FAIL_CLOSED_OVERRIDE: 'FAIL_CLOSED_OVERRIDE', // Class A TOTP-gated unlock receipt
  SPATIAL_TWIN_INITIALIZED: 'SPATIAL_TWIN_INITIALIZED', // CAD/OpenFreeMap spatial twin initialization
  CAPABILITY_STATEMENT: 'CAPABILITY_STATEMENT', // capability dossier generated from verified state
  MOI_WEIGHTS_UPDATED: 'MOI_WEIGHTS_UPDATED', // MOI voting algebra weight change (Class A)
  PILOT_EMAIL_SENT: 'PILOT_EMAIL_SENT', // bulk pilot outreach to selected targets
  INTEGRATION_CONFIGURED: 'INTEGRATION_CONFIGURED', // integration connected/disconnected/url saved
  INTEGRATION_SYNCED: 'INTEGRATION_SYNCED', // accounting/identity sync cycle (Xero/Google)
  ALERT_DISPATCHED: 'ALERT_DISPATCHED', // outbound alert attempt (Discord/WhatsApp) with result
  EXPORT_RECEIPT: 'EXPORT_RECEIPT', // CSV snapshot of grid rows exported with content hash
  SIM_TIME_WARP: 'SIM_TIME_WARP', // SIM drill: fast-forward the 72h telemetry gate clock
  STEADY_STATE_ACHIEVED: 'STEADY_STATE_ACHIEVED', // all Trust Gates certified — terminal control state
  PERRY_UTTERANCE: 'PERRY_UTTERANCE', // Perry digital-twin avatar spoke an agent reply (LLM + TTS, receipted)
} as const

export type ReceiptType = (typeof RECEIPT_TYPES)[keyof typeof RECEIPT_TYPES]

// ── Receipt reasons (`reason` field) ───────────────────────────────────────
export const REASONS = {
  // canonical (SEARM core)
  SENSOR_ABSENT: 'SENSOR_ABSENT',
  LEAK_ACTIVE: 'LEAK_ACTIVE',
  BREAKER_TRIPPED: 'BREAKER_TRIPPED',
  NO_DATA_60S: 'NO_DATA_60S',
  LIVENESS: 'LIVENESS',
  EVIDENCE_LOST: 'EVIDENCE_LOST',
  VERIFICATION_FAILED: 'VERIFICATION_FAILED',
  SAFETY_VIOLATION: 'SAFETY_VIOLATION',
  STALE_EVIDENCE: 'STALE_EVIDENCE',
  INTEGRITY_BREACH: 'INTEGRITY_BREACH',
  // documented Kariega additions
  PHASE_STATUS: 'PHASE_STATUS',
  MODEL_DEPLOYED: 'MODEL_DEPLOYED',
  DRIFT_DETECTED: 'DRIFT_DETECTED',
  CV_DETECTION: 'CV_DETECTION',
  FAULT_INJECTED: 'FAULT_INJECTED', // SIM control: operator-injected sensor fault (demo estate only)
  RECOVERY_ACKNOWLEDGED: 'RECOVERY_ACKNOWLEDGED', // operator ack after FAIL_CLOSED (not automatic)
  // documented Command-Center business additions (v2)
  APU_TEMP_EXCEEDED: 'APU_TEMP_EXCEEDED', // APU temp > 85°C on a business edge node
  CHURN_EXCEEDED: 'CHURN_EXCEEDED', // churn > 40% in STEADY_STATE — financial fail-closed
  TOTP_OVERRIDE: 'TOTP_OVERRIDE', // Class A unlock via TOTP (WORM-head seeded)
  DUPLICATE_SUPPRESSED: 'DUPLICATE_SUPPRESSED', // idempotent webhook replay — no double-count
} as const

// ── Trust Gates (the Kariega Protocol — company-side trajectory) ────────────
export const TRUST_GATES = {
  GATE_3A: { id: '3A', name: 'First Traded Revenue', requirement: 'First R5,000 pilot invoice paid + evidence on the WORM trail', amountZar: 5000 },
  GATE_3B: { id: '3B', name: 'Recurring Revenue', requirement: 'R50,000 MRR sustained from verified payments', amountZar: 50000 },
  GATE_3C: { id: '3C', name: 'Telemetry Soak', requirement: '3 edge nodes held STEADY_STATE for 72.0h continuous — a dropout resets the clock', hours: 72, nodes: 3 },
} as const

// ── Fail-closed business thresholds (the Constitution, Rule 3) ──────────────
export const BUSINESS_THRESHOLDS = {
  APU_TEMP_C: 85, // °C — thermal lock
  CHURN_PCT: 40, // % — financial lock (STEADY_STATE only)
  STEADY_HOURS: 72, // Gate 3C soak window
  MRR_TARGET_ZAR: 50000, // Gate 3B
  FIRST_INVOICE_ZAR: 5000, // Gate 3A
} as const

// ── Asset type vocabulary (Industrial / IoT) ────────────────────────────────
export const ASSET_TYPES = {
  // canonical Industrial/IoT component names
  PUMP_STATION: 'PUMP_STATION',
  PIPE: 'PIPE',
  BREAKER: 'BREAKER',
  VLT_DRIVE: 'VLT_DRIVE',
  TORQUE: 'TORQUE',
  // documented Kariega additions (press/weld/test inspection points)
  PRESS_LINE: 'PRESS_LINE',
  WELD_CELL: 'WELD_CELL',
  TEST_STAND: 'TEST_STAND',
} as const

// ── Metric names (canonical, long-form — never abbreviated) ─────────────────
export const METRICS = {
  flow_in: 'flow_in',
  flow_out: 'flow_out',
  pressure: 'pressure',
  acoustic: 'acoustic',
  vibration: 'vibration',
  thermal: 'thermal',
  torque: 'torque',
  current: 'current',
  arc_current: 'arc_current',
  gas_flow: 'gas_flow',
  cycle_count: 'cycle_count',
} as const

// ── Pipeline vocabulary (YOLO Surveillance Pipeline · MLOps v1.0) ──────────
export const PIPELINE = {
  PHASES: [
    { index: 1, key: 'phase_1', name: 'Dev Server Recovery', detail: 'nohup + pidfile + readiness polling · 90s cap' },
    { index: 2, key: 'phase_2', name: 'ML Environment Isolation', detail: 'ultralytics 8.3.77 pinned · PYTHONPATH exported' },
    { index: 3, key: 'phase_3', name: 'YOLO Training', detail: 'CCTV-80 · 50 epochs · 640px · batch 16 · artifact gate: best.pt on disk' },
    { index: 4, key: 'phase_4', name: 'ONNX Export', detail: 'artifact gate: live onnxruntime inference check · dynamic axes normalised to 1' },
    { index: 5, key: 'phase_5', name: 'kilo Edge Deployment', detail: 'DEPLOY_MODEL:model=best.onnx · guarded sends · degrade-don\u2019t-die' },
    { index: 6, key: 'phase_6', name: 'Cleanup & State', detail: 'phases/phase_N.status markers · logs archived, not deleted' },
  ] as { index: number; key: string; name: string; detail: string }[],
  STATUS_VALUES: ['started', 'ok', 'degraded', 'failed'] as const,
  TRAINING: {
    dataset: 'CCTV-80',
    epochs: 50,
    imgsz: 640,
    batch: 16,
    framework: 'ultralytics 8.3.77',
    baseWeights: 'yolov8n.pt',
  },
  CONFIDENCE_THRESHOLD: 0.35, // calibration policy: missed detections vs alarm fatigue
  DEPLOY_MESSAGE: 'DEPLOY_MODEL:model=best.onnx',
  EDGE_AGENTS: ['kilo://edge-trainer-07', 'kilo://edge-trainer-08', 'kilo://edge-trainer-09'],
} as const

// ── Fail-closed windows (Skill 7: non-negotiable 15s / 60s) ────────────────
export const WINDOWS = {
  STALE_MS: 15_000,
  FAIL_CLOSED_MS: 60_000,
  HEARTBEAT_MS: 60_000,
  TELEMETRY_BATCH_MS: 5_000, // per-site batch cadence (batch: true entries)
  EVENT_BATCH_SIZE: 10, // Merkle root over N event hashes
} as const

// ── Mode tags (Skill 8: every value in the chain carries a mode tag) ───────
export const MODE_TAGS = ['LIVE', 'SIM', 'DEMO'] as const
export type ModeTag = (typeof MODE_TAGS)[number]

// ── UI status vocabulary ───────────────────────────────────────────────────
export const UI = {
  SENSOR_STATES: ['LIVE', 'SENSOR_ABSENT', 'FAIL_CLOSED'] as const,
  EVENT_OUTCOMES: ['ALARM_SENT', 'SNIPPED'] as const,
  DOCTRINE: 'Zero-Primitives Law · Fail-Closed Doctrine',
  CHAIN_DOMAINS: { source: 'VVU-SOURCE-v1', chain: 'VVU-CHAIN-v1' } as const,
} as const
