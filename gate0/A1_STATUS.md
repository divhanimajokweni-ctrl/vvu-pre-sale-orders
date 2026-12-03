# GATE 0 A1 STATUS - 2026-11-26

## Real A1: NOT DONE - no hardware

A1 requires BOTH physical nodes reporting for 5 minutes. Boards arrive
December. No hardware = no A1 evidence, per "No evidence file = not done".
Nothing here is A1 evidence. A2 does not start.

## What WAS done - pre-hardware rehearsal (SIM, clearly labelled)

1. `sim_nodes.py` — impersonates node-01/node-02 with the firmware's
   byte-exact publish_telemetry JSON (node_id, timestamp, metric, value,
   unit, quality), 5s cadence, qos 1, to the live kariega-ingestion aedes
   broker on :1883.
2. 5-minute SIM capture `a1_sim_5min.log` (240 msgs) checked with
   check_telemetry.py:
   - node-01/pressure: 60 msgs, 295s span, max gap 5.0s, all OK -> PASS exit 0
   - node-02/flow:     60 msgs, 295s span, max gap 5.0s, all OK -> PASS exit 0
   - node-01/flow carried one deliberate SENSOR_ABSENT null (honest payload
     rehearsal); checking that stream flags it, correctly.
3. Joint test: while sim published, life-twin mqtt_bridge snapshot showed
   both nodes with quality OK and status ONLINE. Chain proven:
   firmware contract -> broker :1883 -> Twin bridge -> fail-closed snapshot.

## Discrepancies in the A1 instruction - resolve before hardware arrives

1. **Topic**: instruction subscribes `twin/#`; firmware and checker use
   `kariega/struandale/pipe-01/{node}/telemetry/{metric}`. Nothing is
   published on `twin/#`. Real A1 capture must use the kariega topic.
2. **score + state in log**: firmware publishes pressure/flow only (per the
   no-CAM Phase 1 design). score and state are computed Twin-side
   (_leak_score). A1 cannot require "score + state in log" from the nodes -
   either the checklist changes or the firmware does. Flag for decision.
3. **Gap spec**: instruction says "no gaps > 30s"; check_telemetry.py default
   max-gap is 7s (checklist value). 7s is the stricter, correct one for a 5s
   publish interval; confirm 7s stands.
4. **mosquitto_sub -F '%U %t %p'**: not available in sandbox (no mosquitto
   clients). SIM capture used a paho subscriber writing the same format.
   On the test machine with mosquitto-clients installed, the real capture
   can use the documented command as-is.

## Verdict

Infrastructure READY for A1 the day boards land: broker live, capture format
proven, checker proven (PASS and FAIL paths), Twin bridge proven. A1 evidence
itself awaits hardware. Do not tick A1. Do not start A2.
