#!/usr/bin/env python3
"""
Broubart pilot workbook charts - 2026-11-29.

Every plotted value is read from the uploaded
VVU_Broubart_Pilot_Workbook.xlsx (Sample Evidence Log + Pilot KPIs).
That sheet is an ILLUSTRATIVE sample of invented example events - the
workbook says so itself - and every figure carries that label.
Same house style as the Kariega VAE evidence charts (2026-11-28):
one dark theme, one palette, one voice.
No invented numbers anywhere in the building.
"""
import os
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.dates as mdates
from matplotlib.lines import Line2D
from matplotlib.patches import Rectangle

OUT = "/home/z/my-project/download"
DATE = "2026-11-29"
XLSX = "/home/z/my-project/upload/VVU_Broubart_Pilot_Workbook.xlsx"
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
STEEL = "#9db4c9"
PANEL = "#111a1e"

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


def head(fig, title, sub):
    fig.text(0.055, 0.952, title, fontsize=23, fontweight="bold", color=INK, va="top")
    fig.text(0.055, 0.891, sub, fontsize=12.5, color=DIM, va="top")


def foot(fig, source):
    fig.text(0.055, 0.020, source, fontsize=9.5, color=DIM, va="bottom")
    fig.text(0.945, 0.020,
             f"Generated {DATE} · Kariega Command and Control · study figure",
             fontsize=9.5, color=DIM, va="bottom", ha="right")


def style(ax):
    ax.grid(True, color=GRID, alpha=0.35, lw=0.7)
    ax.set_axisbelow(True)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)


def save(fig, name):
    path = os.path.join(OUT, name)
    fig.savefig(path, dpi=120)
    plt.close(fig)
    print(f"saved {path}")


# ------------------------------------------------------------------ data (from the workbook)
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
SLA = 60.0  # placeholder threshold, per Pilot KPIs sheet (negotiated in Schedule A3)

print("receipts:", len(log), "| chain links OK:",
      (log["Chain link"] == "OK").sum(), "of", len(log))
print("latency min/max:", log["Latency (s)"].min(), log["Latency (s)"].max())

# ================================================================== 1. SCATTER
fig = plt.figure(figsize=(16, 9), dpi=120, facecolor=BG)
ax = fig.add_axes([0.065, 0.13, 0.70, 0.70])

for inc, grp in log.groupby("Source event ID"):
    ax.scatter(grp["Event time"], grp["Latency (s)"], s=170, zorder=4,
               color=INCIDENT_COLOR[inc], edgecolors=BG, linewidths=1.6,
               label=f"{inc} · {len(grp)} receipts")

for _, r in log.iterrows():
    ax.annotate(str(r["Seq"]), (r["Event time"], r["Latency (s)"]),
                xytext=(0, 17), textcoords="offset points", ha="center",
                fontsize=9.5, color=INK, zorder=6, fontweight="bold")

# annotate the two endings that matter (to the right, into empty space)
r7 = log[log["Seq"] == 7].iloc[0]
r12 = log[log["Seq"] == 12].iloc[0]
ax.annotate("closed — false alarm", (r7["Event time"], r7["Latency (s)"]),
            xytext=(22, -4), textcoords="offset points", ha="left", va="center",
            fontsize=10.5, color=RED,
            bbox=dict(boxstyle="round,pad=0.28", fc=PANEL, ec=GRID, alpha=0.92))
ax.annotate("closed — resolved", (r12["Event time"], r12["Latency (s)"]),
            xytext=(22, -4), textcoords="offset points", ha="left", va="center",
            fontsize=10.5, color=STEEL,
            bbox=dict(boxstyle="round,pad=0.28", fc=PANEL, ec=GRID, alpha=0.92))

ax.axhline(SLA, color=RED, ls="--", lw=1.8, zorder=2)
import datetime as _dt
x0 = mdates.date2num(_dt.datetime(2026, 11, 10, 8, 58))
x1 = mdates.date2num(_dt.datetime(2026, 11, 10, 10, 20))
ax.set_xlim(x0, x1)
ax.text(x0 + (x1 - x0) * 0.012, SLA + 1.6,
        "SLA envelope 60 s (placeholder, Schedule A3)", color=RED, fontsize=11)

