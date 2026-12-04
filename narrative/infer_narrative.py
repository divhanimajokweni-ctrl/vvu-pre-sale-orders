#!/usr/bin/env python3
"""Greedy generate, never return unvalidated story."""
import json, sys
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel
from narrative_common import build_prompt, plain_report
from validate_narrative import validate
BASE="Qwen/Qwen2.5-0.5B-Instruct"
tok=AutoTokenizer.from_pretrained(BASE)
base=AutoModelForCausalLM.from_pretrained(BASE)
try:
    model=PeftModel.from_pretrained(base,"narrative_lora")
except Exception:
    model=base
    print("WARN: no LoRA, using base",file=sys.stderr)
model.eval()
def narrate(d, lang="en"):
    ids=tok(build_prompt(d),return_tensors="pt").to(model.device)
    gen=model.generate(**ids,max_new_tokens=120,do_sample=False)
    story=tok.decode(gen[0][ids["input_ids"].shape[1]:],skip_special_tokens=True).strip()
    errs=validate(story,d)
    if errs:
        return {"ok":False,"story":None,"fallback":plain_report(d),"errors":errs}
    return {"ok":True,"story":story,"fallback":None}
if __name__=="__main__":
    d=json.loads(sys.argv[1])
    print(json.dumps(narrate(d),indent=1))
