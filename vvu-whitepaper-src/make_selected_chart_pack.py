#!/usr/bin/env python3
"""
Kariega Epoch 1 - Selected Charts Pack (scatter, pie, line, bar, sunburst)
All data: the LOCKED 28 Nov 2026 run (canonical). No rebuild values mixed in.
Sources:
  - Epoch_1_ProofLog.csv   (107 receipts, chain head 55e249c3...5a88b2)
  - Epoch_1_Genesis.json   (threshold 6.281781... = 3 x q95 2.0939, anchor ae7670de...3abadf)
  - Study v1.3 Table 7.1   (severity sweep, locked run)
Run label discipline (study v1.3): the locked run is canonical; rebuild 6.1449
is a different lottery ticket and is not mixed into these charts.
"""

import csv
import json
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Wedge, Patch
from matplotlib.lines import Line2D
import matplotlib.ticker as mticker

# ----------------------------------------------------------------- style
BG    = "#0c1214"   # page
PANEL = "#111a1d"   # axes panel
GRID  = "#22333a"
TEXT  = "#edf3f5"
MUTED = "#94a8b0"
FOOT  = "#6b7d85"
CYAN  = "#63c7d6"   # healthy / PARKED / SIM
CYAN2 = "#3f8fa3"
CYAN3 = "#2c6e80"
AMBER = "#e8b954"   # SUSPECT / probes
AMBER2 = "#b08a45"
CORAL = "#e07a6a"   # SENSOR_ABSENT / fail-closed

plt.rcParams.update({
    "figure.facecolor": BG, "axes.facecolor": PANEL,
    "text.color": TEXT, "axes.edgecolor": GRID,
    "xtick.color": MUTED, "ytick.color": MUTED,
    "font.family": "DejaVu Sans", "axes.titlesize": 13,
})

DATE = "2026-11-29"
SRC_LOCK = ("Source: Epoch 1 ProofLog - 107 receipts, locked 28 Nov 2026 run (canonical) - "
            "chain head 55e249c3...5a88b2 - SIM / SIM-PROBE, not hardware - generated " + DATE)
SRC_SWEEP = ("Source: Sprint 1 severity sweep, locked 28 Nov 2026 run (study v1.3, Table 7.1; "
             "ProofLog seq 101-107) - threshold 6.2818 = 3 x q95 - SIM-PROBE, not hardware - generated " + DATE)
SRC_STATS = ("Source: Sprint 1 train statistics, locked 28 Nov 2026 run (canonical; rebuild 6.1449 not mixed, "
             "v1.3 run label) - SIM, not hardware - generated " + DATE)

W, H, DPI = 21.6, 12.0, 100  # base 2160x1200; >=1920x1080 after tight crop

# ----------------------------------------------------------------- data
PL = "/home/z/my-project/download/Kariega_Epoch_1_Locked/Epoch_1_ProofLog.csv"
rows = list(csv.DictReader(open(PL)))
assert len(rows) == 107

gen = json.load(open("/home/z/my-project/download/Kariega_Epoch_1_Locked/Epoch_1_Genesis.json"))
THETA = gen["witness"]["threshold"]            # 6.281781...
assert abs(THETA - 6.281781435012817) < 1e-12

# locked Sprint 1 train statistics (canonical run)
MED, MEAN, Q95, Q99, MAXE = 0.5044, 0.7899, 2.0939, 3.1681, 4.4216

# severity sweep (locked run; ProofLog seq 101-106 match digit for digit)
SWEEP = [(0, 4.2, 0.041, "NORMAL"), (10, 3.8, 3.463, "NORMAL"),
         (20, 3.4, 12.956, "SUSPECT"), (35, 2.7, 44.200, "SUSPECT"),
         (50, 2.1, 85.802, "SUSPECT"), (88, 0.5, 263.630, "SUSPECT")]

OUT = "/home/z/my-project/download/"

def head(fig, kicker, title, subtitle):
    fig.text(0.052, 0.955, kicker, fontsize=12.5, color=CYAN,
             fontweight="bold", family="DejaVu Sans")
    fig.text(0.052, 0.907, title, fontsize=27, color=TEXT, fontweight="bold")
    fig.text(0.052, 0.862, subtitle, fontsize=14.5, color=MUTED)

