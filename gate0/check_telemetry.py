#!/usr/bin/env python3
"""Evidence checker for Gate 0 A1 (and A3 per-node cadence). Do not eyeball a tail - run this on the WHOLE log.

Capture with receive-time, topic, payload (any numeric epoch works as the first field):
  mosquitto_sub -h <broker> -t 'kariega/struandale/pipe-01/+/telemetry/+' -F '%U %t %p' > a1_5min.log
  (run it in the foreground for the full window; stop with Ctrl+C. If you background it with &, stop it with kill %1)
Check:
  python3 check_telemetry.py a1_5min.log --node node-01 --metric pressure
Exit 0 = PASS, 1 = FAIL. Save this script's output next to the log as evidence."""
import argparse, collections, json, re, sys

TOPIC = re.compile(r"^kariega/struandale/pipe-01/(node-\d+)/telemetry/(\w+)$")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("log"); ap.add_argument("--node", required=True); ap.add_argument("--metric", default="pressure")
    ap.add_argument("--seconds", type=float, default=300, help="required capture window")
    ap.add_argument("--slack", type=float, default=7, help="allowed shortfall in window, seconds")
    ap.add_argument("--interval", type=float, default=5, help="publish interval")
    ap.add_argument("--max-gap", type=float, default=7, help="largest allowed gap between messages (checklist value; change only by prior agreement)")
    a = ap.parse_args()

    streams, bad, ignored = collections.defaultdict(list), [], 0
    for n, line in enumerate(open(a.log), 1):
        p = line.rstrip("\n").split(" ", 2)
        try:
            t = float(p[0]); m = TOPIC.match(p[1]); d = json.loads(p[2])
        except Exception:
            bad.append(f"line {n}: unparseable"); continue
        if not m:
            ignored += 1; continue
        node, metric = m.groups()
        if d.get("node_id") != node: bad.append(f"line {n}: node_id {d.get('node_id')} != topic {node}")
        if d.get("metric") != metric: bad.append(f"line {n}: metric {d.get('metric')} != topic {metric}")
        streams[(node, metric)].append((t, d))

    print(f"streams found: {sorted(streams)}   other-topic lines ignored: {ignored}")
    ok = True
    for key, rows in sorted(streams.items()):
        ts = [r[0] for r in rows]; gaps = [b - x for x, b in zip(ts, ts[1:])]
        print(f"  {key}: {len(rows)} msgs, span {ts[-1]-ts[0]:.0f}s, max gap {max(gaps, default=0):.1f}s, "
              f"quality {dict(collections.Counter(r[1].get('quality') for r in rows))}")
    rows = streams.get((a.node, a.metric))
    fails = []
    if not rows:
        fails.append(f"no messages for {a.node}/{a.metric}")
    else:
        ts = [r[0] for r in rows]; span = ts[-1] - ts[0]
        gaps = [b - x for x, b in zip(ts, ts[1:])]
        if span < a.seconds - a.slack: fails.append(f"window too short: {span:.0f}s < {a.seconds - a.slack:.0f}s")
        exp = span / a.interval
        if len(rows) < 0.9 * exp: fails.append(f"too few messages: {len(rows)} < 90% of ~{exp:.0f}")
        if gaps and max(gaps) > a.max_gap: fails.append(f"gap {max(gaps):.1f}s > {a.max_gap}s")
        nonok = [r[1].get("quality") for r in rows if r[1].get("quality") != "OK"]
        if nonok: fails.append(f"{len(nonok)} messages not quality OK: {sorted(set(map(str, nonok)))}")
        nonnum = sum(1 for r in rows if not isinstance(r[1].get("value"), (int, float)) or isinstance(r[1].get("value"), bool))
        if nonnum: fails.append(f"{nonnum} messages without a numeric value")
    fails += bad[:20]
    print("\nPASS" if not fails else "\nFAIL")
    for f in fails: print("  -", f)
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
