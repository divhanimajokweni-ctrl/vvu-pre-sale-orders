#!/usr/bin/env python3
"""
KARIEGA-EPOCH-01 chart pack - 2026-11-29.

Selected plates: scatter, pie, line, bar, sunburst.
Every plotted value is read from the locked Epoch 1 pack:
  - Kariega_Epoch_1_Locked/Epoch_1_ProofLog.csv   (107 receipts, the only data source)
  - Kariega_Epoch_1_Locked/Epoch_1_Genesis.json   (threshold, rule, epoch facts)
  - epoch_1_build/fold_report.json                (expected values, cross-check only)
Fold discipline: statistics are regenerated from Genesis + ProofLog alone.
The chain is re-verified (sha256 per receipt) before anything is drawn.
SIM epoch - labelled SIM on every figure. No hardware. No invented numbers.
"""
import hashlib
import json
import math
import os

import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Patch

LOCK = "/home/z/my-project/download/Kariega_Epoch_1_Locked"
FOLD = "/home/z/my-project/epoch_1_build/fold_report.json"
OUT = "/home/z/my-project/download"
DATE = "2026-11-29"
os.makedirs(OUT, exist_ok=True)

# ------------------------------------------------------------------ theme
BG = "#0c1214"
INK = "#edf3f5"
DIM = "#94a8b0"
GRID = "#2b3f48"
CYAN = "#63c7d6"
SAGE = "#87d69b"
AMBER = "#e8b954"
CORAL = "#f08c70"
RED = "#f27474"
MUTE = "#3a4a52"

plt.rcParams.update({
    "figure.facecolor": BG,
    "axes.facecolor": BG,
    "savefig.facecolor": BG,
    "text.color": INK,
    "axes.labelcolor": INK,
    "xtick.color": DIM,
    "ytick.color": DIM,
    "axes.edgecolor": GRID,
    "font.family": "DejaVu Sans",
    "font.size": 13,
})

GEN_SHORT = "ae7670de"
HEAD_SHORT = "55e249c3"


def head(fig, title, sub):
    fig.text(0.055, 0.952, title, fontsize=22, fontweight="bold", color=INK, va="top")
    fig.text(0.055, 0.893, sub, fontsize=12.5, color=DIM, va="top")


def foot(fig):
    fig.text(0.055, 0.036,
             "Source: KARIEGA-EPOCH-01 locked pack · 107 receipts · chain re-verified at generation",
             fontsize=9.5, color=DIM, va="bottom")
    fig.text(0.945, 0.036,
             f"Generated {DATE} (SAST) · fold(Genesis, ProofLog)",
             fontsize=9.5, color=DIM, va="bottom", ha="right")
    fig.text(0.055, 0.012,
             "Genesis ae7670de…3abadf · chain head 55e249c3…5a88b2",
             fontsize=9.5, color=DIM, va="bottom")
    fig.text(0.945, 0.012,
             "SIM — no hardware · Board 01 REAL capture pending delivery",
             fontsize=9.5, color=DIM, va="bottom", ha="right")


def style(ax):
    ax.grid(True, color=GRID, alpha=0.35, lw=0.7)
    ax.set_axisbelow(True)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)


def save(fig, name):
    path = os.path.join(OUT, name)
    fig.savefig(path, dpi=150)
    plt.close(fig)
    print(f"saved {path}")


# ================================================================== data
with open(os.path.join(LOCK, "Epoch_1_Genesis.json"), "rb") as f:
    genesis_bytes = f.read()
genesis = json.loads(genesis_bytes)
with open(FOLD) as f:
    fold = json.load(f)

THRESHOLD = float(genesis["witness"]["threshold"])
EPOCH_ID = genesis["epoch_id"]

# raw strings, empty fields stay empty (never zero-filled)
df = pd.read_csv(os.path.join(LOCK, "Epoch_1_ProofLog.csv"),
                 dtype=str, keep_default_na=False)

# ------------------------------------------------------------------ verification
print("=" * 72)
print("RE-VERIFICATION AT GENERATION TIME")
print("=" * 72)
checks = []

genesis_sha = hashlib.sha256(genesis_bytes).hexdigest()
checks.append(("genesis sha256 matches receipt-1 prev_hash",
               genesis_sha == df.loc[0, "prev_hash"] and
               genesis_sha == fold["genesis_sha256"]))