def foot(fig, src):
    fig.text(0.052, 0.030, src, fontsize=10.5, color=FOOT)
    fig.text(0.052, 0.012,
             "Kariega Twin V2 - Epoch 1 (KARIEGA-EPOCH-01) - locked run canonical - do not mix runs",
             fontsize=10.5, color=FOOT)

def clean(ax):
    ax.set_facecolor(PANEL)
    for s in ax.spines.values():
        s.set_color(GRID)
    ax.grid(True, color=GRID, lw=0.7, alpha=0.55)
    ax.tick_params(labelsize=12)

# ============================================================ 1. SCATTER
fig = plt.figure(figsize=(W, H), dpi=DPI)
ax = fig.add_axes([0.06, 0.12, 0.90, 0.70])
head(fig, "KARIEGA EPOCH 1 - SCATTER",
     "The Chain Walk: 107 receipts, one error field, one bar",
     "Reconstruction error per receipt across the locked hash chain - "
     "the healthy cloud hugs the floor, only the injected probes break the bar")

seqs_p, errs_p = [], []
for r in rows:
    if not r["error"]:
        continue
    seqs_p.append(int(r["seq"]))
    errs_p.append(float(r["error"]))
    v, t = r["verdict"], r["receipt_type"]
    if t == "STREAM":
        ax.plot(int(r["seq"]), float(r["error"]), "o", ms=7.5,
                color=CYAN, alpha=0.85, mec="#0c1214", mew=0.6, zorder=3)
    elif v == "SUSPECT":
        ax.plot(int(r["seq"]), float(r["error"]), "D", ms=13,
                color=AMBER, mec="#0c1214", mew=1.0, zorder=5)
    else:  # parked probes
        ax.plot(int(r["seq"]), float(r["error"]), "D", ms=11,
                color=CYAN2, mec="#0c1214", mew=1.0, zorder=4)

ax.set_yscale("log")
ax.set_ylim(0.014, 900)
ax.set_xlim(0, 108)
ax.yaxis.set_major_formatter(mticker.FormatStrFormatter("%g"))
clean(ax)
ax.set_xlabel("receipt sequence (chain order)", fontsize=13.5, color=MUTED)
ax.set_ylabel("reconstruction error  (MSE, log scale)", fontsize=13.5, color=MUTED)

ax.axhline(THETA, color=CORAL, lw=2.2, ls="--", zorder=2)
ax.text(2, THETA * 1.28, r"$\theta$ = 6.2818  (3 $\times$ q95, locked run)",
        fontsize=13.5, color=CORAL, fontweight="bold")
ax.axhspan(0.014, THETA, color=CYAN3, alpha=0.10, zorder=1)
ax.text(53, 0.0155, "PARKED zone - everything below the bar stays silent",
        fontsize=11, color=CYAN2, ha="center", va="bottom")

for s, lab, col in [(103, "12.96", AMBER), (104, "44.20", AMBER),
                    (105, "85.80", AMBER), (106, "263.63", AMBER)]:
    yv = dict((s_, e) for s_, e in zip(seqs_p, errs_p))[s]
    ax.annotate(lab, (s, yv), textcoords="offset points", xytext=(-6, 13),
                fontsize=11.5, color=col, fontweight="bold", ha="right")
ax.annotate("3.46\n(0.55 $\\theta$, bruise)", (102, 3.463), textcoords="offset points",
            xytext=(10, 12), fontsize=11, color=CYAN2, ha="left")

# the drop receipt: no error value exists - fail-closed, never invented
ax.text(0.985, 0.955,
        "seq 107 - DROP_PROBE - no reading, no error computed:\n"
        "verdict SENSOR_ABSENT (fail-closed; No-Primitives holds)",
        transform=ax.transAxes, ha="right", va="top", fontsize=12,
        color=CORAL, bbox=dict(boxstyle="round,pad=0.55", fc="#1a1416",
                               ec=CORAL, lw=1.2, alpha=0.95))

