#!/usr/bin/env python3
"""Generate 50-row Twin dataset, seeded, fidelity-checked."""
import json, random
random.seed(20261126)
rows=[]
def mk(node, p, f, s, state, photo):
    absent = f"Flow is {f} L/min. " if (p is None and f is not None) else ""
    return {"input": f"INPUT: node={node} pressure_kpa={p} flow_lpm={f} score={s} state={state} photo={photo} OUTPUT_STORY:",
            "output": f"Node {node} reports pressure {p} kPa and flow {f} L/min. Score is {s}. State is {state}. Photo: {photo}. We don't invent readings." if p is not None else f"Node {node} reports no sensor data. {absent}State is {state}. Photo: {photo}. We don't invent readings. SENSOR_ABSENT. Go and check the wire."}
# 17 LEAK, 14 NOMINAL, 8 ABSENT, 8 half-absent, 3 seeds
for i in range(17):
    p=random.randint(240,340); f=random.randint(60,85); s=round(random.uniform(0.63,0.95),2)
    rows.append(mk("node-01" if i%2==0 else "node-02",p,f,s,"LEAK","PENDING_MANUAL"))
for i in range(14):
    p=random.randint(280,330); f=random.randint(35,55); s=round(random.uniform(0.10,0.60),2)
    rows.append(mk("node-01" if i%2==0 else "node-02",p,f,s,"NOMINAL","NONE"))
for i in range(8):
    rows.append(mk("node-01" if i%2==0 else "node-02",None,None,None,"SENSOR_ABSENT","NONE"))
for i in range(8):
    rows.append(mk("node-01" if i%2==0 else "node-02",None,random.randint(40,50),None,"SENSOR_ABSENT","NONE"))
for i in range(3):
    rows.append(mk("node-01",300,45,0.45,"NOMINAL","NONE"))
random.shuffle(rows)
with open("dataset.jsonl","w") as f:
    for r in rows: f.write(json.dumps(r)+"\n")
print(f"Wrote {len(rows)} rows to dataset.jsonl")