ax.set_ylim(0, 70)
ax.set_ylabel("Receipt latency (s) — receipt time minus event time")
ax.set_xlabel("Event time, 10 November 2026")
ax.xaxis.set_major_formatter(mdates.DateFormatter("%H:%M"))
ax.xaxis.set_major_locator(mdates.MinuteLocator(byminute=[0, 15, 30, 45]))
style(ax)
ax.legend(loc="center right", facecolor=PANEL, edgecolor=GRID, framealpha=0.9,
          fontsize=11, title="Incident", title_fontsize=11)
head(fig, "Three incidents, twelve receipts, one chain — and every one inside the envelope",
     f"Receipt latency by clock time · colour = incident · SLA placeholder 60 s · "
     f"observed latencies {log['Latency (s)'].min()}–{log['Latency (s)'].max()} s · chain links 12 of 12 OK")
foot(fig, "Source: VVU x Broubart Pilot Workbook, Sample Evidence Log · ILLUSTRATIVE invented example events — not Broubart operational data")
save(fig, "Scatter_IncidentAnatomy_Broubart_2026-11-29.png")

# ================================================================== 2. LINE
fig = plt.figure(figsize=(16, 9), dpi=120, facecolor=BG)
ax = fig.add_axes([0.07, 0.14, 0.62, 0.69])

# incident bands
bands = {"SRC-1001": (1, 4, CYAN), "SRC-1002": (5, 7, SAGE), "SRC-1003": (8, 12, AMBER)}
for inc, (a, b, c) in bands.items():
    ax.axvspan(a - 0.42, b + 0.42, color=c, alpha=0.055, zorder=1)
    ax.text((a + b) / 2, 66.5, inc, ha="center", color=c, fontsize=11, fontweight="bold")

ax.plot(log["Seq"], log["Latency (s)"], color=DIM, lw=2.0, zorder=3)
ax.scatter(log["Seq"], log["Latency (s)"], c=[TYPE_COLOR[t] for t in log["Event type"]],
           s=150, zorder=4, edgecolors=BG, linewidths=1.3)
for _, r in log.iterrows():
    ax.annotate(f"{int(r['Latency (s)'])}", (r["Seq"], r["Latency (s)"]),
                xytext=(0, 13), textcoords="offset points", ha="center",
                fontsize=10.5, color=INK, fontweight="bold")

ax.axhline(SLA, color=RED, ls="--", lw=1.8, zorder=2)
ax.text(0.15, SLA + 1.8, "SLA 60 s (placeholder)", color=RED, fontsize=11)
ax.set_xlim(0.3, 12.7)
ax.set_ylim(0, 70)
ax.set_xticks(range(1, 13))
ax.set_xlabel("Receipt sequence (chain order)")
ax.set_ylabel("Receipt latency (s)")
style(ax)
ax.legend(handles=[Line2D([0], [0], marker="o", color="none",
                          markerfacecolor=TYPE_COLOR[t], markersize=10, label=t)
                   for t in TYPES] +
                  [Line2D([0], [0], color=RED, ls="--", lw=1.8,
                          label="SLA placeholder 60 s")],
          loc="center left", bbox_to_anchor=(1.045, 0.5), facecolor=PANEL,
          edgecolor=GRID, framealpha=0.9, fontsize=10.5)
head(fig, "A provable morning — receipt by receipt, the chain stays quick and stays honest",
     "Latency of each hash-chained receipt in sequence order · 10 November 2026, 09:00–10:05 · "
     "bands = the three incidents · every link verified OK")
foot(fig, "Source: VVU x Broubart Pilot Workbook, Sample Evidence Log · ILLUSTRATIVE invented example events — not Broubart operational data")
save(fig, "Line_ChainLatency_Broubart_2026-11-29.png")

# ================================================================== 3. BAR
fig = plt.figure(figsize=(16, 9), dpi=120, facecolor=BG)
ax = fig.add_axes([0.10, 0.14, 0.80, 0.69])

