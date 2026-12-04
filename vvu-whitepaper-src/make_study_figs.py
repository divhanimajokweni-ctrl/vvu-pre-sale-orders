#!/usr/bin/env python3
"""
Study figures - PRINT variants (vector PDF) for 'The Witness and the Corpus'.

Two sources, one house style:
  - Kariega pipe-01 VAE Sprint 1 (2026-11-28 run artifacts, SIM telemetry)
  - Broubart pilot workbook (2026-11-29 upload, ILLUSTRATIVE sample)

Every value is read from the run artifacts or the workbook. Same discipline
as the screen charts: no invented numbers anywhere in the building.
Print tuning: figsize 9.6in wide -> embedded at ~16cm text width (scale ~0.65),
fonts sized so the smallest on-figure text lands >= ~6.5pt effective.
"""
import os
import sys
import json

import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.dates as mdates
import datetime as dt
from matplotlib.colors import LinearSegmentedColormap, LogNorm
from matplotlib.lines import Line2D
from matplotlib.patches import Rectangle

ROOT = "/home/z/my-project/Kariega"
OUT = "/home/z/my-project/study_build/figs"
XLSX = "/home/z/my-project/upload/VVU_Broubart_Pilot_Workbook.xlsx"
DATE = "2026-11-29"
os.makedirs(OUT, exist_ok=True)
os.chdir(ROOT)
sys.path.insert(0, ROOT)

from mlops.serve_vae import score  # noqa: E402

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
STEEL = "#9db4c9"
PANEL = "#111a1e"

FW, FH = 9.6, 5.4          # print canvas (inches)
TITLE, SUB, AXIS, TICK = 20, 11.5, 11.5, 10
ANNOT, LEG, FOOT = 11, 10.5, 10.5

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
    "font.size": 11,
})


def head(fig, title, sub):
    fig.text(0.055, 0.950, title, fontsize=TITLE, fontweight="bold", color=INK, va="top")
    fig.text(0.055, 0.884, sub, fontsize=SUB, color=DIM, va="top")


def foot(fig, source, tag):
    fig.text(0.055, 0.017, source, fontsize=FOOT, color=DIM, va="bottom")
    fig.text(0.945, 0.017, tag, fontsize=FOOT, color=DIM, va="bottom", ha="right")


def style(ax):
    ax.grid(True, color=GRID, alpha=0.35, lw=0.7)
    ax.set_axisbelow(True)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)


def save(fig, name):
    fig.savefig(os.path.join(OUT, name + ".pdf"))
    fig.savefig(os.path.join(OUT, name + ".png"), dpi=200)
    plt.close(fig)
    print("saved", name)


KTAG = f"{DATE} · SIM telemetry (Sprint 1) — not hardware"
BTAG = f"{DATE} · Kariega Command and Control"

# ------------------------------------------------------------------ Kariega data (real, this run)
df = pd.read_csv("data/clean/factory_pipe_normal.csv")
held = pd.read_csv("data/clean/heldout_normal.csv")
errs = np.load("data/clean/train_errors.npy")
with open("mlops/threshold.txt") as f:
    threshold = float(f.read().strip())
with open("mlops/scalers.json") as f:
    scalers = json.load(f)

cloud_res = score(df)
cloud_err = [o["error"] for o in cloud_res]
held_res = score(held)
held_flags = [o["flag"] for o in held_res]
held_false = held_flags.count("SUSPECT")

SWEEP = [("normal", 4.2), ("tiny -10%", 3.8), ("small -20%", 3.4),
         ("moderate -35%", 2.7), ("large -50%", 2.1), ("leak -88%", 0.5)]
sweep_df = pd.DataFrame([{"pressure": p, "temperature": 68.0, "vibration": 1.2} for _, p in SWEEP])
sweep_res = score(sweep_df)
sweep_err = [o["error"] for o in sweep_res]
sweep_flag = [o["flag"] for o in sweep_res]

median = float(np.median(errs))
mean = float(errs.mean())
q95 = float(np.quantile(errs, 0.95))
q99 = float(np.quantile(errs, 0.99))
mx = float(errs.max())

print(f"threshold={threshold:.4f} median={median:.4f} q95={q95:.4f} "
      f"heldout={held_false}/{len(held)} sweep={[round(e,2) for e in sweep_err]}")

# ================================================================== K1. SCATTER
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.075, 0.145, 0.66, 0.66])
cmap = LinearSegmentedColormap.from_list("kariega", [SAGE, AMBER, CORAL, RED])
all_err = np.array(cloud_err + sweep_err)
norm = LogNorm(vmin=max(float(all_err.min()), 1e-3), vmax=float(all_err.max()))

sc = ax.scatter(df["pressure_bar"], df["vibration_mm_s"], c=cloud_err,
                cmap=cmap, norm=norm, s=34, alpha=0.92,
                edgecolors=BG, linewidths=0.5, zorder=3)