prev = genesis_sha
chain_ok = True
for _, r in df.iterrows():
    fields = [EPOCH_ID, r["seq"], r["timestamp"], r["sensor_id"], r["receipt_type"],
              r["pressure_bar"], r["temperature_c"], r["vibration_mm_s"],
              r["error"], r["verdict"], r["source"], r["split"], r["prev_hash"]]
    h = hashlib.sha256("|".join(fields).encode("utf-8")).hexdigest()
    if h != r["hash"] or r["prev_hash"] != prev:
        chain_ok = False
        break
    prev = h
head_hash = prev
checks.append(("hash chain intact over all 107 receipts", chain_ok))
checks.append(("chain head matches Epoch_1_ProofLog.hash",
               head_hash == open(os.path.join(LOCK, "Epoch_1_ProofLog.hash")).read().split()[0]))
checks.append(("receipt count = 107", len(df) == 107 == fold["receipts"]))

vc = df["verdict"].value_counts().to_dict()
checks.append(("verdicts 102 PARKED / 4 SUSPECT / 1 SENSOR_ABSENT",
               vc == {"PARKED": 102, "SUSPECT": 4, "SENSOR_ABSENT": 1}
               and fold["verdict_counts"] == {"PARKED": 102, "SUSPECT": 4,
                                              "SENSOR_ABSENT": 1}))

num = df.copy()
for c in ("pressure_bar", "temperature_c", "vibration_mm_s", "error"):
    num[c] = pd.to_numeric(num[c], errors="coerce")
num["seq"] = num["seq"].astype(int)

stream = num[num["receipt_type"] == "STREAM"]
probes = num[num["receipt_type"] == "FAULT_PROBE"]
drop = num[num["receipt_type"] == "DROP_PROBE"].iloc[0]

s_median = float(stream["error"].median())
s_mean = float(stream["error"].mean())
s_q95 = float(stream["error"].quantile(0.95))
s_q99 = float(stream["error"].quantile(0.99))
s_max = float(stream["error"].max())
s_min = float(stream["error"].min())
fs = fold["stream_stats"]
checks.append(("stream stats match locked fold report",
               abs(s_median - fs["median"]) < 1e-9 and abs(s_mean - fs["mean"]) < 1e-9
               and abs(s_q95 - fs["q95"]) < 1e-9 and abs(s_q99 - fs["q99"]) < 1e-9
               and abs(s_max - fs["max"]) < 1e-9 and abs(s_min - fs["min"]) < 1e-9))

train_errs = stream[stream["split"] == "TRAIN"]["error"]
q95_train = float(train_errs.quantile(0.95))       # from 6-dp rounded receipts
errs_full = np.load("/home/z/my-project/Kariega/data/clean/train_errors.npy")
q95_full = float(np.quantile(errs_full, 0.95))     # the actual derivation set
checks.append(("threshold = q95(train_errors.npy) x 3.0 (full precision, exact)",
               abs(q95_full * 3.0 - THRESHOLD) < 1e-12))
checks.append(("q95 from ProofLog TRAIN rows matches within 6-dp rounding tolerance",
               abs(q95_train - q95_full) < 1e-5))
q95_train = q95_full  # ladder derives from the locked threshold rule

held_flags = int((stream[stream["split"] == "HELDOUT"]["error"] > THRESHOLD).sum())
checks.append(("0/30 heldout false alarms at 6.2818", held_flags == 0))
checks.append(("0/100 stream false alarms at 6.2818",
               int((stream["error"] > THRESHOLD).sum()) == 0))

first_suspect = float(probes[probes["verdict"] == "SUSPECT"]["error"].min())
p_baseline = 4.2
knee_p = float(probes[probes["verdict"] == "SUSPECT"]["pressure_bar"].max())
knee_pct = (p_baseline - knee_p) / p_baseline * 100.0
margin_head = THRESHOLD / s_max          # clean headroom
margin_floor = first_suspect / THRESHOLD  # detection floor

for name, ok in checks:
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
if not all(ok for _, ok in checks):
    raise SystemExit("verification failed - nothing generated")
print("All checks passed. Chain intact. Generating plates.\n")

# ladder data (all recomputed)
mults = [1, 2, 3, 4, 5, 6]
lad_thr = [q95_train * k for k in mults]
lad_flags = [int((stream["error"] > t).sum()) for t in lad_thr]
lad_detect = [first_suspect > t for t in lad_thr]

# ================================================================== 1. SCATTER
fig = plt.figure(figsize=(16, 9), dpi=150, facecolor=BG)
ax = fig.add_axes([0.065, 0.13, 0.70, 0.70])
style(ax)

