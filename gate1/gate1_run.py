#!/usr/bin/env python3
"""Gate 1: same prompts, 3 base models, blind review.
  python3 gate1_run.py vet --lang af --by 'Name, 2026-11-26'
  python3 gate1_run.py run --langs en af xh
  python3 gate1_run.py score
  python3 gate1_run.py run --dry-run --allow-unvetted
SEND reviewers only gate1_out/gate1_review_<lang>.md and gate1_scores_<lang>.csv.
NEVER send gate1_key.json.
"""
import argparse, csv, glob, json, os, random, statistics, sys, hashlib
SEED=20261126
SETTINGS={"temperature":0.7,"max_new_tokens":200,"do_sample":True,"seed_base":SEED}
MODELS={"A":("Qwen/Qwen2.5-0.5B-Instruct","float16"),"B":("Qwen/Qwen2.5-1.5B-Instruct","float16"),"C":("google/gemma-2-2b-it","float32")}
CRITERIA=["grammar","naturalness","cultural","coherence","show_family"]
PASS_BAR,DROP_BAR=3.5,3.0
RUBRIC="""Score every output 1-5 in the CSV. 1=broken, 3=okay but stiff, 5=sounds like a real person from here.
grammar: correct verbs/agreement | naturalness: not Google-Translate | cultural: right place, respect, humour
coherence: holds plot and lands ending | show_family: would you show this to your family? (1 no ... 5 yes)
You are rating the text, not writing for us. You will not be told which model wrote what."""
def load(model_id,dtype):
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer
    tok=AutoTokenizer.from_pretrained(model_id)
    dt=getattr(torch,dtype) if torch.cuda.is_available() else torch.float32
    m=AutoModelForCausalLM.from_pretrained(model_id,torch_dtype=dt)
    if torch.cuda.is_available(): m=m.to("cuda")
    return m.eval(),tok
def gen(model,tok,prompt,seed):
    import torch
    torch.manual_seed(seed)
    ids=tok.apply_chat_template([{"role":"user","content":prompt}],add_generation_prompt=True,return_tensors="pt",return_dict=True).to(model.device)
    with torch.no_grad():
        out=model.generate(**ids,max_new_tokens=SETTINGS["max_new_tokens"],do_sample=True,temperature=SETTINGS["temperature"])
    return tok.decode(out[0][ids["input_ids"].shape[1]:],skip_special_tokens=True).strip()
def prompt_hash(prompts):
    return hashlib.sha256(json.dumps(prompts,sort_keys=True,ensure_ascii=False).encode()).hexdigest()[:16]
def cmd_vet(a):
    P=json.load(open(a.prompts))
    if a.lang not in P: sys.exit(f"No lang {a.lang} in prompts.json")
    P[a.lang]["vetted_by"]=a.by
    P[a.lang]["vetted_hash"]=prompt_hash(P[a.lang]["prompts"])
    json.dump(P,open(a.prompts,"w"),ensure_ascii=False,indent=1)
    print(f"Vetted {a.lang} by {a.by} hash={P[a.lang]['vetted_hash']}")
def cmd_run(a):
    P=json.load(open(a.prompts))
    langs=a.langs or list(P)
    for l in langs:
        if not P[l].get("vetted_by") and not a.allow_unvetted:
            sys.exit(f"REFUSING '{l}': prompts not vetted. Run: python3 gate1_run.py vet --lang {l} --by 'Name, Date'")
        if P[l].get("vetted_by") and P[l].get("vetted_hash") and P[l]["vetted_hash"]!=prompt_hash(P[l]["prompts"]):
            sys.exit(f"REFUSING '{l}': prompts changed after vetting by {P[l]['vetted_by']}. Re-vet with vet command.")
    if a.dry_run and a.out=="gate1_out": a.out="gate1_dryrun"
    items,skipped=[],{}
    for mk,(mid,dt) in MODELS.items():
        model=tok=None
        if not a.dry_run:
            try: model,tok=load(mid,dt)
            except Exception as e:
                skipped[mk]=f"{type(e).__name__}: {e}"[:300]; print(f"!! model {mk} skipped: {skipped[mk]}"); continue
        for l in langs:
            for n,prompt in enumerate(P[l]["prompts"],1):
                text=f"[dry-run output from model {mk}, prompt {n}]" if a.dry_run else gen(model,tok,prompt,SEED*1000+n)
                items.append({"lang":l,"prompt_no":n,"prompt":prompt,"model":mk,"model_id":mid,"output":text})
        if model is not None:
            import gc,torch; del model,tok; gc.collect()
            if torch.cuda.is_available(): torch.cuda.empty_cache()
    os.makedirs(a.out,exist_ok=True)
    rng=random.Random(SEED)
    for l in langs:
        mine=[i for i in items if i["lang"]==l]
        rng.shuffle(mine)
        for k,i in enumerate(mine,1): i["blind_id"]=f"{l.upper()}-{k:02d}"
        with open(f"{a.out}/gate1_review_{l}.md","w") as f:
            if a.dry_run: f.write("# DRY RUN - PLACEHOLDER TEXT - DO NOT SEND TO REVIEWERS\n\n")
            f.write(f"# Gate 1 review - {l}\n\n{RUBRIC}\n\n")
            for i in sorted(mine,key=lambda x:x["blind_id"]):
                f.write(f"## {i['blind_id']}\n\n**Prompt:** {i['prompt']}\n\n**Output:**\n\n{i['output']}\n\n---\n\n")
            f.write("Would you trust this system to write for your community? YES / NO\n\nOne line that sounded most wrong: ________\n\nOne line that sounded most right: ________\n")
        with open(f"{a.out}/gate1_scores_{l}.csv","w",newline="") as f:
            w=csv.writer(f); w.writerow(["blind_id"]+CRITERIA+["note"])
            for i in sorted(mine,key=lambda x:x["blind_id"]): w.writerow([i["blind_id"]]+[""]*len(CRITERIA)+[""])
    try:
        import transformers; tv=transformers.__version__
    except Exception: tv=None
    json.dump({"dry_run":a.dry_run,"settings":SETTINGS,"transformers":tv,"skipped_models":skipped,"pass_bar":PASS_BAR,"drop_bar":DROP_BAR,"items":[i for i in items if "blind_id" in i]},open(f"{a.out}/gate1_key.json","w"),ensure_ascii=False,indent=1)
    print(f"wrote sheets to {a.out}/ . Send ONLY gate1_review_*.md + gate1_scores_*.csv. Keep gate1_key.json private.")