leg = [Line2D([], [], marker="o", ls="", ms=9, color=CYAN, label="STREAM - SIM telemetry (100)"),
       Line2D([], [], marker="D", ls="", ms=9, color=CYAN2, label="FAULT_PROBE - parked (2: 4.2 / 3.8 bar)"),
       Line2D([], [], marker="D", ls="", ms=10, color=AMBER, label="FAULT_PROBE - SUSPECT (4: 3.4 / 2.7 / 2.1 / 0.5 bar)"),
       Line2D([], [], color=CORAL, ls="--", lw=2.2, label=r"alarm bar $\theta$ = 6.2818")]
ax.legend(handles=leg, loc="center left", fontsize=12, frameon=True,
          facecolor="#152024", edgecolor=GRID, labelcolor=TEXT)
foot(fig, SRC_LOCK)
fig.savefig(OUT + "Scatter_ChainWalk_E1Locked_" + DATE + ".png", dpi=DPI,
            facecolor=BG, bbox_inches="tight", pad_inches=0.25)
plt.close(fig)
print("scatter done")

# ============================================================ 2. PIE
fig = plt.figure(figsize=(W, H), dpi=DPI)
ax = fig.add_axes([0.07, 0.10, 0.52, 0.70])
head(fig, "KARIEGA EPOCH 1 - PIE",
     "The Quiet Pie: what 107 receipts actually say",
     "Verdict composition of the locked chain - the machine stayed silent on 95.3% of receipts; "
     "it spoke 4 times, and every word was a probe we injected ourselves")

counts = [("PARKED", 102, CYAN), ("SUSPECT", 4, AMBER), ("SENSOR_ABSENT", 1, CORAL)]
vals = [c[1] for c in counts]
cols = [c[2] for c in counts]
wedges, _ = ax.pie(vals, colors=cols, startangle=90, counterclock=False,
                   wedgeprops=dict(width=0.42, edgecolor=BG, linewidth=3))
for wdg, (name, n, col) in zip(wedges, counts):
    ang = (wdg.theta2 + wdg.theta1) / 2.0
    import math
    x = 0.79 * math.cos(math.radians(ang))
    y = 0.79 * math.sin(math.radians(ang))
    if n >= 10:
        ax.text(x, y, f"{n}", ha="center", va="center", fontsize=25,
                color="#0c1214", fontweight="bold")
ax.text(0, 0.10, "107", ha="center", fontsize=44, color=TEXT, fontweight="bold")
ax.text(0, -0.16, "receipts", ha="center", fontsize=16, color=MUTED)
ax.text(0, -0.32, "0 chain breaks", ha="center", fontsize=12.5, color=CYAN)
ax.set_aspect("equal")

ax2 = fig.add_axes([0.62, 0.16, 0.35, 0.60])
ax2.axis("off")
info = [
    ("PARKED", "102", "95.3%", CYAN,
     "100 SIM stream receipts + 2 parked probes\n(4.2 bar baseline, 3.8 bar bruise)\nHeld-out false alarms: 0 of 30"),
    ("SUSPECT", "4", "3.7%", AMBER,
     "Only the injected severity probes:\n3.4 bar (-20%), 2.7 (-35%), 2.1 (-50%), 0.5 (-88%)\nAll SIM-PROBE - synthetic, labelled"),
    ("SENSOR_ABSENT", "1", "0.9%", CORAL,
     "DROP_PROBE, seq 107: channels empty.\nNo error, no invention - fail-closed."),
]
y = 0.94
for name, n, pct, col, note in info:
    ax2.text(0.0, y, name, fontsize=16, color=col, fontweight="bold",
             transform=ax2.transAxes, va="top")
    ax2.text(0.42, y, f"{n}  ({pct})", fontsize=16, color=TEXT,
             transform=ax2.transAxes, va="top", fontweight="bold")
    ax2.text(0.0, y - 0.075, note, fontsize=11.5, color=MUTED,
             transform=ax2.transAxes, va="top", linespacing=1.45)
    y -= 0.30
ax2.text(0.0, 0.02, "16 of 16 independent verification checks passed\non the locked pack (verify_epoch_1.py)",
         fontsize=11.5, color=CYAN2, transform=ax2.transAxes, va="bottom", linespacing=1.5)
foot(fig, SRC_LOCK)
fig.savefig(OUT + "Pie_VerdictComposition_E1Locked_" + DATE + ".png", dpi=DPI,
            facecolor=BG, bbox_inches="tight", pad_inches=0.25)
plt.close(fig)
print("pie done")

