#!/usr/bin/env python3
"""
LIFE TWIN - Train stage (PyTorch LeakNet).

Learns: if downstream pressure drops + acoustic rises, that's a leak
(class 1) or cavitation/pressure anomaly (class 2); otherwise nominal (0).
Saves models/leaknet.pt as a state_dict (weights_only-safe to load).

This is the SECOND step of the MLOps loop:
    ingest.py -> train.py (PyTorch) -> infer.py (FastAPI) -> 3D Twin

Usage:
    python3 src/train.py --epochs 40 --output models/

Requires: torch (pip install torch). CPU build is fine for this model.
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

import torch
import torch.nn as nn

ROOT = Path(__file__).resolve().parent.parent
PROC_DIR = ROOT / "data" / "processed"
MODELS_DIR = ROOT / "models"

# 5 nodes x 2 features (pressure, flow) = 10 inputs -> 3 classes
NODES_BASE = [
    (5.85, 142.4),
    (5.52, 138.9),
    (5.18, 135.2),
    (4.74, 112.6),
    (4.36, 81.4),
]


class LeakNet(nn.Module):
    """Tiny MLP: 10 -> 32 -> 16 -> 3 (nominal / leak / cavitation-pressure)."""

    def __init__(self) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(10, 32), nn.ReLU(),
            nn.Linear(32, 16), nn.ReLU(),
            nn.Linear(16, 3),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


def load_training_data() -> tuple[torch.Tensor, torch.Tensor]:
    """
    Synthetic + real. Real data lands in data/processed/latest.json (from
    ingest.py); until real ESP32 logs exist we generate labelled samples from
    the 5-node baseline with leak / cavitation / nominal patterns.
    """
    X: list[list[float]] = []
    y: list[int] = []
    for _ in range(500):
        label = random.choice([0, 0, 0, 1, 2])  # bias toward nominal
        sample: list[float] = []
        for p, f in NODES_BASE:
            if label == 1:  # leak: downstream pressure + flow down
                p -= random.uniform(0.3, 1.2)
                f -= random.uniform(5, 20)
            elif label == 2:  # cavitation / pressure anomaly: acoustic up
                p -= random.uniform(0.1, 0.5)
            sample.extend([
                p + random.uniform(-0.05, 0.05),
                f + random.uniform(-1, 1),
            ])
        X.append(sample)
        y.append(label)
    return torch.tensor(X, dtype=torch.float32), torch.tensor(y, dtype=torch.long)


def main() -> int:
    p = argparse.ArgumentParser(description="LIFE TWIN train stage")
    p.add_argument("--epochs", type=int, default=40)
    p.add_argument("--output", default=str(MODELS_DIR))
    args = p.parse_args()

    torch.manual_seed(7)
    X, y = load_training_data()
    model = LeakNet()
    opt = torch.optim.Adam(model.parameters(), lr=1e-3)
    loss_fn = nn.CrossEntropyLoss()

    model.train()
    for epoch in range(args.epochs):
        opt.zero_grad()
        out = model(X)
        loss = loss_fn(out, y)
        loss.backward()
        opt.step()
        if (epoch + 1) % 5 == 0 or epoch == 0:
            acc = (out.argmax(1) == y).float().mean().item()
            print(f"  epoch {epoch + 1:>3}/{args.epochs}  loss={loss.item():.4f}  acc={acc:.2f}")

    out_dir = Path(args.output)
    out_dir.mkdir(parents=True, exist_ok=True)
    # state_dict (weights_only-safe) — not the whole model object.
    model_path = out_dir / "leaknet.pt"
    torch.save(model.state_dict(), model_path)
    print(f"[TRAIN] Saved -> {model_path}")

    # also persist the node baseline the model was trained on, so infer.py
    # can serve the same baseline deterministically.
    meta = {
        "nodes": [{"id": f"N{i+1}", "p": p, "f": f} for i, (p, f) in enumerate(NODES_BASE)],
        "classes": ["nominal", "leak", "cavitation_pressure"],
        "epochs": args.epochs,
        "final_loss": float(loss.item()),
    }
    (PROC_DIR / "train_meta.json").write_text(json.dumps(meta, indent=2))
    print(f"[TRAIN] Meta -> {PROC_DIR / 'train_meta.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