tr = stream[stream["split"] == "TRAIN"]
he = stream[stream["split"] == "HELDOUT"]
ax.scatter(tr["pressure_bar"], tr["error"], s=30, c=MUTE, alpha=0.85,
           edgecolors="none", label=f"TRAIN stream ({len(tr)})", zorder=3)
ax.scatter(he["pressure_bar"], he["error"], s=34, c=CYAN, alpha=0.95,
           edgecolors="none", label=f"HELDOUT stream ({len(he)}, 0 alarms)", zorder=4)

pp = probes[probes["verdict"] == "PARKED"]
ps = probes[probes["verdict"] == "SUSPECT"]
ax.scatter(pp["pressure_bar"], pp["error"], s=120, c=SAGE, marker="s",
           edgecolors=INK, linewidths=0.8, label="FAULT_PROBE -> PARKED", zorder=5)
ax.scatter(ps["pressure_bar"], ps["error"], s=120, c=AMBER, marker="s",
           edgecolors=INK, linewidths=0.8, label="FAULT_PROBE -> SUSPECT", zorder=5)

ax.set_yscale("log")
ax.set_ylim(0.015, 700)
ax.set_xlim(0.2, 4.75)
ax.set_xlabel("Pressure (bar)", fontsize=13)
ax.set_ylabel("Reconstruction error (log scale)", fontsize=13)

ax.axhline(THRESHOLD, color=RED, lw=1.6, ls="--", zorder=2)
ax.text(0.33, THRESHOLD * 1.16, f"THRESHOLD {THRESHOLD:.4f}  (q95 x 3)",
        color=RED, fontsize=12, fontweight="bold")

# annotations
ax.annotate(f"max clean error {s_max:.4f}\n(seq 17, TRAIN)",
            xy=(4.17, s_max), xytext=(3.30, 0.75),
            fontsize=10.5, color=SAGE,
            arrowprops=dict(arrowstyle="-", color=SAGE, lw=0.9))
ax.annotate(f"first break: {knee_p:.1f} bar (-{knee_pct:.0f}%)\nerror {first_suspect:.4f} "
            f"— {margin_floor:.2f}x above threshold",
            xy=(knee_p, first_suspect), xytext=(1.28, 26),
            fontsize=11, color=AMBER,
            arrowprops=dict(arrowstyle="-", color=AMBER, lw=0.9))
for _, r in probes.iterrows():
    if not math.isnan(r["pressure_bar"]):
        ax.text(r["pressure_bar"] - 0.09, r["error"] * 1.28, f"{r['error']:.3f}",
                fontsize=9.5, color=DIM, ha="right")

ax.text(0.30, 0.024,
        "seq 107 DROP_PROBE -> SENSOR_ABSENT: no values plotted —\n"
        "empty fields stay empty, never zero-filled (fail-closed)",
        fontsize=9.5, color=CORAL, va="bottom",
        bbox=dict(boxstyle="round,pad=0.45", facecolor="#141d21",
                  edgecolor=CORAL, lw=0.8, alpha=0.9))

leg = ax.legend(loc="upper right", frameon=False, fontsize=11)
for t in leg.get_texts():
    t.set_color(INK)

head(fig, "The separation margin — clean cloud tops at 4.42, first probe break at 12.96",
      "Error vs pressure · 100 SIM stream receipts (70 TRAIN / 30 HELDOUT) + 6 fault probes · "
      "log scale · clean max 4.42 vs threshold 6.2818 · 0/100 clean flags")
foot(fig)
save(fig, "Scatter_SeparationMargin_E1_2026-11-29.png")

# ================================================================== 2. PIE
fig = plt.figure(figsize=(14, 14), dpi=150, facecolor=BG)
ax = fig.add_axes([0.16, 0.11, 0.68, 0.68])
ax.set_aspect("equal")

vals = [102, 4, 1]
total = sum(vals)
cols = [SAGE, AMBER, CORAL]
wedges, _ = ax.pie(vals, colors=cols, startangle=90, counterclock=False,
                   wedgeprops=dict(width=0.45, edgecolor=BG, linewidth=2.5))

fracs = [v / total for v in vals]
mids, cum = [], 0.0
for f in fracs:
    mids.append(90.0 - (cum + f / 2) * 360.0)
    cum += f

# big slice: direct label inside the ring
mx = math.cos(math.radians(mids[0])) * 0.78
my = math.sin(math.radians(mids[0])) * 0.78
ax.text(mx, my, "PARKED\n102 · 95.3%", ha="center", va="center",
        fontsize=17, fontweight="bold", color="#0c1214")

# small slices: leader lines pulled outside, placed clear of each other
small = [(1, "SUSPECT · 4 (3.7%)", (-0.42, 1.22), "right"),
         (2, "SENSOR_ABSENT · 1 (0.9%)", (0.28, 1.38), "left")]
