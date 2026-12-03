---
name: searm-fail-closed-monitoring
description: Implements the SEARM fail-closed timeout and sensor monitoring loop — the 15-second fail-closed timeout, the 60-second heartbeat, the FAIL_CLOSED / SENSOR_ABSENT / LEAK_ACTIVE / BREAKER_TRIPPED / WATER_LOSS_RECEIPT states. Use this skill whenever the agent is implementing or modifying the telemetry loop, the sensor polling interval, the heartbeat emitter, the absence detector, or any state-machine that transitions between LIVE / STALE / FAIL_CLOSED. Also trigger when the user mentions "fail-closed", "fail closed", "15 seconds", "60 seconds", "heartbeat", "SENSOR_ABSENT", "LEAK_ACTIVE", "BREAKER_TRIPPED", "WATER_LOSS_RECEIPT", "FRAUD_PATTERN_DETECTED", "NODE_UNREACHABLE", "telemetry loop", or "sensor timeout". This skill rejects any architecture that "fills in" missing data, retries silently forever, or treats a sensor failure as a transient blip to be smoothed over.
---

# SEARM Skill 7 · Fail-Closed Timeout & Sensor Monitoring

## The Three Windows

SEARM defines three temporal windows for any sensor or telemetry source. Each window triggers a different state and a different receipt:

| Window | Duration | State | Receipt Emitted | UI Display |
|---|---|---|---|---|
| Live | <15s since last reading | `LIVE` | normal telemetry entry | the value, with timestamp |
| Stale | 15s — 60s since last reading | `SENSOR_ABSENT` | absence receipt (`SENSOR_ABSENT`) | `SENSOR_ABSENT` badge, last-good timestamp |
| Fail-closed | >60s since last reading | `FAIL_CLOSED` | heartbeat receipt (`HEARTBEAT`) + breaker trip if conditions met | `FAIL_CLOSED` overlay, breaker panel red |

The windows are non-negotiable. The 15s timeout matches the chain's `chain.ts` loop; the 60s heartbeat matches the system's liveness probe. They are calibrated to be tight enough to catch real failures fast, loose enough to tolerate normal network jitter.

## Why This Exists

A monitoring system that does not fail closed is not a monitoring system — it is a guessing machine. If a water utility's flow sensor goes silent and the dashboard keeps showing "33.3 L/s" (the last good value, with a stale timestamp), the operator does not know there is a problem until it is too late. If a hospital's heart-rate monitor fills in the gap with an interpolated value, the clinician may miss a critical arrhythmia. If a bank's transaction log accepts a delayed sequence without flagging the gap, a fraud pattern may slip through.

The fail-closed discipline forces the system to declare, loudly and unambiguously, that the estate is silent. The receipt for absence is as important as the receipt for presence. The UI must show `SENSOR_ABSENT` so the operator knows *now*, not in three hours when someone notices the dashboard hasn't changed.

The 15s/60s windows come from real operational practice: 15s is short enough that an operator can react before a small leak becomes a big one; 60s is long enough that a transient network blip does not flood the chain with heartbeats, but short enough that a real sensor failure is caught within a minute.

## When To Apply

Apply this skill whenever you are:

- Implementing or modifying the telemetry polling loop
- Implementing or modifying the heartbeat emitter
- Implementing or modifying the absence detector
- Designing the state machine that transitions between `LIVE` / `STALE` / `FAIL_CLOSED`
- Building the UI component that displays sensor state
- Deciding what to do when a sensor returns null, NaN, or an impossible value
- Implementing a circuit breaker (see Skill 5 of the EIS — `shouldTripBreaker`)
- Reviewing a feature that "retries" a failed sensor read

## How To Apply

### The Telemetry Loop

The canonical telemetry loop runs every 1 second (configurable, but 1s is the default):

```js
async function telemetryLoop() {
  while (true) {
    const now = Date.now();
    const readings = await collectReadings();   // returns null if no new data

    if (readings != null) {
      // Live — append a normal entry
      await chain.append({
        type: 'TELEMETRY',
        source: sourceId,
        metrics: readings,
        timestamp: new Date(now).toISOString(),
      });
      lastGoodReadingAt = now;
      state = 'LIVE';
    } else if (now - lastGoodReadingAt > 15000 && state === 'LIVE') {
      // Stale — emit SENSOR_ABSENT, transition to STALE
      await chain.append({
        type: 'ABSENCE_RECEIPT',
        source: sourceId,
        reason: 'SENSOR_ABSENT',
        absent_metrics: expectedMetrics,
        last_good_at: new Date(lastGoodReadingAt).toISOString(),
        timestamp: new Date(now).toISOString(),
      });
      state = 'STALE';
    } else if (now - lastGoodReadingAt > 60000 && state === 'STALE') {
      // Fail-closed — emit HEARTBEAT, transition to FAIL_CLOSED, trip breaker
      await chain.append({
        type: 'HEARTBEAT',
        source: sourceId,
        reason: 'NO_DATA_60S',
        last_good_at: new Date(lastGoodReadingAt).toISOString(),
        timestamp: new Date(now).toISOString(),
      });
      state = 'FAIL_CLOSED';
      await tripBreaker('evidence_lost_or_stale');
    }

    // Heartbeat every 60s even when LIVE (proves the engine is alive)
    if (now - lastHeartbeatAt > 60000) {
      await chain.append({
        type: 'HEARTBEAT',
        source: 'searm_engine',
        reason: 'LIVENESS',
        timestamp: new Date(now).toISOString(),
      });
      lastHeartbeatAt = now;
    }

    await sleep(1000);
  }
}
```