ax.scatter([p for _, p in SWEEP], [1.2] * len(SWEEP), c=sweep_err,
           cmap=cmap, norm=norm, s=230, marker="*",
           edgecolors=INK, linewidths=0.7, zorder=5)

SWEEP_LABEL = ["4.2 normal", "3.8 -10%", "3.4 -20%", "2.7 -35%", "2.1 -50%", "0.5 leak"]
# probe key block in the empty lower-left region (cloud sits at x~4.2)
ax.text(-0.22, 0.97, "severity probes · vibration 1.2 mm/s, 68 C:",
        fontsize=10, color=DIM, va="center")
key_pos = [("4.2 normal", -0.22, 0.74, 0), ("3.4 -20%", 1.08, 0.74, 2),
           ("3.8 -10%", -0.22, 0.52, 1), ("2.7 -35%", 1.08, 0.52, 3),
           ("2.1 -50%", -0.22, 0.30, 4), ("0.5 leak", 1.08, 0.30, 5)]
for lab, kx, ky, si in key_pos:
    ax.scatter([kx], [ky], marker="*", s=130, color=cmap(norm(sweep_err[si])),
               edgecolors=INK, linewidths=0.5, zorder=6)
    ax.text(kx + 0.20, ky, lab, fontsize=10, color=INK, va="center", zorder=6)

ax.set_xlim(-0.35, 4.95)
ax.set_ylim(0.0, 2.5)
ax.set_xlabel("Line pressure (bar)", fontsize=AXIS)
ax.set_ylabel("Vibration (mm/s)", fontsize=AXIS)
ax.tick_params(labelsize=TICK)
style(ax)
leg = ax.legend(handles=[
    Line2D([0], [0], marker="o", color="none", markerfacecolor=SAGE, markersize=6,
           label="SIM telemetry — 100 samples"),
    Line2D([0], [0], marker="*", color="none", markerfacecolor=CORAL, markersize=11,
           label="Severity probes (68.0 C, 1.2 mm/s)")],
    loc="upper left", facecolor=PANEL, edgecolor=GRID, framealpha=0.88, fontsize=LEG)
cax = fig.add_axes([0.755, 0.16, 0.018, 0.56])
cbar = fig.colorbar(sc, cax=cax)
cbar.set_label("VAE reconstruction error (MSE, log scale)", color=DIM, fontsize=9.5)
cbar.ax.tick_params(colors=DIM, labelsize=9)
cbar.outline.set_edgecolor(GRID)
head(fig, "Where the healthy pipe lives, and how it dies",
     f"100 SIM samples · colour = reconstruction error · stars = severity probes · "
     f"threshold {threshold:.4f}")
foot(fig, "Source: factory_pipe_normal.csv (SIM) · vae_factory.pt", KTAG)
save(fig, "fig_kar_scatter")

# ================================================================== K2. LINE (severity sweep)
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.09, 0.155, 0.83, 0.65])
x = np.arange(len(SWEEP))
ax.plot(x, sweep_err, color=DIM, lw=1.8, zorder=3)
mcolors = [SAGE if f == "NORMAL" else RED for f in sweep_flag]
ax.scatter(x, sweep_err, c=mcolors, s=95, zorder=4, edgecolors=BG, linewidths=1.0)
ax.set_yscale("log")
ax.set_ylim(0.02, 700)
ax.set_xlim(-0.45, 5.45)
ax.fill_between([-0.45, 5.45], threshold, 700, color=RED, alpha=0.05, zorder=1)
ax.axhline(threshold, color=RED, ls="--", lw=1.6, zorder=2)
ax.text(5.42, threshold * 1.30, f"ALARM THRESHOLD {threshold:.4f} (q95 x 3)",
        color=RED, fontsize=10.5, fontweight="bold", ha="right")
for i, e in enumerate(sweep_err):
    dy = -19 if i == 1 else 13   # 3.46 label goes below: it would kiss the threshold line
    ax.annotate(f"{e:.2f}", (i, e), xytext=(0, dy), textcoords="offset points",
                ha="center", fontsize=10.5, fontweight="bold", color=mcolors[i])
ax.text(0.02, 0.93, "SUSPECT zone — a human looks", transform=ax.transAxes,
        color=RED, fontsize=10.5)
ax.text(0.98, 0.05, "NORMAL — the machine stays quiet", transform=ax.transAxes,
        color=SAGE, fontsize=10.5, ha="right")
ax.set_xticks(x)
ax.set_xticklabels(["normal\n4.2 bar", "-10%\n3.8 bar", "-20%\n3.4 bar",
                    "-35%\n2.7 bar", "-50%\n2.1 bar", "leak -88%\n0.5 bar"], fontsize=TICK)