# ============================================================ 3. LINE
fig = plt.figure(figsize=(W, H), dpi=DPI)
ax = fig.add_axes([0.07, 0.12, 0.88, 0.70])
head(fig, "KARIEGA EPOCH 1 - LINE",
     "The Sweep That Talks: error climbs six thousand fold, the bar sits where discretion sits",
     "Severity sweep of the locked run - pressure stepped down from the 4.2 bar baseline; "
     "the alarm fires between a 10% bruise and a 20% cut, and never sleeps through a burst")

xs = [p[0] for p in SWEEP]
ys = [p[2] for p in SWEEP]
ax.plot(xs, ys, "-", color=CYAN, lw=3, zorder=3, alpha=0.9)
for x, bar_, e, flag in SWEEP:
    col = CYAN if flag == "NORMAL" else AMBER
    ax.plot(x, e, "o", ms=15, color=col, mec="#0c1214", mew=1.5, zorder=5)

ax.set_yscale("log")
ax.set_ylim(0.02, 1200)
ax.set_xlim(-3, 95)
ax.yaxis.set_major_formatter(mticker.FormatStrFormatter("%g"))
clean(ax)
ax.set_xlabel("simulated pressure loss from 4.2 bar baseline  (%)", fontsize=13.5, color=MUTED)
ax.set_ylabel("reconstruction error  (MSE, log scale)", fontsize=13.5, color=MUTED)

ax.axhline(THETA, color=CORAL, lw=2.2, ls="--", zorder=2)
ax.text(91, THETA * 1.35, r"$\theta$ = 6.2818", fontsize=14, color=CORAL,
        fontweight="bold", ha="right")
ax.axvspan(10, 20, color=AMBER, alpha=0.10, zorder=1)
ax.text(32, 0.025, "the machine's discretion:\nfires above -20%, holds below -10%",
        fontsize=11.5, color=AMBER2, ha="center", va="bottom", linespacing=1.4)

lab = ["0.04\n4.2 bar - NORMAL", "3.46\n3.8 bar - NORMAL", "12.96\n3.4 bar - SUSPECT",
       "44.20\n2.7 bar - SUSPECT", "85.80\n2.1 bar - SUSPECT", "263.63\n0.5 bar - SUSPECT"]
offs = [(14, 10), (16, -40), (-10, 14), (-12, 12), (-14, 10), (-175, 30)]
for (x, bar_, e, flag), l, (dx, dy) in zip(SWEEP, lab, offs):
    col = CYAN2 if flag == "NORMAL" else AMBER
    ax.annotate(l, (x, e), textcoords="offset points", xytext=(dx, dy),
                fontsize=11.5, color=col, fontweight="bold", linespacing=1.35)

leg = [Line2D([], [], marker="o", ls="-", color=CYAN, lw=3, ms=12,
              label="sweep trajectory (locked run, ProofLog seq 101-106)"),
       Line2D([], [], color=CORAL, ls="--", lw=2.2,
              label=r"alarm bar $\theta$ = 6.2818 = 3 $\times$ q95 (train only)"),
       Patch(facecolor=AMBER, alpha=0.25, label="crossing zone: between -10% and -20% loss")]
ax.legend(handles=leg, loc="upper left", fontsize=12.5, frameon=True,
          facecolor="#152024", edgecolor=GRID, labelcolor=TEXT)
foot(fig, SRC_SWEEP)
fig.savefig(OUT + "Line_SeveritySweep_E1Locked_" + DATE + ".png", dpi=DPI,
            facecolor=BG, bbox_inches="tight", pad_inches=0.25)
plt.close(fig)
print("line done")

# ============================================================ 4. BAR
fig = plt.figure(figsize=(W, H), dpi=DPI)
ax = fig.add_axes([0.08, 0.12, 0.86, 0.70])
head(fig, "KARIEGA EPOCH 1 - BAR",
     "The Ladder and the Bar: the healthy pipe calibrates its own alarm",
     "Locked-run training-error statistics against the alarm bar - "
     "even the worst training error (4.4216) never reaches the bar (6.2818); no test data touched the rule")

