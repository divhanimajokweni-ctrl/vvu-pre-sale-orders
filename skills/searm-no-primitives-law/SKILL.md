---
name: searm-no-primitives-law
description: Enforces the SEARM No-Primitives Law — the foundational constraint that the agent must never guess, interpolate, or fabricate physical data. Use this skill whenever the agent is rendering physical reality (sensor values, telemetry, vitals, transactions, asset states), handling sensor failures, designing UI that shows "the estate", generating demo or simulated data, or making any decision that touches the boundary between physical truth and rendered narrative. Also trigger when the user mentions "No-Primitives", "fail closed", "SENSOR_ABSENT", "the estate", "the narrative", "don't fake it", or any discussion of what data is allowed to appear on a SEARM surface. This is the first law of the entire SEARM substrate — consult it before any other SEARM skill.
---

# SEARM Skill 1 · No-Primitives Law Enforcement

## The Core Distinction

Every SEARM system has two layers, and the agent must hold them apart with absolute clarity:

- **The Estate** — physical reality. A pipe is a pipe. A heart is a heart. A transaction is a transaction. The estate never changes and is not negotiable. What the sensor reads is what the sensor reads. What the PLC emitted is what the PLC emitted. If the sensor said 0 BPM, the estate says 0 BPM.
- **The Narrative** — what we render on top of the estate. The dashboard, the digital twin, the game, the bank statement, the WORM receipt. The narrative can be many things (a chart, a 3D hood, a JSON file, a leaderboard), but it must never modify the estate it renders.

The No-Primitives Law is the rule that **the narrative must never synthesise a value the estate did not produce**. If the estate produces nothing, the narrative shows nothing — and emits a signed receipt proving the absence.

## Why This Exists

A hospital dashboard that interpolates a missing heart rate can kill a patient. A water utility dashboard that fakes a flow reading to look green can hide a 60% loss. A bank statement that fills in a transaction sequence from a model can launder a fraud pattern. In every vertical SEARM serves, the moment the narrative starts inventing estate values, the system becomes a confidence trick — and the receipts it produces become forgeries.

The No-Primitives Law is what separates SEARM from a generative AI dashboard. Generative AI is allowed to be confidently wrong; SEARM is not.

## When To Apply

Apply this skill whenever you are doing any of the following:

- Rendering a value that originated from a sensor, telemetry stream, transaction log, or external system
- Handling a sensor that has gone silent, returned null, returned an impossible value (0 BPM, negative flow, NaN), or failed a checksum
- Building a UI component that displays physical state (heart rate, pipe flow, breaker state, server uptime, beneficiary creation order)
- Generating demo or simulated data for pitch decks, training, or test fixtures
- Deciding whether to "fill in" a missing field to make the UI look complete
- Writing or reviewing a rendering pipeline, twin pipeline, or evidence-collection loop

## How To Apply

### The Three Hard Rules

1. **Never interpolate.** If `flow_in` is 41.3 L/s and `flow_out` is missing, you do not estimate `flow_out`. The UI shows `flow_out = SENSOR_ABSENT` and the chain records the absence.

2. **Never extrapolate.** If the last reading was 72 BPM at 14:32:03 and there has been no reading since, you do not show "72 BPM" with a stale timestamp. The UI shows `SENSOR_ABSENT` after the heartbeat window (see Skill 7) and the chain records the silence.

3. **Never fabricate.** Demo data, simulation data, and training data must be explicitly tagged `SIM` or `DEMO` in three places: (a) the value itself (a `sim: true` flag in the JSON, a `(SIM)` suffix on the rendered value), (b) the ledger entry (`type: "SIM"`), and (c) the UI chrome (a visible `SIM` or `DEMO` badge in the corner of the panel). Untagged simulated data is treated as a forgery.

### The Fail-Closed Default

When a sensor fails, you do not show the last good value, an interpolated value, or a model-predicted value. You do this, in this order:

1. Stop rendering the value.
2. Emit a `SENSOR_ABSENT` receipt to the WORM chain (see Skill 3).
3. Trip the circuit breaker if the absence exceeds the fail-closed window (see Skill 7).
4. Render an explicit absence state in the UI — `SENSOR_ABSENT`, `FAIL_CLOSED`, or `LEAK_ACTIVE` — with the timestamp of the last good reading visible.