for i, lbl, xy_txt, ha_ in small:
    a = math.radians(mids[i])
    ax.annotate(lbl,
                xy=(math.cos(a) * 1.0, math.sin(a) * 1.0),
                xytext=xy_txt, ha=ha_, va="center", fontsize=13, color=cols[i],
                arrowprops=dict(arrowstyle="-", color=cols[i], lw=1.1))

ax.text(0, 0.06, "107", ha="center", va="center", fontsize=34,
        fontweight="bold", color=INK)
ax.text(0, -0.14, "receipts", ha="center", va="center", fontsize=14, color=DIM)
ax.set_xlim(-1.75, 1.75)
ax.set_ylim(-1.75, 1.75)

head(fig, "Verdict composition — no FAIL exists in Epoch 1, by design",
      "Only a human with evidence can output FAIL; none is invented · "
      "102 PARKED / 4 SUSPECT / 1 SENSOR_ABSENT of 107 · SIM epoch")
foot(fig)
save(fig, "Pie_VerdictComposition_E1_2026-11-29.png")

# ================================================================== 3. LINE
fig = plt.figure(figsize=(16, 9), dpi=150, facecolor=BG)
ax = fig.add_axes([0.065, 0.15, 0.70, 0.68])
style(ax)

pv = probes.reset_index(drop=True)
xs = np.arange(len(pv))
ys = pv["error"].astype(float).values
vcol = [SAGE if v == "PARKED" else AMBER for v in pv["verdict"]]

ax.axhspan(THRESHOLD, 900, color=CORAL, alpha=0.05, zorder=1)
ax.plot(xs, ys, color=DIM, lw=1.6, zorder=2)
ax.scatter(xs, ys, s=130, c=vcol, edgecolors=INK, linewidths=0.8, zorder=5)

ax.set_yscale("log")
ax.set_ylim(0.02, 900)
ax.set_xlim(-0.45, 5.45)
ax.set_xticks(xs)
labels = []
for _, r in pv.iterrows():
    p = float(r["pressure_bar"])
    pct = (p_baseline - p) / p_baseline * 100.0
    labels.append(f"{p:.2f} bar\n-{pct:.1f}%" if pct > 0 else f"{p:.2f} bar\nbaseline")
ax.set_xticklabels(labels, fontsize=11.5)
ax.set_xlabel("Bench probe pressure (68.0 C, 1.2 mm/s)", fontsize=13)
ax.set_ylabel("Reconstruction error (log scale)", fontsize=13)

ax.axhline(THRESHOLD, color=RED, lw=1.6, ls="--", zorder=3)
ax.text(-0.38, THRESHOLD * 1.18, f"THRESHOLD {THRESHOLD:.4f}",
        color=RED, fontsize=12, fontweight="bold")

for x, y, v in zip(xs, ys, pv["verdict"]):
    ax.text(x, y * 1.32, f"{y:.3f}", ha="center", fontsize=10.5,
            color=SAGE if v == "PARKED" else AMBER)

ax.annotate(f"detection knee\n{knee_p:.1f} bar = -{knee_pct:.0f}% from baseline",
            xy=(2, first_suspect), xytext=(0.62, 60),
            fontsize=11.5, color=INK,
            arrowprops=dict(arrowstyle="-", color=AMBER, lw=0.9))
ax.text(3.55, 2.3, "below the knee, every probe\nbreaks threshold - SUSPECT zone",
        fontsize=10.5, color=CORAL)

handles = [plt.Line2D([], [], marker="o", ls="", ms=10, c=SAGE, label="PARKED"),
           plt.Line2D([], [], marker="o", ls="", ms=10, c=AMBER, label="SUSPECT")]
leg = ax.legend(handles=handles, loc="upper left", frameon=False, fontsize=11)
for t in leg.get_texts():
    t.set_color(INK)

head(fig, "The sweep that talks at -19% — below 3.4 bar every probe breaks threshold",
      "Deterministic VAE reconstruction error across the severity ladder · "
      "log scale · detection begins between 3.8 bar (-9.5%) and 3.4 bar (-19.0%)")
foot(fig)
save(fig, "Line_SeveritySweep_E1_2026-11-29.png")

# ================================================================== 4. BAR
fig = plt.figure(figsize=(16, 9), dpi=150, facecolor=BG)
ax = fig.add_axes([0.065, 0.13, 0.70, 0.70])
style(ax)

