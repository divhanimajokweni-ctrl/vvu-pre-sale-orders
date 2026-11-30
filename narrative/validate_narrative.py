#!/usr/bin/env python3
"""Fail-closed validator: story must contain exact numbers, state, node, photo. No invention."""
import json, sys, re
HONESTY={"en":"we don't invent readings"} # af/xh/st only after signed review sheet
def validate(story, d):
    errs=[]
    s=story.lower()
    if d.get('node') and d['node'].lower() not in s: errs.append("missing node")
    for k in ["pressure_kpa","flow_lpm","score"]:
        v=d.get(k)
        if v is not None and str(v) not in story: errs.append(f"missing {k}={v}")
    if d.get('state') and d['state'] not in story: errs.append(f"missing state {d['state']}")
    if d.get('photo') and d['photo'] not in story: errs.append(f"missing photo {d['photo']}")
    if "we don't invent readings" not in s and d.get('state')=="SENSOR_ABSENT": errs.append("missing honesty phrase")
    # reject invented places/equipment words not in input
    for bad in ["valve","pump station","reservoir","tank 3","main road"]:
        if bad in s and bad not in json.dumps(d).lower(): errs.append(f"invented {bad}")
    # EXCESS CHECK - whitelist numbers, reject wrong enums (fail-closed, not just fail-complete)
    nodenums=set()
    if d.get('node'):
        nodenums={m for m in re.findall(r"\d+", d['node'])}  # node-01 -> allow bare "01"/"1" forms
    allowed={str(d[k]) for k in ("pressure_kpa","flow_lpm","score") if d.get(k) is not None}
    # strip node id occurrences so its digits don't hide an invented number
    story_nonode=re.sub(re.escape(d.get('node') or ""), "", story)
    for num in set(re.findall(r"\d+(?:\.\d+)?", story_nonode)):
        if num in allowed or num.rstrip('0').rstrip('.') in {a.rstrip('0').rstrip('.') for a in allowed}:
            continue
        if num in nodenums or num.lstrip('0') in nodenums or num in {n.lstrip('0') for n in nodenums}:
            continue
        errs.append(f"invented number {num}")
    # wrong enums
    if d.get('photo')=="NONE":
        for ph in ("MANUAL_PHONE_PHOTO","PENDING_MANUAL"):
            if ph in story: errs.append(f"fake photo claim {ph}")
    elif d.get('photo') and d.get('photo') not in ("NONE",):
        if "MANUAL_PHONE_PHOTO" in story and d.get('photo')!="MANUAL_PHONE_PHOTO": errs.append("fake photo claim MANUAL_PHONE_PHOTO")
    states={"LEAK","NOMINAL","SENSOR_ABSENT"}
    for st in states:
        if st in story and d.get('state')!=st: errs.append(f"wrong state claim {st}")
    return errs
def check_file(path):
    rej=0
    for line in open(path):
        r=json.loads(line)
        # parse input back to dict for validation - simplified: check output contains numbers from input
        errs=[]
        for tok in re.findall(r"pressure_kpa=(\S+)|flow_lpm=(\S+)|score=(\S+)|state=(\S+)|photo=(\S+)", r["input"]):
            for t in tok:
                if t and t != "None" and t not in r["output"]: errs.append(t)
        if errs: rej+=1; print("REJECT",errs,r["output"][:120])
    print(f"PASS: {rej} rejected" if rej==0 else f"FAIL: {rej} rejected")
    return rej
if __name__=="__main__":
    sys.exit(1 if check_file(sys.argv[1] if len(sys.argv)>1 else "dataset.jsonl")>0 else 0)