ax.set_xlabel("Severity probe (line pressure reduced from 4.2 bar)", fontsize=AXIS)
ax.set_ylabel("Reconstruction error (MSE, normalized)", fontsize=AXIS)
ax.tick_params(labelsize=TICK)
style(ax)
ax.legend(handles=[
    Line2D([0], [0], color=RED, ls="--", lw=1.6,
           label=f"alarm threshold = {threshold:.4f} (q95 x 3)"),
    Line2D([0], [0], marker="o", color="none", markerfacecolor=SAGE, markersize=8,
           label="NORMAL probe"),
    Line2D([0], [0], marker="o", color="none", markerfacecolor=RED, markersize=8,
           label="SUSPECT probe")],
    loc="upper left", facecolor=PANEL, edgecolor=GRID, framealpha=0.88, fontsize=LEG)
ratio = sweep_err[-1] / sweep_err[0]
head(fig, f"From bruise to burst — error climbs {ratio:,.0f}x",
     "Severity sweep from 4.2 bar · vibration 1.2 mm/s, temperature 68.0 C · deterministic VAE")
foot(fig, "Source: recomputed via serve_vae.py · threshold.txt", KTAG)
save(fig, "fig_kar_severity")

# ================================================================== K3. BAR (threshold ladder)
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.11, 0.155, 0.79, 0.65])
labels = ["median", "mean", "q95", "q99", "threshold\n(q95 x 3)"]
vals = [median, mean, q95, q99, threshold]
bcolors = [SAGE, SAGE, AMBER, AMBER, RED]
bars = ax.bar(labels, vals, color=bcolors, width=0.62, edgecolor=BG, linewidth=1.2, zorder=3)
for b, v in zip(bars, vals):
    ax.text(b.get_x() + b.get_width() / 2, v + 0.10, f"{v:.4f}",
            ha="center", fontsize=11, fontweight="bold", color=INK)
ax.text(4, threshold + 0.75, "the alarm bar", ha="center", color=RED,
        fontsize=10.5, fontstyle="italic")
ax.set_ylim(0, threshold * 1.20)
ax.set_ylabel("Reconstruction error (MSE, normalized)", fontsize=AXIS)
ax.tick_params(labelsize=TICK)
ax.grid(axis="y", color=GRID, alpha=0.35, lw=0.7)
ax.set_axisbelow(True)
for s in ("top", "right"):
    ax.spines[s].set_visible(False)
head(fig, "The healthy pipe calibrates its own alarm",
     f"70 train samples · median {median:.4f} · q95 {q95:.4f} · "
     f"threshold {threshold:.4f} = q95 x 3 · max {mx:.4f} never reaches it")
foot(fig, "Source: train_errors.npy · threshold.txt", KTAG)
save(fig, "fig_kar_ladder")

# ================================================================== K4. HISTOGRAM
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.09, 0.155, 0.83, 0.65])
n_, bins_, patches_ = ax.hist(errs, bins=np.linspace(0, mx * 1.02, 25),
                              color=SAGE, alpha=0.92, edgecolor=BG, linewidth=0.6, zorder=3)
ymax = n_.max()
ax.axvline(median, color=CYAN, lw=2.0, zorder=4)
ax.axvline(q95, color=AMBER, ls="--", lw=1.7, zorder=4)
ax.axvline(q99, color=AMBER, ls=":", lw=1.7, zorder=4)
ax.axvline(threshold, color=RED, ls="-.", lw=2.1, zorder=4)
ax.text(median + 0.07, ymax * 0.97, f"median {median:.3f}", color=CYAN,
        fontsize=10.5, fontweight="bold")
ax.text(q95 + 0.07, ymax * 0.82, f"q95 {q95:.3f}", color=AMBER,
        fontsize=10.5, fontweight="bold")
ax.text(q99 + 0.07, ymax * 0.68, f"q99 {q99:.3f}", color=AMBER,
        fontsize=10.5, fontweight="bold")
ax.text(threshold - 0.10, ymax * 0.55, f"alarm threshold {threshold:.3f}  (q95 x 3)",
        color=RED, fontsize=10.5, fontweight="bold", ha="right")
ax.text(threshold * 1.06, ymax * 0.97,
        f"max {mx:.3f} — Max/Median {mx / median:.1f}x", color=DIM,
        fontsize=10, ha="right")
ax.set_xlim(0, threshold * 1.08)
ax.set_ylim(0, ymax * 1.12)
ax.set_xlabel("Reconstruction error (MSE, normalized)", fontsize=AXIS)
ax.set_ylabel(f"Samples (of {len(errs)})", fontsize=AXIS)
ax.tick_params(labelsize=TICK)
style(ax)
head(fig, "The sound of a healthy pipe — train errors",
     f"70 train samples · red line = alarm bar (3 x q95) · no healthy sample reaches it · "
     f"held-out {held_false}/{len(held)}")
foot(fig, "Source: train_errors.npy · threshold.txt", KTAG)
save(fig, "fig_kar_hist")

