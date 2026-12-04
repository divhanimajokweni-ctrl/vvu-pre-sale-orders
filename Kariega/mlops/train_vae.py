#!/usr/bin/env python3
"""VAE training with held-out split, threshold from train only."""

import torch
import torch.nn as nn
import pandas as pd
import numpy as np
import json
from pathlib import Path
from sklearn.model_selection import train_test_split

class VAE(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Linear(3, 16),
            nn.ReLU(),
            nn.Linear(16, 8),
        )
        self.mu = nn.Linear(8, 2)
        self.logvar = nn.Linear(8, 2)
        self.decoder = nn.Sequential(
            nn.Linear(2, 8),
            nn.ReLU(),
            nn.Linear(8, 3),
        )

    def forward(self, x):
        h = self.encoder(x)
        mu = self.mu(h)
        logvar = self.logvar(h)
        z = mu  # DETERMINISTIC: mean-latent, no sampling
        return self.decoder(z), mu, logvar

def get_errors(model, Xn):
    model.eval()
    with torch.no_grad():
        recon, _, _ = model(Xn)
        err = ((recon - Xn) ** 2).mean(dim=1).numpy()
    return err

def train():
    df = pd.read_csv("data/clean/factory_pipe_normal.csv")
    # FIX: Map cleaner names -> VAE names
    df = df.rename(columns={
        "pressure_bar": "pressure",
        "temperature_c": "temperature",
        "vibration_mm_s": "vibration"
    })

    train_df, held_df = train_test_split(df, test_size=30, random_state=42)
    train_df.to_csv("data/clean/train_normal.csv", index=False)
    held_df.to_csv("data/clean/heldout_normal.csv", index=False)

    cols = ["pressure", "temperature", "vibration"]
    X_train = torch.tensor(train_df[cols].values, dtype=torch.float32)
    mean = X_train.mean(dim=0)
    std = X_train.std(dim=0)
    Xn_train = (X_train - mean) / std

    torch.save({"mean": mean, "std": std}, "mlops/normalizer.pt")

    model = VAE()
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)

    for epoch in range(100):
        recon, mu, logvar = model(Xn_train)
        recon_loss = ((recon - Xn_train) ** 2).mean()
        kl_loss = -0.5 * (1 + logvar - mu ** 2 - logvar.exp()).mean()
        loss = recon_loss + 0.1 * kl_loss
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()

    train_errors = get_errors(model, Xn_train)
    q95 = float(np.quantile(train_errors, 0.95))
    q99 = float(np.quantile(train_errors, 0.99))
    threshold = q95 * 3.0

    np.save("data/clean/train_errors.npy", train_errors)
    Path("mlops").mkdir(exist_ok=True)
    torch.save(model.state_dict(), "mlops/vae_factory.pt")
    Path("mlops/threshold.txt").write_text(str(threshold))

    print(f"Train errors: median={np.median(train_errors):.4f} mean={train_errors.mean():.4f} max={train_errors.max():.4f}")
    print(f"Train q95={q95:.4f} q99={q99:.4f} -> threshold (q95*3) = {threshold:.4f}")
    print(f"Train rows: {len(train_df)} Held-out rows: {len(held_df)}")
    print(f"Saved threshold {threshold:.4f} -> mlops/threshold.txt")

    scalers = {c: {"mean": mean[i].item(), "std": std[i].item()} for i, c in enumerate(cols)}
    with open("mlops/scalers.json", "w") as f:
        json.dump(scalers, f, indent=2)
    print("Saved mlops/scalers.json")

if __name__ == "__main__":
    train()
