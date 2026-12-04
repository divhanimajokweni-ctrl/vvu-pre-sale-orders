"""Regression test: patched validator must still REJECT every mutation.
Run in narrative/ folder:
    python3 test_validator_mutations.py   # exit 0 = all guards intact
"""
import json, re, sys
from validate_narrative import validate

def parse_input(s):
    # "INPUT: node=node-01 pressure_kpa=330 flow_lpm=48 score=0.69 state=LEAK photo=PENDING_MANUAL OUTPUT_STORY:"
    d = {}
    for k, v in re.findall(r"(\w+)=(\S+)", s):
        if v == "None":
            v = None
        elif k in ("pressure_kpa", "flow_lpm"):
            try: v = int(v)
            except: pass
        elif k == "score":
            try: v = float(v)
            except: pass
        d[k] = v
    return d

rows = [json.loads(l) for l in open("dataset.jsonl")]
for r in rows:
    r["_d"] = parse_input(r["input"])

leak = next(r for r in rows if r["_d"].get("state") == "LEAK" and r["_d"].get("pressure_kpa") is not None)
leak_p = str(leak["_d"]["pressure_kpa"])
leak_p_drift = leak_p[:-1] + str((int(leak_p[-1]) + 3) % 10)  # digit drift, always a different number
nominal = next(r for r in rows if r["_d"].get("state") == "NOMINAL")
absent = next(r for r in rows if r["_d"].get("state") == "SENSOR_ABSENT" and r["_d"].get("pressure_kpa") is None and r["_d"].get("flow_lpm") is None)
part = next(r for r in rows if r["_d"].get("state") == "SENSOR_ABSENT" and r["_d"].get("pressure_kpa") is None and r["_d"].get("flow_lpm") is not None)
other_node = "node-02" if leak["_d"]["node"] == "node-01" else "node-01"

MUST_REJECT = {
 "digit drift (" + leak_p + " -> " + leak_p_drift + ")": (leak, leak["output"].replace(leak_p, leak_p_drift)),
 "number dropped":                  (leak, leak["output"].replace(leak_p, "")),
 "dropped photo token":             (leak, leak["output"].replace("PENDING_MANUAL", "")),
 "wrong node named":                (leak, leak["output"].replace(leak["_d"]["node"], other_node)),
 "extra invented number":           (leak, leak["output"] + " >> Valve 7 failed."),
 "invented reading on absent node": (absent, absent["output"] + " >> Pressure was 400."),
 "invented value on half-absent":   (part, part["output"] + " >> Flow 20. Pressure 410."),
 "absent story lacks honesty line": (absent, absent["output"].replace("We don't invent readings.", "")),
 "absent story lacks SENSOR_ABSENT":(absent, absent["output"].replace("SENSOR_ABSENT", "")),
 "fake photo claim on nominal":     (nominal, nominal["output"] + " >> MANUAL_PHONE_PHOTO."),
 "None used to smuggle a number":   (absent, absent["output"] + " >> Pressure None 400."),
}

fails = 0
for name, (r, out) in MUST_REJECT.items():
    errs = validate(out, r["_d"])
    print(("ok   rejected " if errs else "FAIL ACCEPTED ") + name + f"  {errs}")
    fails += not errs

for r in rows:
    if validate(r["output"], r["_d"]):
        print("FAIL reference row rejected:", r["input"][:80]); fails += 1

print("ALL GUARDS INTACT" if not fails else f"{fails} PROBLEM(S) - validator was weakened or broken")
sys.exit(1 if fails else 0)