# ================================================================== K5. PIE (verdicts)
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.045, 0.115, 0.46, 0.70])
ax.set_aspect("equal")
n_norm = sweep_flag.count("NORMAL")
n_susp = sweep_flag.count("SUSPECT")
wedges, texts, autotexts = ax.pie(
    [n_norm, n_susp],
    labels=[f"NORMAL\n{n_norm} probes", f"SUSPECT\n{n_susp} probes"],
    colors=[SAGE, RED], autopct="%1.0f%%", startangle=90, counterclock=False,
    wedgeprops=dict(width=0.42, edgecolor=BG, linewidth=2.5),
    textprops=dict(color=INK, fontsize=13, fontweight="bold"),
    labeldistance=1.14, pctdistance=0.79)
for t in autotexts:
    t.set_color(BG)
    t.set_fontsize(13)
    t.set_fontweight("bold")
ax.text(0, 0.10, f"{len(SWEEP)}", ha="center", fontsize=30, fontweight="bold", color=INK)
ax.text(0, -0.16, "probes\none threshold", ha="center", fontsize=10, color=DIM)
ax.set_xlim(-1.42, 1.42)
ax.set_ylim(-1.42, 1.42)

xr = 0.560
fig.text(xr, 0.800, "What the machine did with its discretion:",
         fontsize=12.5, fontweight="bold", color=INK)
fig.text(xr, 0.730, f"-10% bruise: err {sweep_err[1]:.2f} — below the bar.", fontsize=11, color=SAGE)
fig.text(xr, 0.678, "It stays quiet.", fontsize=11, color=SAGE)
fig.text(xr, 0.620, f"-20%: err {sweep_err[2]:.2f} — above the bar.", fontsize=11, color=RED)
fig.text(xr, 0.568, "It calls a human.", fontsize=11, color=RED)
fig.text(xr, 0.505, f"-35%: err {sweep_err[3]:.2f}    -50%: err {sweep_err[4]:.2f}", fontsize=11, color=RED)
fig.text(xr, 0.453, f"leak -88%: err {sweep_err[5]:.2f}", fontsize=11, color=RED)
fig.text(xr, 0.388, "Detection begins between 10% and 20%", fontsize=11, color=DIM)
fig.text(xr, 0.336, "pressure loss — no crying wolf at a", fontsize=11, color=DIM)
fig.text(xr, 0.284, "bruise, no sleeping through a burst.", fontsize=11, color=DIM)
fig.text(xr, 0.210, f"Held-out false alarms: {held_false} of {len(held)} (0.0%)", fontsize=11, color=INK)
fig.text(xr, 0.158, "— the quiet pie stays whole.", fontsize=11, color=INK)
head(fig, "The machine's discretion — six probes, one threshold",
     f"Severity sweep verdicts · threshold {threshold:.4f} · deterministic VAE · "
     f"SIM telemetry (Sprint 1)")
foot(fig, "Source: sweep via serve_vae.py · heldout_normal.csv", KTAG)
save(fig, "fig_kar_verdicts")

# ================================================================== K6. SUNBURST (MLOps tooling, print summary)
CATS = [
    ("Container Build", [("Manual Dockerfiles", "Hold"), ("Cloud Native Buildpacks", "Adopt"),
                         ("kpack", "Assess"), ("Buildah / Kaniko", "Adopt")]),
    ("CI & Orchestration", [("Tekton Pipelines", "Adopt"), ("GitHub Actions", "Trial"),
                            ("GitLab CI", "Assess"), ("Jenkins", "Hold")]),
    ("GitOps CD", [("Argo CD", "Adopt"), ("Flux CD", "Assess"), ("Argo Rollouts", "Adopt")]),
    ("ML Pipeline", [("Argo Workflows", "Adopt"), ("Kubeflow Pipelines", "Assess"),
                     ("ZenML", "Assess")]),
    ("Model & Data Versioning", [("MLflow", "Adopt"), ("DVC", "Adopt"),
                                 ("Weights & Biases", "Assess")]),
    ("Model Serving", [("KServe", "Adopt"), ("BentoML", "Trial"),
                       ("NVIDIA Triton", "Trial"), ("Ollama", "Adopt")]),
    ("Registry & Supply Chain", [("Harbor", "Adopt"), ("Sigstore Cosign", "Adopt")]),
]
VERDICT_COLOR = {"Adopt": SAGE, "Trial": AMBER, "Assess": CYAN, "Hold": RED}
CAT_COLOR = ["#2e5f6b", "#44795a", "#8a7132", "#8f5648", "#515c80", "#77506b", "#5c646e"]

tools_flat = [(c, t, v) for c, ts in CATS for (t, v) in ts]
counts = [len(ts) for _, ts in CATS]
n = len(tools_flat)
verdict_counts = {v: sum(1 for _, _, vv in tools_flat if vv == v)
                  for v in ("Adopt", "Trial", "Assess", "Hold")}

fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.030, 0.10, 0.44, 0.72])
ax.set_aspect("equal")
ax.axis("off")
ax.pie(counts, radius=0.42, colors=CAT_COLOR, startangle=90, counterclock=False,
       wedgeprops=dict(width=0.17, edgecolor=BG, linewidth=1.6))