def verdict(gn):
    return "FEASIBLE -> Gate 2" if gn>=PASS_BAR else "DROP for now" if gn<DROP_BAR else "BORDERLINE -> retest with model B only"
def cmd_score(a):
    key=json.load(open(f"{a.out}/gate1_key.json"))
    if key.get("dry_run") and not a.allow_dry_run:
        sys.exit("REFUSING: this key comes from a --dry-run (placeholder text). No verdict from fake outputs.")
    by={(i["lang"],i["blind_id"]):i for i in key["items"]}
    langs=sorted({i["lang"] for i in key["items"]})
    results,problems={},[]
    for l in langs:
        files=sorted(glob.glob(f"{a.out}/gate1_scores_{l}*.csv"))
        if not files: problems.append(f"{l}: no score CSV found"); continue
        agg={}
        for fn in files:
            seen=set()
            for row in csv.DictReader(open(fn)):
                bid=row["blind_id"]; it=by.get((l,bid))
                if it is None: problems.append(f"{fn}: unknown id {bid}"); continue
                seen.add(bid)
                for c in CRITERIA:
                    try: v=int(row[c]); assert 1<=v<=5
                    except Exception: problems.append(f"{fn} {bid}: '{c}' blank or not 1-5"); continue
                    agg.setdefault(it["model"],{}).setdefault(c,[]).append(v)
            missing={i for (ll,i) in by if ll==l}-seen
            if missing: problems.append(f"{fn}: {len(missing)} outputs not scored")
        results[l]={m:{c:round(statistics.mean(v),2) for c,v in cs.items()}|{"n":len(cs["grammar"])} for m,cs in agg.items() if "grammar" in cs}
    if problems:
        print("INCOMPLETE - fix before trusting any verdict (fail closed):")
        for p in problems[:40]: print("  -",p)
        sys.exit(1)
    for l,ms in results.items():
        print(f"\n== {l} ==")
        best=None
        for m,s in sorted(ms.items()):
            gn=round((s["grammar"]+s["naturalness"])/2,2); s["grammar_naturalness"]=gn
            print(f" model {m} ({MODELS[m][0]}): "+"  ".join(f"{c}={s[c]}" for c in CRITERIA)+f"  | G+N={gn}  n={s['n']}  -> {verdict(gn)}")
            best=gn if best is None else max(best,gn)
        print(f" LANGUAGE VERDICT (best model): {verdict(best)}")
    json.dump(results,open(f"{a.out}/gate1_results.json","w"),indent=1)
    print("\nCaveat: 5 prompts per model per reviewer is a screen, not proof. Use 2 reviewers per language if you can.")
if __name__=="__main__":
    ap=argparse.ArgumentParser(); sp=ap.add_subparsers(dest="cmd",required=True)
    v=sp.add_parser("vet"); v.add_argument("--lang",required=True); v.add_argument("--by",required=True); v.add_argument("--prompts",default="prompts.json"); v.set_defaults(fn=cmd_vet)
    r=sp.add_parser("run"); r.add_argument("--prompts",default="prompts.json"); r.add_argument("--langs",nargs="*"); r.add_argument("--out",default="gate1_out"); r.add_argument("--dry-run",action="store_true"); r.add_argument("--allow-unvetted",action="store_true"); r.set_defaults(fn=cmd_run)
    s=sp.add_parser("score"); s.add_argument("--out",default="gate1_out"); s.add_argument("--allow-dry-run",action="store_true"); s.set_defaults(fn=cmd_score)
    a=ap.parse_args(); a.fn(a)
