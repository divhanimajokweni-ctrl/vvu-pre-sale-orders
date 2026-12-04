#!/usr/bin/env python3
"""Plot pressure from clean data."""

import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

df = pd.read_csv("data/clean/factory_pipe_normal.csv")
plt.figure(figsize=(10, 3))
plt.plot(df["pressure_bar"].values[:500])
plt.title("Factory Pipe-01 - Normal Pressure")
plt.ylabel("bar")
plt.xlabel("sample")
plt.tight_layout()
plt.savefig("data/processed/pressure_plot.png")
print("Saved plot -> data/processed/pressure_plot.png")