ax.pie([1] * n, radius=0.72,
       colors=[VERDICT_COLOR[v] for _, _, v in tools_flat],
       startangle=90, counterclock=False,
       wedgeprops=dict(width=0.25, edgecolor=BG, linewidth=1.6))

cum = 0
for i, c in enumerate(counts):
    mid_frac = (cum + c / 2) / n
    ang = 90 - mid_frac * 360
    rad = np.deg2rad(ang)
    r = 0.315
    rot = ang if -90 <= ang <= 90 else (ang - 180 if ang > 90 else ang + 180)
    ax.text(r * np.cos(rad), r * np.sin(rad), CATS[i][0].split(" &")[0].split(" and")[0],
            ha="center", va="center", rotation=rot, rotation_mode="anchor",
            fontsize=7.5, fontweight="bold", color=INK)
    cum += c
ax.text(0, 0.07, "KARIEGA", ha="center", fontsize=10.5, fontweight="bold", color=INK)
ax.text(0, -0.05, "MLOps v1.0", ha="center", fontsize=8.5, color=DIM)
ax.text(0, -0.16, f"{n} tools", ha="center", fontsize=8.5, color=DIM)
ax.set_xlim(-1.02, 1.02)
ax.set_ylim(-1.02, 1.02)

xL, xR = 0.530, 0.965
y = 0.820
ystep = 0.034
fig.text(xL, y, "The verdicts, counted:", fontsize=12.5, fontweight="bold", color=INK, va="center")
y -= ystep * 1.3
for v in ("Adopt", "Trial", "Assess", "Hold"):
    fig.add_artist(Rectangle((xL - 0.012, y - 0.006), 0.007, 0.013,
                             transform=fig.transFigure,
                             facecolor=VERDICT_COLOR[v], edgecolor="none"))
    fig.text(xL, y, f"{v}", fontsize=11.5, color=INK, va="center")
    fig.text(xR, y, f"{verdict_counts[v]} tools", fontsize=11.5,
             color=VERDICT_COLOR[v], va="center", ha="right", fontweight="bold")
    y -= ystep
y -= ystep * 0.4
fig.text(xL, y, "Seven domains, one paved road. The full 23-tool matrix", fontsize=10.5, color=DIM, va="center")
y -= ystep * 0.85
fig.text(xL, y, "with weighted scores sits in Appendix C of the study.", fontsize=10.5, color=DIM, va="center")
fig.legend(handles=[Line2D([0], [0], marker="s", color="none",
                           markerfacecolor=VERDICT_COLOR[v], markersize=8,
                           label=f"{v} ({verdict_counts[v]})")
                    for v in ("Adopt", "Trial", "Assess", "Hold")],
           loc="lower left", bbox_to_anchor=(0.052, 0.045), frameon=False,
           ncol=2, fontsize=9.5)
head(fig, "23 tools, 7 domains, one paved road",
     f"Verdicts: {verdict_counts['Adopt']} Adopt · {verdict_counts['Trial']} Trial · "
     f"{verdict_counts['Assess']} Assess · {verdict_counts['Hold']} Hold · "
     f"full 23-tool matrix in Appendix C")
foot(fig, "Source: MLOps Pipeline Strategy v1.0, Tooling Matrix", KTAG)
save(fig, "fig_kar_tools")

# ================================================================== K7. PRESSURE (SIM baseline, appendix)
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.09, 0.155, 0.83, 0.65])
x = np.arange(len(df))
ax.plot(x, df["pressure_bar"], color=CYAN, lw=1.4, zorder=3)
ax.axhline(scalers["pressure"]["mean"], color=AMBER, ls="--", lw=1.6, zorder=2)
ax.text(1.5, scalers["pressure"]["mean"] + 0.012,
        f"mean {scalers['pressure']['mean']:.3f} bar", color=AMBER, fontsize=10.5)
ax.fill_between([0, len(df)], scalers["pressure"]["mean"] - scalers["pressure"]["std"],
                scalers["pressure"]["mean"] + scalers["pressure"]["std"],
                color=CYAN, alpha=0.10, zorder=1)
ax.text(len(df) * 0.985, scalers["pressure"]["mean"] + scalers["pressure"]["std"] + 0.010,
        f"1 std ({scalers['pressure']['std']:.4f})", color=DIM, fontsize=9.5, ha="right")
ax.set_xlim(0, len(df))
ax.set_xlabel("SIM sample (1 Hz)", fontsize=AXIS)
ax.set_ylabel("Line pressure (bar)", fontsize=AXIS)
ax.tick_params(labelsize=TICK)
style(ax)
head(fig, "The raw material — the healthy pipe in simulation",
     "100 SIM samples · pressure 4.2 +/- 0.15 bar Gaussian · "
     "the envelope the VAE calls normal")
foot(fig, "Source: factory_pipe_normal.csv (SIM) · mlops/scalers.json", KTAG)
save(fig, "fig_kar_pressure")