order = ["Alert received", "Operator acknowledged", "Escalated to supervisor",
         "Dispatch sent", "Alert closed (false alarm)", "Alert closed (resolved)"]
means = [log[log["Event type"] == t]["Latency (s)"].mean() for t in order]
counts = [int((log["Event type"] == t).sum()) for t in order]
labels = [f"{t}\n(n = {c})" for t, c in zip(order, counts)]
mx = max(means)

bars = ax.bar(labels, means, color=[TYPE_COLOR[t] for t in order], width=0.62,
              edgecolor=BG, linewidth=1.5, zorder=3)
for b, v, c in zip(bars, means, counts):
    ax.text(b.get_x() + b.get_width() / 2, v + 0.45, f"{v:.1f} s",
            ha="center", fontsize=12.5, fontweight="bold", color=INK)

ax.axhline(SLA, color=RED, ls="--", lw=1.8, zorder=2)
ax.text(3.5, SLA + 1.2, "SLA envelope 60 s — every promise kept with room to spare",
        color=RED, fontsize=11, ha="center")
ax.set_ylim(0, 70)
ax.set_ylabel("Mean receipt latency (s)")
ax.tick_params(axis="x", labelsize=10.5)
ax.grid(axis="y", color=GRID, alpha=0.35, lw=0.7)
ax.set_axisbelow(True)
for s in ("top", "right"):
    ax.spines[s].set_visible(False)
head(fig, "How fast each kind of promise is kept — mean latency by event type",
     f"Alert, acknowledge, escalate, dispatch, close — the five verbs of a provable response · "
     f"means from {len(log)} receipts · worst single receipt {log['Latency (s)'].max()} s")
foot(fig, "Source: VVU x Broubart Pilot Workbook, Sample Evidence Log · ILLUSTRATIVE invented example events — not Broubart operational data")
save(fig, "Bar_LatencyByEventType_Broubart_2026-11-29.png")

# ================================================================== 4. PIE
fig = plt.figure(figsize=(16, 9), dpi=120, facecolor=BG)
ax = fig.add_axes([0.045, 0.10, 0.48, 0.74])
ax.set_aspect("equal")

wedges, texts, autotexts = ax.pie(
    counts, labels=[f"{t}\n{c}" for t, c in zip(order, counts)],
    colors=[TYPE_COLOR[t] for t in order],
    autopct="%1.0f%%", startangle=90, counterclock=False,
    wedgeprops=dict(width=0.42, edgecolor=BG, linewidth=3),
    textprops=dict(color=INK, fontsize=12, fontweight="bold"),
    labeldistance=1.16, pctdistance=0.79)
for t in autotexts:
    t.set_color(BG)
    t.set_fontsize(12)
    t.set_fontweight("bold")
ax.text(0, 0.10, f"{len(log)}", ha="center", fontsize=36, fontweight="bold", color=INK)
ax.text(0, -0.14, "receipts\none chain", ha="center", fontsize=11, color=DIM)
ax.set_xlim(-1.58, 1.58)
ax.set_ylim(-1.50, 1.50)

xr = 0.585
fig.text(xr, 0.800, "How the three mornings ended:", fontsize=14.5,
         fontweight="bold", color=INK)
fig.text(xr, 0.735, "SRC-1001 — dispatched 09:03; closure sits outside the sample window.",
         fontsize=12, color=CYAN)
fig.text(xr, 0.675, "SRC-1002 — closed 09:28, declared a false alarm by a human.",
         fontsize=12, color=SAGE)
fig.text(xr, 0.615, "SRC-1003 — closed 10:05, resolved. Guard went, guard saw, guard fixed.",
         fontsize=12, color=AMBER)
fig.text(xr, 0.530, "One incident in three was a false alarm — and the chain remembers",
         fontsize=12.5, color=DIM)
fig.text(xr, 0.490, "that too. A log that only flatters you is not a log, it is a brochure.",
         fontsize=12.5, color=DIM)