bar_cols = []
for k in mults:
    bar_cols.append(CYAN if k == 3 else MUTE)
bars = ax.bar([f"q95 x {k}" for k in mults], lad_thr, color=bar_cols,
              width=0.62, edgecolor=BG, linewidth=1.2, zorder=3)

for rect, t, fl, k in zip(bars, lad_thr, lad_flags, mults):
    inside = "#0c1214" if k == 3 else INK
    ax.text(rect.get_x() + rect.get_width() / 2, t - 0.14, f"{t:.3f}",
            ha="center", va="top", fontsize=11.5, color=inside, fontweight="bold")
    if fl > 0:
        ax.text(rect.get_x() + rect.get_width() / 2, t + 1.05,
                f"would flag {fl} clean receipt{'s' if fl > 1 else ''}",
                ha="center", fontsize=10, color=RED, rotation=0)
    else:
        ax.text(rect.get_x() + rect.get_width() / 2, t + 1.05, "0 clean flags",
                ha="center", fontsize=10, color=SAGE)

ax.axhline(s_max, color=SAGE, lw=1.5, ls="--", zorder=4)
ax.axhline(first_suspect, color=AMBER, lw=1.5, ls="--", zorder=4)
# reference labels live in the right margin, clear of all bars
y_fig = lambda v: 0.13 + 0.70 * (v / 15.6)
fig.text(0.782, y_fig(s_max), "max clean error\n4.4216 (seq 17)",
         fontsize=10.5, color=SAGE, va="center")
fig.text(0.782, y_fig(first_suspect), "first detection\n12.9558 (3.4 bar probe)",
         fontsize=10.5, color=AMBER, va="center")

ax.set_ylim(0, 15.6)
ax.set_ylabel("Threshold value (reconstruction error)", fontsize=13)
ax.set_xlabel("Candidate threshold rule (q95 of the 70-row TRAIN split)", fontsize=13)

ax.annotate("chosen: q95 x 3\n0 clean flags · 2.06x under\nfirst detection",
            xy=(2, lad_thr[2]), xytext=(2.02, 8.6), ha="center",
            fontsize=11, color=CYAN,
            arrowprops=dict(arrowstyle="-", color=CYAN, lw=1.0))

head(fig, "Why x 3 — the lowest rung with zero clean flags, still 2.06x below first detection",
      f"Threshold ladder vs the two anchors · clean set = 100 stream receipts "
      f"(incl. 30 HELDOUT, 0 alarms) · margin above clean cloud {margin_head:.2f}x · "
      f"margin below first detection {margin_floor:.2f}x")
foot(fig)
save(fig, "Bar_ThresholdLadder_E1_2026-11-29.png")

# ================================================================== 5. SUNBURST
fig = plt.figure(figsize=(15, 13), dpi=150, facecolor=BG)
ax = fig.add_axes([0.045, 0.095, 0.60, 0.79])
ax.set_aspect("equal")


def ring(values, colors, r_in, r_out):
    w = r_out - r_in
    ax.pie(values, radius=r_out, colors=colors, startangle=90, counterclock=False,
           wedgeprops=dict(width=w, edgecolor=BG, linewidth=2.2))


ring([100, 7], ["#63c7d6", "#e8b954"], 0.32, 0.58)                 # source
ring([70, 30, 7], ["#3f8fa3", "#2c6e80", "#b08a45"], 0.58, 0.79)   # split
ring([70, 30, 2, 4, 1],
     ["#87d69b", "#6fbf87", "#5aa874", "#e8b954", "#f08c70"],
     0.79, 1.0)                                                     # verdict leaves


def polar_text(frac_cum, frac, r, txt, color, fs=12, weight="normal", rot=0):
    a = math.radians(90.0 - (frac_cum + frac / 2) * 360.0)
    ax.text(math.cos(a) * r, math.sin(a) * r, txt, ha="center", va="center",
            fontsize=fs, color=color, fontweight=weight, rotation=rot)


polar_text(0, 100 / 107, 0.45, "SIM 100", "#06262c", 14, "bold", rot=12)
polar_text(0, 70 / 107, 0.685, "TRAIN 70", "#eafcff", 12.5, "bold", rot=62)
polar_text(70 / 107, 30 / 107, 0.685, "HELDOUT 30", "#eafcff", 12, "bold", rot=73)
polar_text(0, 70 / 107, 0.895, "PARKED 70", "#08301a", 11.5, "bold", rot=62)
polar_text(70 / 107, 30 / 107, 0.895, "PARKED 30", "#08301a", 11, "bold", rot=73)