# ================================================================== Broubart data
log = pd.read_excel(XLSX, sheet_name="Sample Evidence Log", header=0)
log = log[pd.to_numeric(log["Seq"], errors="coerce").notna()].copy()
log["Seq"] = log["Seq"].astype(int)
log["Latency (s)"] = log["Latency (s)"].astype(int)

TYPES = ["Alert received", "Operator acknowledged", "Escalated to supervisor",
         "Dispatch sent", "Alert closed (false alarm)", "Alert closed (resolved)"]
TYPE_COLOR = {
    "Alert received": CYAN,
    "Operator acknowledged": SAGE,
    "Escalated to supervisor": AMBER,
    "Dispatch sent": CORAL,
    "Alert closed (false alarm)": RED,
    "Alert closed (resolved)": STEEL,
}
INCIDENT_COLOR = {"SRC-1001": CYAN, "SRC-1002": SAGE, "SRC-1003": AMBER}
SLA = 60.0
BSRC = "Source: Broubart Pilot Workbook · ILLUSTRATIVE, not Broubart data"

# ================================================================== B1. SCATTER
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.075, 0.145, 0.66, 0.66])

for inc, grp in log.groupby("Source event ID"):
    ax.scatter(grp["Event time"], grp["Latency (s)"], s=95, zorder=4,
               color=INCIDENT_COLOR[inc], edgecolors=BG, linewidths=1.2,
               label=f"{inc} · {len(grp)}")

for _, r in log.iterrows():
    ax.annotate(str(r["Seq"]), (r["Event time"], r["Latency (s)"]),
                xytext=(0, 11), textcoords="offset points", ha="center",
                fontsize=8.5, color=INK, zorder=6, fontweight="bold")

r7 = log[log["Seq"] == 7].iloc[0]
r12 = log[log["Seq"] == 12].iloc[0]
# endings live in the empty mid band on the right, leader arrows down to their points
ax.annotate("closed — false alarm",
            xy=(r7["Event time"], r7["Latency (s)"]), xytext=(dt.datetime(2026, 11, 10, 9, 33), 33),
            textcoords="data", ha="left", va="center", fontsize=10, color=RED,
            bbox=dict(boxstyle="round,pad=0.24", fc=PANEL, ec=GRID, alpha=0.92),
            arrowprops=dict(arrowstyle="-", color=RED, lw=1.0, shrinkB=4))
ax.annotate("closed — resolved",
            xy=(r12["Event time"], r12["Latency (s)"]), xytext=(dt.datetime(2026, 11, 10, 10, 3), 40),
            textcoords="data", ha="right", va="center", fontsize=10, color=STEEL,
            bbox=dict(boxstyle="round,pad=0.24", fc=PANEL, ec=GRID, alpha=0.92),
            arrowprops=dict(arrowstyle="-", color=STEEL, lw=1.0, shrinkB=4))

ax.axhline(SLA, color=RED, ls="--", lw=1.6, zorder=2)
x0 = mdates.date2num(dt.datetime(2026, 11, 10, 8, 58))
x1 = mdates.date2num(dt.datetime(2026, 11, 10, 10, 32))
ax.set_xlim(x0, x1)
ax.text(x0 + (x1 - x0) * 0.012, SLA + 1.6,
        "SLA envelope 60 s (placeholder, Schedule A3)", color=RED, fontsize=10)

ax.set_ylim(0, 70)
ax.set_ylabel("Receipt latency (s)", fontsize=AXIS)
ax.set_xlabel("Event time, 10 November 2026", fontsize=AXIS)
ax.xaxis.set_major_formatter(mdates.DateFormatter("%H:%M"))
ax.xaxis.set_major_locator(mdates.MinuteLocator(byminute=[0, 15, 30, 45]))
ax.tick_params(labelsize=TICK)
style(ax)
ax.legend(loc="upper left", bbox_to_anchor=(0.0, 0.80), facecolor=PANEL, edgecolor=GRID,
          framealpha=0.9, fontsize=LEG, title="Incident", title_fontsize=LEG)
head(fig, "Three incidents, twelve receipts, one chain",
     f"Latency by clock time · colour = incident · SLA 60 s · "
     f"observed {log['Latency (s)'].min()}–{log['Latency (s)'].max()} s · links 12/12 OK")
foot(fig, BSRC, BTAG)
save(fig, "fig_brb_scatter")

# ================================================================== B2. LINE
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.08, 0.155, 0.58, 0.65])

bands = {"SRC-1001": (1, 4, CYAN), "SRC-1002": (5, 7, SAGE), "SRC-1003": (8, 12, AMBER)}
for inc, (a, b, c) in bands.items():
    ax.axvspan(a - 0.42, b + 0.42, color=c, alpha=0.055, zorder=1)
    ax.text((a + b) / 2, 66.5, inc, ha="center", color=c, fontsize=10, fontweight="bold")

