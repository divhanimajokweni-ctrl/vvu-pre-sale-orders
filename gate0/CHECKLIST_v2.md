# GATE 0 CHECKLIST - CORRECTED v2

A1 - Both nodes reporting (HARDWARE ONLY - NO SIM COUNTS)
Status: NOT DONE - boards arrive December. SIM rehearsal c94e56e does NOT count as evidence.

Evidence required:
- 5-min capture with REAL boards powered
- Command:
  mosquitto_sub -h localhost -t "kariega/struandale/pipe-01/+/telemetry/#" -v > a1_hardware_5min.log
  # OR paho subscriber writing same %U %t %p format if mosquitto-clients not installed
- Checker: python3 check_telemetry.py a1_hardware_5min.log

PASS criteria (all must hold):
- Both node-01 and node-02 present
- Pressure + flow present per node
- Max gap <= 7s (NOT 30s - 7s is correct for 5s publish interval)
- Quality = OK for all msgs
- Twin bridge snapshot shows both nodes ONLINE with Twin-computed score + state

DO NOT:
- Use topic twin/# - nothing publishes there
- Require firmware to publish score/state - they are Twin-side computed
- Submit SIM capture as A1 evidence

---

A2-A5: DO NOT START until A1 hardware evidence passes.
Narrative v0.1: CLOSED - fallback-only, validator fail-closed, mutation-tested.

---

## RUNNER NOTES (supersedes A1_STATUS.md discrepancies section - all four resolved by v2)

1. Topic: kariega/struandale/pipe-01/+/telemetry/#  (resolved)
2. score/state: Twin-side computed, checked via bridge snapshot, not the log (resolved)
3. Gap: 7s stands (resolved)
4. Capture tool: mosquitto_sub preferred, paho fallback allowed, same %U %t %p format (resolved)

A1 parked until December. No ambiguity left.
