#!/usr/bin/env python3
"""Serve VAE — unified. Supports DataFrame AND single-point calls. Deterministic."""

import torch
import pandas as pd
from pathlib import Path
from mlops.train_vae import VAE, get_errors

def load_threshold():
    return float(Path("mlops/threshold.txt").read_text().strip())

def _load_model():
    ckpt = torch.load("mlops/normalizer.pt", weights_only=False)
    model = VAE()
    model.load_state_dict(torch.load("mlops/vae_factory.pt", weights_only=True))
    return model, ckpt["mean"], ckpt["std"]

def _normalize_df(df):
    # FIX: Accept both naming conventions
    if "pressure_bar" in df.columns:
        df = df.rename(columns={
            "pressure_bar": "pressure",
            "temperature_c": "temperature",
            "vibration_mm_s": "vibration"
        })
    return df

def score(*args, **kwargs):
    """
    Two call styles:
    1. score(df) -> list of dicts
    2. score(pressure, temperature, vibration) -> single dict
    Both return error + reconstruction_error + flag + threshold
    """
    threshold = kwargs.get("threshold", None)
    if threshold is None:
        threshold = load_threshold()

    # Single point: score(4.2, 68.0, 1.2)
    if len(args) == 3 and isinstance(args[0], (int, float)):
        pressure, temperature, vibration = args
        model, mean, std = _load_model()
        X = torch.tensor([[pressure, temperature, vibration]], dtype=torch.float32)
        Xn = (X - mean) / std
        err = float(get_errors(model, Xn)[0])
        return {
            "error": round(err, 6),
            "reconstruction_error": round(err, 6),
            "flag": "SUSPECT" if err > threshold else "NORMAL",
            "threshold": threshold
        }

    # DataFrame: score(df)
    df = _normalize_df(args[0])
    model, mean, std = _load_model()
    X = torch.tensor(df[["pressure", "temperature", "vibration"]].values, dtype=torch.float32)
    Xn = (X - mean) / std
    errors = get_errors(model, Xn)
    results = []
    for e in errors:
        e = float(e)
        results.append({
            "error": round(e, 6),
            "reconstruction_error": round(e, 6),
            "flag": "SUSPECT" if e > threshold else "NORMAL",
            "threshold": threshold
        })
    return results

if __name__ == "__main__":
    df = pd.read_csv("data/clean/factory_pipe_normal.csv").head(5)
    out = score(df)
    df2 = _normalize_df(df)
    for i, row in df2.iterrows():
        idx = list(df2.index).index(i)
        print(f"pressure={row['pressure']:.3f} err={out[idx]['error']:.6f} flag={out[idx]['flag']} thresh={out[idx]['threshold']:.4f}")