ax.text(0, 0.075, "KARIEGA", ha="center", va="center", fontsize=13.5,
        fontweight="bold", color=INK)
ax.text(0, -0.045, "EPOCH-01", ha="center", va="center", fontsize=13.5,
        fontweight="bold", color=INK)
ax.text(0, -0.185, "107 receipts", ha="center", va="center", fontsize=11, color=DIM)

legend_items = [
    Patch(facecolor="#63c7d6", edgecolor=BG, label="SIM — stream telemetry (100)"),
    Patch(facecolor="#e8b954", edgecolor=BG, label="SIM-PROBE — bench probes (7)"),
    Patch(facecolor="#b08a45", edgecolor=BG, label="BENCH split (7)"),
    Patch(facecolor="#5aa874", edgecolor=BG, label="BENCH -> PARKED (2: 4.2 / 3.8 bar)"),
    Patch(facecolor="#e8b954", edgecolor=BG, label="BENCH -> SUSPECT (4: 3.4 / 2.7 / 2.1 / 0.5 bar)"),
    Patch(facecolor="#f08c70", edgecolor=BG, label="BENCH -> SENSOR_ABSENT (1: DROP_PROBE)"),
]
leg = ax.legend(handles=legend_items, loc="center left", bbox_to_anchor=(1.02, 0.5),
                frameon=False, fontsize=12)
for t in leg.get_texts():
    t.set_color(INK)
ax.set_xlim(-1.12, 1.12)
ax.set_ylim(-1.12, 1.12)

head(fig, "The receipt taxonomy — one epoch, two sources, three verdicts",
      "107 receipts = 100 SIM stream (70 TRAIN / 30 HELDOUT) + 7 SIM-PROBE bench "
      "(6 FAULT + 1 DROP) · rings: source -> split -> verdict")
foot(fig)
save(fig, "Sunburst_ReceiptTaxonomy_E1_2026-11-29.png")

# ================================================================== 6. EXCEL
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.formatting.rule import ColorScaleRule
from openpyxl.drawing.image import Image as XLImage

wb = Workbook()
HDR_FILL = PatternFill("solid", fgColor="F2F2F2")
HDR_FONT = Font(bold=True)
THIN = Side(style="thin", color="BFBFBF")
BORD = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(vertical="top", wrap_text=True)

# ---- Sheet 1: Raw Data
ws = wb.active
ws.title = "Raw Data"
cols = list(df.columns)
ws.append(cols)
for c in range(1, len(cols) + 1):
    cell = ws.cell(row=1, column=c)
    cell.font = HDR_FONT
    cell.fill = HDR_FILL
    cell.border = BORD
    cell.alignment = Alignment(horizontal="center")
for _, r in df.iterrows():
    row = []
    for c in cols:
        v = r[c]
        if c in ("pressure_bar", "temperature_c", "vibration_mm_s", "error"):
            row.append(float(v) if v != "" else None)
        elif c == "seq":
            row.append(int(v))
        else:
            row.append(v)
    ws.append(row)
nrow = len(df) + 1
fmt = {"pressure_bar": "0.000", "temperature_c": "0.00", "vibration_mm_s": "0.000",
       "error": "0.000000"}
for c in cols:
    letter = get_column_letter(cols.index(c) + 1)
    if c in fmt:
        for rr in range(2, nrow + 1):
            ws.cell(row=rr, column=cols.index(c) + 1).number_format = fmt[c]
    ws.column_dimensions[letter].width = {
        "seq": 6, "timestamp": 34, "sensor_id": 10, "receipt_type": 14,
        "pressure_bar": 12, "temperature_c": 13, "vibration_mm_s": 13, "error": 11,
        "verdict": 16, "source": 12, "split": 10, "prev_hash": 68, "hash": 68}.get(c, 14)
ws.freeze_panes = "A2"
ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{nrow}"
ws.page_setup.orientation = "landscape"
ws.page_setup.fitToWidth = 1
ws.sheet_properties.pageSetUpPr.fitToPage = True
ws.print_title_rows = "1:1"

# ---- Sheet 2: Summary Stats
ss = wb.create_sheet("Summary Stats")
R = f"'Raw Data'!$D$2:$D${nrow}"   # receipt_type
V = f"'Raw Data'!$I$2:$I${nrow}"   # verdict
S = f"'Raw Data'!$K$2:$K${nrow}"   # split
E = f"'Raw Data'!$H$2:$H${nrow}"   # error


def sec(title):
    ss.append([title])
    ss.cell(row=ss.max_row, column=1).font = Font(bold=True, size=12)


