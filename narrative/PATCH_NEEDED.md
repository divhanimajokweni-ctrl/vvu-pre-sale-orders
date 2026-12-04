# VALIDATOR BUG - FOUND IN LOCAL SMOKE TEST 2026-11-26

`validate_narrative.py check_file` rejects **16/50 rows** of the dataset that
`gen_dataset.py` just generated. This BLOCKS the run order at
`python3 validate_narrative.py dataset.jsonl` (exit 1 = no training, fail-closed).

## Root causes (two, distinct)

### 1. Literal `None` tokens are treated as required content
For ABSENT rows the input line contains `pressure_kpa=None score=None ...`.
`check_file` regex-extracts the token `None` and demands it appear in the output.
The honest output says "no sensor data" (correct) — so the string `None` is missing
and the row is REJECTED. 14 of the 16 rejections are this.

### 2. Half-absent rows: flow value is silently dropped by gen_dataset
8 rows have `pressure_kpa=None, flow_lpm=44..50` (flow known, pressure absent).
`gen_dataset.mk()` branches on `p is None` and emits the "no sensor data" story,
which **omits the flow number entirely**. The fail-closed validator correctly
demands `flow_lpm=44` appear in the story. Validator is right, generator is wrong:
a half-present sensor's real reading must be reported, not swallowed.

## Minimal fixes (one line each, fidelity-preserving)

**validate_narrative.py** — `check_file`, skip None tokens:
```python
if t and t != "None" and t not in r["output"]: errs.append(t)
```

**gen_dataset.py** — `mk`, absent branch must still report known flow:
```python
def mk(node, p, f, s, state, photo):
    absent = f"Flow is {f} L/min. " if (p is None and f is not None) else ""
    return {"input": f"INPUT: node={node} pressure_kpa={p} flow_lpm={f} score={s} state={state} photo={photo} OUTPUT_STORY:",
            "output": f"Node {node} reports pressure {p} kPa and flow {f} L/min. Score is {s}. State is {state}. Photo: {photo}. We don't invent readings." if p is not None else f"Node {node} reports no sensor data. {absent}State is {state}. Photo: {photo}. We don't invent readings. SENSOR_ABSENT. Go and check the wire."}
```

After both fixes: `PASS: 0 rejected` (verified locally against the same seed).

Files were delivered VERBATIM as specified; these patches are NOT applied.
Runner decision required — confirm and apply, or re-issue corrected files.