The user must be able to look at the screen and know, instantly, that the estate is silent. They must never have to wonder whether the number on the screen is real, cached, or invented.

### The Estate/Narrative Decision Test

Before writing any new feature, ask:

> *Does this code change what is physically true, or does it only change how what is physically true is shown?*

If the answer is "it changes what is physically true" — for example, by writing a flow value into a chain entry that did not come from a sensor — the code is forbidden. Stop and reconsider. The narrative is allowed to be a chart, a 3D model, a game, a hospital view, a bank statement, a leaderboard. It is not allowed to be a forge.

### Demo Data Discipline

Demo data is permitted, even necessary — for pitch decks, for training the agent, for testing the verifier, for illustrating what a real deployment would look like. But demo data must be **unmistakably** demo data. Three layers of tagging:

- In the **value**: `{ "heart_rate": 72, "sim": true, "demo_tag": "DEMO" }`
- In the **ledger**: `{ "type": "VITALS_SIM", "meta": { "demo": true, "demo_source": "avatar_compiler_demo_set" } }`
- In the **UI**: a visible `DEMO` or `SIM` badge in the corner of the panel showing the value

If a pitch deck shows "HR 72 BPM" with no tag, and that 72 was not measured from a real human, the deck is in violation. The same applies to "Score 1240 pts", "Hydration 0.87", "BP 129/74" — every synthetic number carries `[DEMO]`.

## Worked Examples

### Example 1 — Pipe telemetry gap

**Bad (interpolation):**
```js
const flowOut = readings.flow_out ?? estimateFromHistory(readings.flow_in, lastHour);
// renders flow_out = 33.3 L/s even though no sensor reading exists
```

**Good (fail closed):**
```js
if (readings.flow_out == null) {
  await chain.append({
    type: 'TELEMETRY',
    absent: ['flow_out'],
    source: 'plc_tap_N02',
    receipt: 'SENSOR_ABSENT',
  });
  render('flow_out', 'SENSOR_ABSENT');
} else {
  render('flow_out', readings.flow_out);
}
```

### Example 2 — Heart rate display

**Bad (stale cache):**
```js
const hr = cache.heart_rate ?? lastGoodHeartRate;
// shows "72 BPM" for 30 minutes after the wearable went offline
```

**Good (timestamped absence):**
```js
const hr = liveReadings.heart_rate;
if (hr == null) {
  render('heart_rate', { state: 'SENSOR_ABSENT', lastGoodAt: lastGoodHeartRateAt });
} else {
  render('heart_rate', hr);
}
```

### Example 3 — Demo avatar vitals in a pitch

**Bad (unmarked synthetic):**
```md
**Universal Avatar** — vitals bound HR 72 BPM, BP 129/74, Hydration 0.87.
```

**Good (tagged):**
```md
**Universal Avatar** [DEMO] — vitals bound HR 72 BPM [DEMO], BP 129/74 [DEMO], Hydration 0.87 [DEMO]. Live vitals bind only when a real wearable is connected.
```

## Test Checklist

Before any rendering code is merged, verify:

- [ ] No code path returns a fabricated value when the source is silent
- [ ] Every silent-source path emits a `SENSOR_ABSENT` receipt
- [ ] Every demo/sim value is tagged in three places (value, ledger, UI)
- [ ] No cached value is shown past the heartbeat window without an explicit "stale" state
- [ ] No "fill in the blank" path exists in any rendering pipeline
- [ ] The question "is the number on the screen real?" has a yes/no answer the user can find in ≤3 seconds

## Related Skills

- **Skill 3 (WORM Chain)** — defines how the `SENSOR_ABSENT` receipt is structured and signed.
- **Skill 7 (Fail-Closed Monitoring)** — defines the timeout windows (15s fail-closed, 60s heartbeat) that trigger the absence state.
- **Skill 12 (Estate/Narrative Drift Check)** — the final review gate that catches No-Primitives violations before they ship.

## The One-Liner

> *Assertion ≠ Evidence. We do not ask you to trust our dashboard. We hand you the receipt and the script to verify it yourself — and the receipt for absence is as important as the receipt for presence.*