### The Five Vertical Receipts

Each vertical has its own "active failure" receipt that is emitted when the estate produces an anomaly (not silence, but a wrong value). These are emitted *in addition to* the absence/heartbeat receipts above:

| Vertical | Receipt | Trigger | UI Display |
|---|---|---|---|
| Health / Wearables | `SENSOR_ABSENT` | Sensor removed (HR drops to 0, or no BLE advertisement for >15s) | `SENSOR_ABSENT` badge, "Reconnect wearable" prompt |
| Finance / Fraud | `FRAUD_PATTERN_DETECTED` | Beneficiary created < 60s before high-value transfer; or sequence anomaly | `FRAUD_PATTERN_DETECTED` red banner, transaction held |
| Industrial / IoT | `LEAK_ACTIVE` | `flow_in - flow_out > threshold` for >5s continuously | `LEAK_ACTIVE` overlay, pipe highlighted, FSM intensity % |
| Industrial / IoT | `BREAKER_TRIPPED` | Overcurrent or breaker state change to TRIPPED | `BREAKER_TRIPPED` overlay, breaker icon red |
| Infrastructure | `NODE_UNREACHABLE` | Server / DNS / edge node ping fails for >15s | `NODE_UNREACHABLE` banner, node greyed out |
| Community / Gov | `WATER_LOSS_RECEIPT` | Bulk `flow_in - billed_out > threshold` over a 24h window | `WATER_LOSS_RECEIPT` summary, ward highlighted |

These receipts are *not* sensor absence — they are *anomalous estate values* that the engine has detected and recorded. They go into the chain as their own entry types. They are visible in the UI as named states (not generic "alerts").

### The State Machine

```
                  +--------+
                  |  LIVE  | <──── new reading within 15s
                  +--------+
                      │
                      │ no reading for 15s
                      ▼
              +---------------+
              | SENSOR_ABSENT| <──── new reading within 60s
              +---------------+
                      │
                      │ no reading for 60s
                      ▼
                +-------------+
                | FAIL_CLOSED | ──── breaker trips ──── authorization revoked
                +-------------+
                      │
                      │ new reading arrives (reverification required)
                      ▼
              +---------------+
              | SENSOR_ABSENT| ──── re-verify chain ──── LIVE
              +---------------+
```

The transition from `FAIL_CLOSED` back to `LIVE` is not automatic. A new reading arrives, but the engine does not immediately trust it — the chain must be re-verified, the breaker must be explicitly reset, and the operator must acknowledge the recovery. This prevents a "flapping" sensor from rapidly cycling the system through fail-closed and back.

### The UI Display Rules

When the state is `LIVE`:
- The value is rendered with its timestamp
- A green dot pulses in the corner of the panel
- No overlay

When the state is `SENSOR_ABSENT` (stale):
- The value is replaced with `SENSOR_ABSENT` (not the last good value)
- The last-good timestamp is shown in small text below
- An amber badge appears in the corner of the panel
- No full-screen overlay (the system is still operating)

When the state is `FAIL_CLOSED`:
- The panel is overlaid with a red `FAIL_CLOSED` banner
- The viewport is desaturated (grayscale) and slightly blurred — a "digital turn-off" effect (this matches the Industrial Twin reference HTML)
- The status badge in the header turns red
- The circuit breaker panel shows `TRIPPED — FAIL CLOSED` with the reason
- All authorization is revoked (per Skill 5 of the EIS — `shouldTripBreaker`)

When the state is one of the active failure receipts (`LEAK_ACTIVE`, `BREAKER_TRIPPED`, etc.):
- The relevant asset (pipe, breaker, transaction) is highlighted in red
- A receipt banner appears at the top of the panel with the receipt type and timestamp
- The chain entry is visible (clickable to expand)
- The system is NOT in `FAIL_CLOSED` — the engine is still running, the estate is producing anomalies, and the receipts are being emitted. This is a different state from "the sensor went silent".

### What's Forbidden

1. **Never retry silently forever.** A sensor that fails should be marked `SENSOR_ABSENT` after 15s, not retried in a tight loop that floods the log.
2. **Never fill in the value.** See Skill 1 (No-Primitives Law). The UI shows `SENSOR_ABSENT`, not the last good value with a stale timestamp.
3. **Never treat sensor failure as a transient blip.** A sensor failure is a receipt-worthy event, not a retry-able inconvenience.
4. **Never auto-recover from `FAIL_CLOSED`.** Recovery requires reverification and explicit operator acknowledgement.
5. **Never emit a heartbeat without a corresponding absence check.** Heartbeats prove the engine is alive; absence checks prove the sensor is alive. Both are needed.