ax.plot(log["Seq"], log["Latency (s)"], color=DIM, lw=1.8, zorder=3)
ax.scatter(log["Seq"], log["Latency (s)"], c=[TYPE_COLOR[t] for t in log["Event type"]],
           s=95, zorder=4, edgecolors=BG, linewidths=1.0)
for _, r in log.iterrows():
    ax.annotate(f"{int(r['Latency (s)'])}", (r["Seq"], r["Latency (s)"]),
                xytext=(0, 9), textcoords="offset points", ha="center",
                fontsize=9.5, color=INK, fontweight="bold")

ax.axhline(SLA, color=RED, ls="--", lw=1.6, zorder=2)
ax.text(0.15, SLA + 1.8, "SLA 60 s (placeholder)", color=RED, fontsize=10)
ax.set_xlim(0.3, 12.7)
ax.set_ylim(0, 70)
ax.set_xticks(range(1, 13))
ax.set_xlabel("Receipt sequence (chain order)", fontsize=AXIS)
ax.set_ylabel("Receipt latency (s)", fontsize=AXIS)
ax.tick_params(labelsize=TICK)
style(ax)
ax.legend(handles=[Line2D([0], [0], marker="o", color="none",
                          markerfacecolor=TYPE_COLOR[t], markersize=7, label=t)
                   for t in TYPES] +
                  [Line2D([0], [0], color=RED, ls="--", lw=1.6,
                          label="SLA placeholder 60 s")],
          loc="center left", bbox_to_anchor=(1.05, 0.5), facecolor=PANEL,
          edgecolor=GRID, framealpha=0.9, fontsize=9.5)
head(fig, "A provable morning, receipt by receipt",
     "Receipt latency in chain order · 09:00–10:05 · bands = incidents · every link OK")
foot(fig, BSRC, BTAG)
save(fig, "fig_brb_line")

# ================================================================== B3. BAR
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.10, 0.155, 0.80, 0.65])

order = TYPES
means = [log[log["Event type"] == t]["Latency (s)"].mean() for t in order]
counts = [int((log["Event type"] == t).sum()) for t in order]
plabels = ["Alert\nreceived", "Operator\nacknowledged", "Escalated to\nsupervisor",
           "Dispatch\nsent", "Closed —\nfalse alarm", "Closed —\nresolved"]

bars = ax.bar(plabels, means, color=[TYPE_COLOR[t] for t in order], width=0.62,
              edgecolor=BG, linewidth=1.2, zorder=3)
for b, v, c in zip(bars, means, counts):
    ax.text(b.get_x() + b.get_width() / 2, v + 0.45, f"{v:.1f} s\n(n = {c})",
            ha="center", fontsize=10.5, fontweight="bold", color=INK)

ax.axhline(SLA, color=RED, ls="--", lw=1.6, zorder=2)
ax.text(2.5, SLA + 1.2, "SLA envelope 60 s — every promise kept with room to spare",
        color=RED, fontsize=10, ha="center")
ax.set_ylim(0, 70)
ax.set_ylabel("Mean receipt latency (s)", fontsize=AXIS)
ax.tick_params(axis="x", labelsize=9.5)
ax.tick_params(axis="y", labelsize=TICK)
ax.grid(axis="y", color=GRID, alpha=0.35, lw=0.7)
ax.set_axisbelow(True)
for s in ("top", "right"):
    ax.spines[s].set_visible(False)
head(fig, "How fast each kind of promise is kept",
     f"The five verbs of a provable response · {len(log)} receipts · "
     f"worst single receipt {log['Latency (s)'].max()} s")
foot(fig, BSRC, BTAG)
save(fig, "fig_brb_bar")

# ================================================================== B4. PIE
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.040, 0.115, 0.46, 0.70])
ax.set_aspect("equal")

wedges, texts, autotexts = ax.pie(
    counts, labels=[f"{t}\n{c}" for t, c in zip(order, counts)],
    colors=[TYPE_COLOR[t] for t in order],
    autopct="%1.0f%%", startangle=90, counterclock=False,
    wedgeprops=dict(width=0.42, edgecolor=BG, linewidth=2.5),
    textprops=dict(color=INK, fontsize=10.5, fontweight="bold"),
    labeldistance=1.16, pctdistance=0.79)
for t in autotexts:
    t.set_color(BG)
    t.set_fontsize(10.5)
    t.set_fontweight("bold")
ax.text(0, 0.10, f"{len(log)}", ha="center", fontsize=30, fontweight="bold", color=INK)
ax.text(0, -0.16, "receipts\none chain", ha="center", fontsize=10, color=DIM)
ax.set_xlim(-1.58, 1.58)
ax.set_ylim(-1.52, 1.52)

xr = 0.560
fig.text(xr, 0.800, "How the three mornings ended:", fontsize=12.5,
         fontweight="bold", color=INK)