stats = [("median", MED), ("mean", MEAN), ("q95", Q95), ("q99", Q99), ("max", MAXE)]
labels = [s[0] for s in stats] + [r"$\theta$ = 3$\times$q95"]
vals_b = [s[1] for s in stats] + [THETA]
cols_b = [CYAN3, CYAN2, CYAN, AMBER2, AMBER, CORAL]

bars = ax.bar(range(len(vals_b)), vals_b, width=0.62, color=cols_b,
              edgecolor=BG, lw=2, zorder=3)
ax.set_xticks(range(len(vals_b)))
ax.set_xticklabels(labels, fontsize=14)
ax.set_ylim(0, 7.4)
clean(ax)
ax.set_ylabel("error  (MSE)", fontsize=13.5, color=MUTED)
ax.set_xlabel("training-error statistics (70-row train split, locked run) and the alarm bar",
              fontsize=13.5, color=MUTED)

for i, v in enumerate(vals_b):
    ax.text(i, v + 0.14, f"{v:.4f}", ha="center", fontsize=14.5,
            color=TEXT, fontweight="bold")

ax.axhline(THETA, color=CORAL, lw=2.2, ls="--", zorder=2, alpha=0.85)
ax.annotate("", xy=(2, Q95), xytext=(2, THETA),
            arrowprops=dict(arrowstyle="<->", color=MUTED, lw=1.6))
ax.text(2.18, (Q95 + THETA) / 2, "x 3", fontsize=15, color=MUTED, va="center")

ax.text(3.5, 5.5, "margin of safety: max train error 4.4216\nnever reaches the bar 6.2818  (0.70 $\\theta$)",
        fontsize=12, color=MUTED, ha="center", va="center", linespacing=1.5)

ax.text(0.02, 0.95,
        "v1.3 run label: all figures from the locked 28 Nov 2026 run.\n"
        "Re-training the same spec gives 6.1449 (different weight lottery) -\n"
        "nearby, honest, and NOT mixed into this chart. The locked run is canonical.",
        transform=ax.transAxes, ha="left", va="top", fontsize=12, color=CYAN2,
        bbox=dict(boxstyle="round,pad=0.55", fc="#12202a", ec=CYAN3, lw=1.1, alpha=0.95))

foot(fig, SRC_STATS)
fig.savefig(OUT + "Bar_ThresholdLadder_E1Locked_" + DATE + ".png", dpi=DPI,
            facecolor=BG, bbox_inches="tight", pad_inches=0.25)
plt.close(fig)
print("bar done")

# ============================================================ 5. SUNBURST
fig = plt.figure(figsize=(W, H), dpi=DPI)
ax = fig.add_axes([0.04, 0.06, 0.56, 0.76])
head(fig, "KARIEGA EPOCH 1 - SUNBURST",
     "Receipt Taxonomy: every one of the 107 carries a provenance label",
     "Inner ring: provenance - middle: receipt type - outer: verdict - "
     "nothing enters the chain unlabelled; SIM is never presented as hardware")

# leaves in chain order: (count, ring2-color, ring3-color, label)
leaves = [
    (100, CYAN2, CYAN),      # SIM / STREAM / PARKED
    (2,   AMBER2, CYAN2),    # SIM-PROBE / FAULT_PROBE / PARKED
    (4,   AMBER2, AMBER),    # SIM-PROBE / FAULT_PROBE / SUSPECT
    (1,   CORAL, CORAL),     # SIM-PROBE / DROP_PROBE / SENSOR_ABSENT
]
TOTAL = sum(l[0] for l in leaves)
import math
start = 90.0  # degrees, clockwise

def frac(n):
    return 360.0 * n / TOTAL

# ring 1: source  (r 0.16-0.34)
r1 = [("SIM", 100, CYAN3), ("SIM-PROBE", 7, AMBER2)]
a = start
for name, n, col in r1:
    span = frac(n)
    ax.add_patch(Wedge((0, 0), 0.34, a - span, a, width=0.18,
                       facecolor=col, edgecolor=BG, lw=3))
    mid = a - span / 2
    if n >= 10:
        ax.text(0.25 * math.cos(math.radians(mid)), 0.25 * math.sin(math.radians(mid)),
                f"{name}\n{n}", ha="center", va="center", fontsize=13.5,
                color=TEXT, fontweight="bold", linespacing=1.3)
    a -= span

