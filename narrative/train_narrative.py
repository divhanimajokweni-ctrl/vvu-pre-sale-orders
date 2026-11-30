#!/usr/bin/env python3
"""LoRA r=8, 3 epochs, loss on story only. Fails if eval rejects any."""
import json
from datasets import load_dataset
from transformers import AutoModelForCausalLM, AutoTokenizer, TrainingArguments, Trainer, DataCollatorForLanguageModeling
from peft import LoraConfig, get_peft_model
from narrative_common import EVAL_INPUTS, build_prompt, plain_report
from validate_narrative import validate
BASE="Qwen/Qwen2.5-0.5B-Instruct"
tok=AutoTokenizer.from_pretrained(BASE)
if tok.pad_token is None: tok.pad_token=tok.eos_token
MAXLEN=128
def fmt(r):
    full=r["input"]+" "+r["output"]+tok.eos_token
    ids=tok(full).input_ids[:MAXLEN]
    plen=min(len(tok(r["input"]).input_ids),len(ids))
    labels=[-100]*plen+ids[plen:]
    pad=MAXLEN-len(ids)
    return {"input_ids":ids+[tok.pad_token_id]*pad,"labels":labels+[-100]*pad,"attention_mask":[1]*len(ids)+[0]*pad}
ds=load_dataset("json",data_files="dataset.jsonl",split="train").map(fmt,remove_columns=["input","output"])
model=AutoModelForCausalLM.from_pretrained(BASE)
model=get_peft_model(model,LoraConfig(r=8,lora_alpha=16,lora_dropout=0.05,target_modules=["q_proj","v_proj"],task_type="CAUSAL_LM"))
model.train()
Trainer(model=model,args=TrainingArguments(output_dir="./ckpt",num_train_epochs=3,per_device_train_batch_size=4,learning_rate=2e-4,logging_steps=5,save_strategy="no"),train_dataset=ds,data_collator=DataCollatorForLanguageModeling(tok,mlm=False)).train()
model.save_pretrained("narrative_lora"); tok.save_pretrained("narrative_lora")
print("Saved narrative_lora/")
# Eval out-of-range
model.eval()
rej=0; out=[]
for d in EVAL_INPUTS:
    ids=tok(build_prompt(d),return_tensors="pt").to(model.device)
    gen=model.generate(**ids,max_new_tokens=120,do_sample=False)
    story=tok.decode(gen[0][ids["input_ids"].shape[1]:],skip_special_tokens=True).strip()
    errs=validate(story,d)
    if errs: rej+=1; print("EVAL REJECT",errs,story[:150])
    out.append({"input":d,"story":story,"errors":errs,"fallback":plain_report(d) if errs else None})
json.dump(out,open("generated.jsonl","w"),indent=1)
print(f"EVAL: {rej}/8 rejected")
raise SystemExit(1 if rej>0 else 0)