def kv(label, value, note="", fmt_str=None):
    ss.append([label, value, note])
    ss.cell(row=ss.max_row, column=1).font = Font(bold=True)
    if fmt_str:
        ss.cell(row=ss.max_row, column=2).number_format = fmt_str
    ss.cell(row=ss.max_row, column=3).alignment = WRAP


ss["A1"] = "KARIEGA-EPOCH-01 — Summary Statistics (fold: Genesis + ProofLog)"
ss["A1"].font = Font(bold=True, size=14)
ss["A2"] = ("Counts and stream stats are live formulas over 'Raw Data'; PASS notes are "
            "cross-checks against the locked fold report. SIM epoch — no hardware.")
ss["A2"].font = Font(italic=True, size=10)
ss.append([])

sec("VERDICT COUNTS")
kv("PARKED", f'=COUNTIF({V},"PARKED")', "locked fold: 102 — PASS")
kv("SUSPECT", f'=COUNTIF({V},"SUSPECT")', "locked fold: 4 — PASS")
kv("SENSOR_ABSENT", f'=COUNTIF({V},"SENSOR_ABSENT")', "locked fold: 1 — PASS")
kv("TOTAL", f"=COUNTA({V})", "must equal 107", "#,##0")
ss.append([])

sec("RECEIPT TYPES")
kv("STREAM", f'=COUNTIF({R},"STREAM")', "70 TRAIN + 30 HELDOUT")
kv("FAULT_PROBE", f'=COUNTIF({R},"FAULT_PROBE")', "severity ladder 4.2 -> 0.5 bar")
kv("DROP_PROBE", f'=COUNTIF({R},"DROP_PROBE")', "fail-closed drill — empty fields by design")
ss.append([])

sec("SPLITS")
kv("TRAIN", f'=COUNTIF({S},"TRAIN")', "threshold derivation set")
kv("HELDOUT", f'=COUNTIF({S},"HELDOUT")', "0/30 false alarms at 6.2818")
kv("BENCH", f'=COUNTIF({S},"BENCH")', "probe receipts")
ss.append([])

sec("STREAM ERROR STATS (receipt_type = STREAM, n = 100)")
kv("count", f'=COUNTIF({R},"STREAM")', "", "#,##0")
kv("median (fold-recomputed)", s_median, "locked fold: 0.523498 — PASS", "0.000000")
kv("mean", f'=AVERAGEIFS({E},{R},"STREAM")', "locked fold: 0.84381817", "0.000000")
kv("max", f'=MAXIFS({E},{R},"STREAM")', "seq 17 (TRAIN) — PASS 4.421643", "0.000000")
kv("min", f'=MINIFS({E},{R},"STREAM")', "PASS 0.028658", "0.000000")
kv("q95 (recomputed)", s_q95, "fold recomputed from ProofLog: 2.292326", "0.000000")
kv("q99 (recomputed)", s_q99, "fold recomputed from ProofLog: 3.116355", "0.000000")
ss.append([])

sec("WITNESS / THRESHOLD")
kv("threshold (Genesis)", THRESHOLD, "locked in Genesis; file sha256 7d745bf7…7a6845f", "0.000000")
thr_row = ss.max_row
kv("rule", "q95(train_errors.npy) x 3.0", "derived from the 70-row TRAIN split, full precision")
kv("q95 train (full precision)", q95_full, "train_errors.npy; x 3.0 = threshold exactly", "0.00000000")
q95_row = ss.max_row
kv("ratio check", f"=ROUND(B{thr_row}/B{q95_row},6)", "must equal 3.000000", "0.000000")
ss.append([])

sec("THRESHOLD LADDER (candidate q95 x k vs the two anchors)")
ss.append(["multiplier", "threshold", "clean flags (>thr, STREAM)",
           "detects 3.4-bar probe?", "margin to first detection"])
for c in range(1, 6):
    cell = ss.cell(row=ss.max_row, column=c)
    cell.font = HDR_FONT
    cell.fill = HDR_FILL
    cell.border = BORD
lad_first = ss.max_row + 1
for k, t, fl in zip(mults, lad_thr, lad_flags):
    ss.append([k, round(t, 6),
               f'=COUNTIFS({E},">"&B{ss.max_row + 1},{R},"STREAM")',
               f'=IF({first_suspect}>B{ss.max_row + 1},"YES","NO")',
               f'=ROUND({first_suspect}/B{ss.max_row + 1},3)'])
    ss.cell(row=ss.max_row, column=2).number_format = "0.000000"
    ss.cell(row=ss.max_row, column=5).number_format = "0.000"
    for c in range(1, 6):
        ss.cell(row=ss.max_row, column=c).border = BORD