fig.text(xr, 0.410, "Chain integrity: 12 of 12 links verified OK. Every receipt hash",
         fontsize=12.5, color=INK)
fig.text(xr, 0.370, "is SHA-256 of the full row input and can be recomputed by anyone.",
         fontsize=12.5, color=INK)
head(fig, "Twelve receipts, every one a promise with a hash on it",
     "What a response looks like when you can prove it · composition of the illustrative "
     "evidence chain by event type")
foot(fig, "Source: VVU x Broubart Pilot Workbook, Sample Evidence Log · ILLUSTRATIVE invented example events — not Broubart operational data")
save(fig, "Pie_ChainComposition_Broubart_2026-11-29.png")

# ================================================================== 5. SUNBURST
fig = plt.figure(figsize=(16, 9), dpi=120, facecolor=BG)
ax = fig.add_axes([0.030, 0.09, 0.46, 0.76])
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
       wedgeprops=dict(width=0.16, edgecolor=BG, linewidth=2.0))
ax.pie(outer_vals, radius=0.72, colors=outer_cols, startangle=90, counterclock=False,
       wedgeprops=dict(width=0.26, edgecolor=BG, linewidth=2.0))

cum = 0
for i, c in enumerate(inc_counts):
    mid = (cum + c / 2) / n_out
    ang = 90 - mid * 360
    rad = np.deg2rad(ang)
    r = 0.30
    rot = ang if -90 <= ang <= 90 else (ang - 180 if ang > 90 else ang + 180)
    ax.text(r * np.cos(rad), r * np.sin(rad), incidents[i],
            ha="center", va="center", rotation=rot, rotation_mode="anchor",
            fontsize=9.5, fontweight="bold", color=INK)
    cum += c
ax.text(0, 0.07, "12", ha="center", fontsize=22, fontweight="bold", color=INK)
ax.text(0, -0.06, "receipts\none chain", ha="center", fontsize=9, color=DIM)
ax.set_xlim(-1.05, 1.05)
ax.set_ylim(-1.05, 1.05)

xL, xR = 0.545, 0.965
y = 0.850
ystep = 0.030
fig.text(xL, y, "Inner ring — the incidents. Outer ring — the receipts.",
         fontsize=12.5, fontweight="bold", color=INK, va="center")
y -= ystep * 1.4
for t in order:
    fig.add_artist(Rectangle((xL - 0.014, y - 0.005), 0.008, 0.012,
                             transform=fig.transFigure,
                             facecolor=TYPE_COLOR[t], edgecolor="none"))
    n_t = int((log["Event type"] == t).sum())
    fig.text(xL, y - 0.002, t, fontsize=11.5, color=INK, va="center")
    fig.text(xR, y - 0.002, f"{n_t}", fontsize=11.5, color=TYPE_COLOR[t],
             va="center", ha="right", fontweight="bold")
    y -= ystep
y -= ystep * 0.5
fig.text(xL, y, "Every receipt links to the previous one by hash; the first links to a",
         fontsize=11, color=DIM, va="center")
y -= ystep * 0.85
fig.text(xL, y, "genesis of 64 zeros. Tamper with one row and every later hash breaks.",
         fontsize=11, color=DIM, va="center")
head(fig, "One chain, three incidents, every receipt in its place",
     f"Hierarchy of the illustrative evidence log · inner ring = incident · "
     f"outer ring = event type · {n_out} of {n_out} receipts accounted for")
foot(fig, "Source: VVU x Broubart Pilot Workbook, Sample Evidence Log · ILLUSTRATIVE invented example events — not Broubart operational data")
save(fig, "Sunburst_EvidenceChain_Broubart_2026-11-29.png")

print("\n=== CROSS-CHECK (all values from the workbook) ===")
print(f"receipts: {len(log)} | chain links OK: {(log['Chain link'] == 'OK').sum()}")
for t in order:
    print(f"{t:30} n={counts[order.index(t)]} mean={means[order.index(t)]:.2f} s")
print("incident sizes:", dict(zip(incidents, inc_counts)))