## Worked Examples

### Example 1 — Implementing the loop for a water utility

```js
const FLOW_IN_SENSOR = 'plc_tap_N02_flow_in';
const FLOW_OUT_SENSOR = 'plc_tap_N02_flow_out';
const LEAK_THRESHOLD = 5.0;  // L/s
const LEAK_DURATION_MS = 5000;

let lastFlowIn = null, lastFlowOut = null;
let leakStartedAt = null;

async function waterLoop() {
  while (true) {
    const now = Date.now();
    const flowIn = await readPlc(FLOW_IN_SENSOR);
    const flowOut = await readPlc(FLOW_OUT_SENSOR);

    // SENSOR_ABSENT check
    if (flowIn == null || flowOut == null) {
      await chain.append({
        type: 'ABSENCE_RECEIPT',
        source: 'plc_tap_N02',
        reason: 'SENSOR_ABSENT',
        absent_metrics: [flowIn == null ? 'flow_in' : null, flowOut == null ? 'flow_out' : null].filter(Boolean),
        timestamp: new Date(now).toISOString(),
      });
    } else {
      // LEAK_ACTIVE check
      const diff = flowIn - flowOut;
      if (diff > LEAK_THRESHOLD) {
        if (leakStartedAt == null) {
          leakStartedAt = now;
        } else if (now - leakStartedAt > LEAK_DURATION_MS) {
          await chain.append({
            type: 'LEAK_RECEIPT',
            source: 'plc_tap_N02',
            reason: 'LEAK_ACTIVE',
            flow_in: flowIn,
            flow_out: flowOut,
            missing: diff,
            pipe: 'DN300',
            intensity: Math.min(100, Math.round((diff / flowIn) * 100)),
            timestamp: new Date(now).toISOString(),
          });
        }
      } else {
        leakStartedAt = null;
      }

      // Normal telemetry entry
      await chain.append({
        type: 'TELEMETRY',
        source: 'plc_tap_N02',
        metrics: { flow_in: flowIn, flow_out: flowOut },
        timestamp: new Date(now).toISOString(),
      });
    }

    await sleep(1000);
  }
}
```

### Example 2 — Implementing the fail-closed overlay

```jsx
function FailClosedOverlay({ state, reason, lastGoodAt }) {
  if (state !== 'FAIL_CLOSED') return null;
  return (
    <div className="absolute inset-0 z-50 bg-black/85 flex flex-col items-center justify-center">
      <div className="text-red-500 text-2xl font-bold tracking-widest mb-2">
        SYSTEM OFFLINE
      </div>
      <div className="text-red-500 text-xs tracking-wider opacity-70">
        {reason} · FAIL-CLOSED INITIATED
      </div>
      <div className="text-muted-foreground text-xs mt-4">
        Last good reading: {new Date(lastGoodAt).toISOString()}
      </div>
    </div>
  );
}
```

### Example 3 — Heartbeat while LIVE

The heartbeat runs even when the system is `LIVE`. This proves the engine is alive even if the sensor is also alive — distinguishes "engine alive, sensor silent" from "engine dead". A chain with no entries at all (no heartbeat, no telemetry) means the engine is dead; a chain with only heartbeats means the engine is alive but the sensor is silent; a chain with telemetry entries means both are alive.

```js
// Every 60s, regardless of sensor state
if (now - lastHeartbeatAt > 60000) {
  await chain.append({
    type: 'HEARTBEAT',
    source: 'searm_engine',
    reason: 'LIVENESS',
    timestamp: new Date(now).toISOString(),
  });
  lastHeartbeatAt = now;
}
```

## Test Checklist

- [ ] A sensor that goes silent for >15s produces a `SENSOR_ABSENT` receipt in the chain
- [ ] A sensor that stays silent for >60s produces a `HEARTBEAT` receipt and transitions to `FAIL_CLOSED`
- [ ] The UI displays `SENSOR_ABSENT` (not the last good value) during the stale window
- [ ] The UI displays the `FAIL_CLOSED` overlay during the fail-closed window
- [ ] The breaker trips when the system enters `FAIL_CLOSED`
- [ ] Recovery from `FAIL_CLOSED` requires explicit operator acknowledgement (not automatic)
- [ ] Heartbeats are emitted every 60s even when the system is `LIVE`
- [ ] Each vertical's anomaly receipt (`LEAK_ACTIVE`, `BREAKER_TRIPPED`, etc.) is emitted with the correct type and metadata
- [ ] No silent retry loop floods the chain with failed-read attempts

## Related Skills

- **Skill 1 (No-Primitives Law)** — the absence receipt is the canonical example of fail-closed discipline.
- **Skill 3 (WORM Chain)** — defines the entry types (`ABSENCE_RECEIPT`, `HEARTBEAT`, `LEAK_RECEIPT`).
- **Skill 8 (Vertical Vocabulary)** — defines the exact strings for each receipt type.
- **EIS Skill 5 (Circuit Breaker)** — the breaker that trips when fail-closed conditions are met.

## The One-Liner

> *Absence is a receipt, not an error. The chain records the silence as carefully as it records the noise.*