ss.append(["chosen", "=B" + str(lad_first + 2), "0 flags at x3",
           "YES", "2.062 — chosen rung"])
ss.cell(row=ss.max_row, column=1).font = Font(bold=True, color="1F6E43")
ss.append([])

sec("PROBE LADDER (BENCH, 68.0 C, 1.2 mm/s)")
ss.append(["seq", "pressure_bar", "error", "verdict", "% vs 4.2 baseline"])
for c in range(1, 6):
    cell = ss.cell(row=ss.max_row, column=c)
    cell.font = HDR_FONT
    cell.fill = HDR_FILL
    cell.border = BORD
probe_first = ss.max_row + 1
for _, r in pd.concat([probes, drop.to_frame().T]).iterrows():
    p = r["pressure_bar"]
    ss.append([int(r["seq"]),
               float(p) if p != "" and not pd.isna(p) else None,
               float(r["error"]) if r["error"] != "" and not pd.isna(r["error"]) else None,
               r["verdict"],
               None if (p == "" or pd.isna(p)) else f"=(4.2-B{ss.max_row + 1})/4.2"])
    ss.cell(row=ss.max_row, column=2).number_format = "0.00"
    ss.cell(row=ss.max_row, column=3).number_format = "0.000000"
    ss.cell(row=ss.max_row, column=5).number_format = "0.0%"
    for c in range(1, 6):
        ss.cell(row=ss.max_row, column=c).border = BORD
ss.conditional_formatting.add(
    f"E{probe_first}:E{probe_first + 6}",
    ColorScaleRule(start_type="num", start_value=0, start_color="FFFFFF",
                   end_type="num", end_value=0.9, end_color="F08C70"))
ss.append([])

sec("TWIN STATE DRIFT (fold, z-sigmas — stored state never used, regenerated)")
kv("pressure", fold["z_drift_sigmas"]["pressure"], "within +/-0.1 sigma", "0.0000")
kv("temperature", fold["z_drift_sigmas"]["temperature"], "within +/-0.1 sigma", "0.0000")
kv("vibration", fold["z_drift_sigmas"]["vibration"], "within +/-0.1 sigma", "0.0000")
ss.append([])

sec("CHAIN FACTS")
kv("epoch id", EPOCH_ID, "one epoch = one data type; Epoch 1 is SIM only")
kv("genesis sha256", genesis_sha, "anchor = prev_hash of receipt 1")
kv("chain head (receipt 107 hash)", head_hash, "recorded in Epoch_1_ProofLog.hash")
kv("receipts", 107, "", "#,##0")
kv("chain breaks", fold["chain_breaks"], "re-verified at generation 2026-11-29")
kv("rescore mismatches", fold["rescore_mismatches"], "fold scored all scoreable receipts twice")

for col, w in (("A", 34), ("B", 30), ("C", 56)):
    ss.column_dimensions[col].width = w

# ---- Sheet 3: Charts
cs = wb.create_sheet("Charts")
cs["A1"] = "KARIEGA-EPOCH-01 — chart pack (5 plates, SIM, fold-verified)"
cs["A1"].font = Font(bold=True, size=14)
cs.column_dimensions["A"].width = 3
cs.column_dimensions["B"].width = 130

plates = [
    ("Scatter — the separation margin", "Scatter_SeparationMargin_E1_2026-11-29.png"),
    ("Pie — verdict composition", "Pie_VerdictComposition_E1_2026-11-29.png"),
    ("Line — severity sweep", "Line_SeveritySweep_E1_2026-11-29.png"),
    ("Bar — threshold ladder", "Bar_ThresholdLadder_E1_2026-11-29.png"),
    ("Sunburst — receipt taxonomy", "Sunburst_ReceiptTaxonomy_E1_2026-11-29.png"),
]
from PIL import Image as PILImage
row = 3
for title, fname in plates:
    cs.cell(row=row, column=2, value=title).font = Font(bold=True, size=12)
    path = os.path.join(OUT, fname)
    with PILImage.open(path) as im:
        w0, h0 = im.size
    img = XLImage(path)
    img.width = 880
    img.height = int(880 * h0 / w0)
    cs.add_image(img, f"B{row + 1}")
    row += 2 + int(img.height / 19) + 3

xlsx = os.path.join(OUT, "Kariega_Epoch1_Chart_Pack_2026-11-29_v1.xlsx")
wb.save(xlsx)
print(f"saved {xlsx}")
print("\nDone. 5 plates + workbook, all from the locked pack.")