# ring 2: receipt type  (r 0.34-0.55)
r2 = [("STREAM", 100, CYAN2, 0), ("FAULT_PROBE", 6, AMBER2, 1), ("DROP_PROBE", 1, CORAL, 3)]
a = start
for name, n, col, leaf_end in r2:
    span = frac(n)
    ax.add_patch(Wedge((0, 0), 0.55, a - span, a, width=0.21,
                       facecolor=col, edgecolor=BG, lw=3))
    mid = a - span / 2
    if n >= 5:
        ax.text(0.445 * math.cos(math.radians(mid)), 0.445 * math.sin(math.radians(mid)),
                f"{name}  {n}", ha="center", va="center", fontsize=12.5,
                color=TEXT, fontweight="bold")
    else:
        ax.annotate("DROP_PROBE 1", xy=(0.445 * math.cos(math.radians(mid)),
                    0.445 * math.sin(math.radians(mid))),
                    xytext=(0.62, 0.30), fontsize=11.5, color=CORAL,
                    arrowprops=dict(arrowstyle="-", color=CORAL, lw=1.1))
    a -= span

# ring 3: verdict  (r 0.55-0.80)
a = start
for n, _, col in leaves:
    span = frac(n)
    ax.add_patch(Wedge((0, 0), 0.80, a - span, a, width=0.25,
                       facecolor=col, edgecolor=BG, lw=3))
    mid = a - span / 2
    if n >= 4:
        ax.text(0.675 * math.cos(math.radians(mid)), 0.675 * math.sin(math.radians(mid)),
                f"{n}", ha="center", va="center", fontsize=13.5,
                color="#0c1214" if col in (CYAN, AMBER) else TEXT, fontweight="bold")
    a -= span

ax.text(0, 0.03, "107", ha="center", fontsize=30, color=TEXT, fontweight="bold")
ax.text(0, -0.10, "receipts", ha="center", fontsize=13, color=MUTED)
ax.set_xlim(-0.95, 0.95)
ax.set_ylim(-0.95, 0.95)
ax.set_aspect("equal")
ax.axis("off")

# right panel: ring legend + rules
ax2 = fig.add_axes([0.63, 0.14, 0.34, 0.62])
ax2.axis("off")
ax2.text(0.0, 1.00, "How to read it", fontsize=17, color=TEXT,
         fontweight="bold", transform=ax2.transAxes, va="top")
rows_l = [
    ("Inner - provenance", [("SIM  100", CYAN3), ("SIM-PROBE  7", AMBER2)]),
    ("Middle - receipt type", [("STREAM  100", CYAN2), ("FAULT_PROBE  6", AMBER2),
                               ("DROP_PROBE  1", CORAL)]),
    ("Outer - verdict", [("PARKED  102", CYAN), ("SUSPECT  4", AMBER),
                         ("SENSOR_ABSENT  1", CORAL)]),
]
y = 0.885
for ring, items in rows_l:
    ax2.text(0.0, y, ring, fontsize=13, color=CYAN, transform=ax2.transAxes,
             va="top", fontweight="bold")
    y -= 0.062
    for name, col in items:
        ax2.plot([0.014], [y + 0.010], marker="s", ms=11, color=col,
                 transform=ax2.transAxes, clip_on=False, ls="")
        ax2.text(0.045, y, name, fontsize=12.5, color=TEXT,
                 transform=ax2.transAxes, va="top")
        y -= 0.055
    y -= 0.028
ax2.text(0.0, y - 0.01,
         "Chain rules, held by the lock:\n"
         "- every receipt carries a provenance label (SIM / SIM-PROBE)\n"
         "- FAIL is a forbidden verdict for a machine to emit\n"
         "- drop probe fails closed: SENSOR_ABSENT, never invented\n"
         "- 107 links, 0 breaks, head 55e249c3...5a88b2",
         fontsize=11.5, color=MUTED, transform=ax2.transAxes, va="top",
         linespacing=1.65)
foot(fig, SRC_LOCK)
fig.savefig(OUT + "Sunburst_ReceiptTaxonomy_E1Locked_" + DATE + ".png", dpi=DPI,
            facecolor=BG, bbox_inches="tight", pad_inches=0.25)
plt.close(fig)
print("sunburst done")
print("ALL FIVE CHARTS DONE")