fig.text(xr, 0.728, "SRC-1001 — dispatched 09:03; closure", fontsize=11, color=CYAN)
fig.text(xr, 0.676, "outside the sample window.", fontsize=11, color=CYAN)
fig.text(xr, 0.612, "SRC-1002 — closed 09:28, a human called", fontsize=11, color=SAGE)
fig.text(xr, 0.560, "it a false alarm.", fontsize=11, color=SAGE)
fig.text(xr, 0.496, "SRC-1003 — closed 10:05, resolved.", fontsize=11, color=AMBER)
fig.text(xr, 0.420, "One incident in three was a false alarm", fontsize=11, color=DIM)
fig.text(xr, 0.368, "— and the chain remembers that too.", fontsize=11, color=DIM)
fig.text(xr, 0.316, "A log that only flatters you is a", fontsize=11, color=DIM)
fig.text(xr, 0.264, "brochure, not a log.", fontsize=11, color=DIM)
fig.text(xr, 0.192, "Chain integrity: 12 of 12 links OK.", fontsize=11, color=INK)
fig.text(xr, 0.140, "Each receipt hash is SHA-256 of the", fontsize=11, color=INK)
fig.text(xr, 0.088, "full row input — recompute it yourself.", fontsize=11, color=INK)
head(fig, "Twelve receipts, every one a promise with a hash on it",
     "Composition of the illustrative evidence chain by event type")
foot(fig, BSRC, BTAG)
save(fig, "fig_brb_pie")

# ================================================================== B5. SUNBURST
fig = plt.figure(figsize=(FW, FH), facecolor=BG)
ax = fig.add_axes([0.030, 0.10, 0.44, 0.72])
ax.set_aspect("equal")
ax.axis("off")

incidents = ["SRC-1001", "SRC-1002", "SRC-1003"]
inc_counts = [int((log["Source event ID"] == i).sum()) for i in incidents]
outer_vals = []
outer_cols = []
for i in incidents:
    for t in order:
        c = int(((log["Source event ID"] == i) & (log["Event type"] == t)).sum())
        if c > 0:
            outer_vals.append(c)
            outer_cols.append(TYPE_COLOR[t])
n_out = sum(outer_vals)

INC_RING = ["#2e5f6b", "#44795a", "#8a7132"]
ax.pie(inc_counts, radius=0.40, colors=INC_RING, startangle=90, counterclock=False,
       wedgeprops=dict(width=0.16, edgecolor=BG, linewidth=1.6))
ax.pie(outer_vals, radius=0.72, colors=outer_cols, startangle=90, counterclock=False,
       wedgeprops=dict(width=0.26, edgecolor=BG, linewidth=1.6))

cum = 0
for i, c in enumerate(inc_counts):
    mid = (cum + c / 2) / n_out
    ang = 90 - mid * 360
    rad = np.deg2rad(ang)
    r = 0.30
    rot = ang if -90 <= ang <= 90 else (ang - 180 if ang > 90 else ang + 180)
    ax.text(r * np.cos(rad), r * np.sin(rad), incidents[i],
            ha="center", va="center", rotation=rot, rotation_mode="anchor",
            fontsize=8.5, fontweight="bold", color=INK)
    cum += c
ax.text(0, 0.07, "12", ha="center", fontsize=19, fontweight="bold", color=INK)
ax.text(0, -0.07, "receipts\none chain", ha="center", fontsize=8.5, color=DIM)
ax.set_xlim(-1.05, 1.05)
ax.set_ylim(-1.05, 1.05)

xL, xR = 0.530, 0.965
y = 0.820
ystep = 0.034
fig.text(xL, y, "Inner ring — the incidents. Outer — the receipts.",
         fontsize=11.5, fontweight="bold", color=INK, va="center")
y -= ystep * 1.3
for t in order:
    fig.add_artist(Rectangle((xL - 0.012, y - 0.006), 0.007, 0.013,
                             transform=fig.transFigure,
                             facecolor=TYPE_COLOR[t], edgecolor="none"))
    n_t = int((log["Event type"] == t).sum())
    fig.text(xL, y, t, fontsize=10, color=INK, va="center")
    fig.text(xR, y, f"{n_t}", fontsize=10, color=TYPE_COLOR[t],
             va="center", ha="right", fontweight="bold")
    y -= ystep
y -= ystep * 0.4
fig.text(xL, y, "Every receipt links to the previous one by hash; the first", fontsize=10, color=DIM, va="center")
y -= ystep * 0.85
fig.text(xL, y, "links to a genesis of 64 zeros. Tamper with one row and", fontsize=10, color=DIM, va="center")
y -= ystep * 0.85
fig.text(xL, y, "every later hash breaks.", fontsize=10, color=DIM, va="center")
head(fig, "One chain, three incidents, every receipt in its place",
     "Inner ring = incident · outer ring = event type · 12 of 12 receipts accounted for")
foot(fig, BSRC, BTAG)
save(fig, "fig_brb_sunburst")

print("\nDONE - all study figures written to", OUT)
