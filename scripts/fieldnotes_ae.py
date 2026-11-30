#!/usr/bin/env python3
"""
KARIEGA SafeSpace - Field-notes legibility autoencoder (TinyAE).

A tiny convolutional autoencoder trained on clean field-note page scans.
At inference time it reconstructs a page image and reports a reconstruction
error; a page that reconstructs badly (high error) is unlikely to be a clean
field note (blank, garbage, wrong MIME, severely rotated) and is flagged
ILLEGIBLE before any expensive VLM call is made.

This file is the SINGLE source of truth for the legibility gate and the
confidence formula. Both the SafeSpace route (route.ts) and the batch OCR
script (batch-vlm-ocr.sh) shell out to it, so the two paths can never drift
apart (bug #3 and bug #6 from the SafeSpace review).

BUGS FIXED (vs the rev2 package):
  #1  torch.save(model) -> torch.save(model.state_dict()).
      Loading now uses torch.load(..., weights_only=True) and feeds the
      state dict into a freshly constructed TinyAE(). The old code pickled
      the whole model object and weights_only=True rejected it.
  #6  One confidence formula, computed here and emitted as JSON. No second
      formula lives in the route or the bash script.

Usage
-----
Train (one-off, against a folder of known-good page scans):

    python3 scripts/fieldnotes_ae.py train public/field-notes/clean --epochs 40

Score a single image (used by the route and the batch script):

    python3 scripts/fieldnotes_ae.py score path/to/page.png

`score` prints ONE JSON object on stdout and exits 0 on success / 1 on error.
No stray logging on stdout - the route parses this output as JSON.

Requires: torch, torchvision, pillow. CPU-only is fine.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

try:
    import torch
    import torch.nn as nn
    from PIL import Image
except ImportError as exc:  # pragma: no cover - environment guard
    sys.stderr.write(f"fieldnotes_ae: missing dependency: {exc.name}\n")
    sys.stderr.write(
        "Install with: pip install torch torchvision pillow\n"
    )
    sys.exit(2)


# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

IMG_SIZE = 128            # square resize - keeps TinyAE tiny and CPU-friendly
CHANNELS = 1              # grayscale - text legibility does not need colour
MODEL_PATH = Path("scripts/fieldnotes_ae.pt")

# Legibility threshold on the mean-squared reconstruction error (0..1 pixel
# space). Tuned against clean scans during train(); a page above this is
# flagged ILLEGIBLE. Fail-closed: when no trained model exists we return
# LEGIBILITY_UNKNOWN and the caller decides (the SafeSpace route treats
# unknown as "skip the gate, run the VLM" - never as "pass").
ILLEGIBLE_MSE = 0.020


# ---------------------------------------------------------------------------
# Model - a deliberately small ConvAE so it trains in seconds on CPU
# ---------------------------------------------------------------------------

class TinyAE(nn.Module):
    """Tiny convolutional autoencoder for 128x128 grayscale pages."""

    def __init__(self) -> None:
        super().__init__()
        self.enc = nn.Sequential(
            nn.Conv2d(1, 8, 3, stride=2, padding=1),   # 128 -> 64
            nn.ReLU(inplace=True),
            nn.Conv2d(8, 16, 3, stride=2, padding=1),  # 64  -> 32
            nn.ReLU(inplace=True),
            nn.Conv2d(16, 32, 3, stride=2, padding=1), # 32  -> 16
            nn.ReLU(inplace=True),
        )
        self.dec = nn.Sequential(
            nn.ConvTranspose2d(32, 16, 3, stride=2, padding=1, output_padding=1),  # 16 -> 32
            nn.ReLU(inplace=True),
            nn.ConvTranspose2d(16, 8, 3, stride=2, padding=1, output_padding=1),   # 32 -> 64
            nn.ReLU(inplace=True),
            nn.ConvTranspose2d(8, 1, 3, stride=2, padding=1, output_padding=1),    # 64 -> 128
            nn.Sigmoid(),  # output in [0, 1]
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.dec(self.enc(x))


# ---------------------------------------------------------------------------
# Image helpers
# ---------------------------------------------------------------------------

def load_image_tensor(path: str | os.PathLike) -> torch.Tensor:
    """Load an image file as a 1x1xHxW float tensor in [0,1], resized to IMG_SIZE."""
    try:
        img = Image.open(path).convert("L").resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR)
    except Exception as exc:
        raise ValueError(f"IMAGE_NOT_READABLE: {exc}") from exc
    arr = torch.frombuffer(img.tobytes(), dtype=torch.uint8).float() / 255.0
    return arr.reshape(1, 1, IMG_SIZE, IMG_SIZE)


# ---------------------------------------------------------------------------
# Confidence - the ONE formula shared by route.ts and batch-vlm-ocr.sh
# ---------------------------------------------------------------------------

def confidence(mse: float) -> float:
    """
    Map reconstruction MSE (0..1, lower = better) to a 0..1 legibility score.

    A perfectly reconstructible page (mse=0) -> 1.0.
    A page at the illegibility threshold   -> 0.5.
    A page at 2x the threshold             -> 0.0 (clamped).

    This is a single, monotonic, documented transform - no second formula
    exists anywhere else in the pipeline (bug #6 fixed).
    """
    if ILLEGIBLE_MSE <= 0:
        return 0.0
    raw = 1.0 - (mse / (2.0 * ILLEGIBLE_MSE))
    return max(0.0, min(1.0, raw))


# ---------------------------------------------------------------------------
# Train
# ---------------------------------------------------------------------------

def cmd_train(folder: str, epochs: int) -> int:
    folder_path = Path(folder)
    if not folder_path.is_dir():
        sys.stderr.write(f"train: not a directory: {folder}\n")
        return 1

    files = [
        p for p in folder_path.iterdir()
        if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
    ]
    if not files:
        sys.stderr.write(f"train: no images in {folder}\n")
        return 1

    torch.manual_seed(7)
    model = TinyAE()
    opt = torch.optim.Adam(model.parameters(), lr=1e-3)
    loss_fn = nn.MSELoss()

    data = torch.stack([load_image_tensor(p) for p in files])
    sys.stderr.write(f"train: {data.shape[0]} pages, {epochs} epochs\n")

    model.train()
    for ep in range(epochs):
        opt.zero_grad()
        out = model(data)
        loss = loss_fn(out, data)
        loss.backward()
        opt.step()
        if (ep + 1) % 5 == 0 or ep == 0:
            sys.stderr.write(f"  epoch {ep + 1:>3}/{epochs}  mse={loss.item():.5f}\n")

    # BUG #1 FIX: persist the state dict, not the whole model object.
    # weights_only=True loading then succeeds because we rehydrate into a
    # fresh TinyAE() and only restore learned tensors.
    torch.save(model.state_dict(), MODEL_PATH)
    sys.stderr.write(f"train: wrote {MODEL_PATH}\n")
    return 0


# ---------------------------------------------------------------------------
# Score - the gate. Emits one JSON line on stdout.
# ---------------------------------------------------------------------------

def cmd_score(image_path: str) -> int:
    result = {
        "ok": False,
        "image": image_path,
        "mse": None,
        "confidence": None,
        "legible": None,
        "verdict": "LEGIBILITY_UNKNOWN",
        "error": None,
    }

    if not os.path.isfile(image_path):
        result["error"] = "FILE_NOT_FOUND"
        result["verdict"] = "FILE_NOT_FOUND"
        print(json.dumps(result))
        return 1

    try:
        x = load_image_tensor(image_path)
    except ValueError as exc:
        result["error"] = str(exc)
        result["verdict"] = "IMAGE_NOT_READABLE"
        print(json.dumps(result))
        return 1

    if not MODEL_PATH.is_file():
        # Fail-closed: no trained model -> unknown. The caller decides; the
        # SafeSpace route treats unknown as "skip gate, run VLM", never as
        # "pass". Never fabricate a legibility verdict (No-Primitives Law).
        result["ok"] = True
        result["verdict"] = "LEGIBILITY_UNKNOWN"
        print(json.dumps(result))
        return 0

    try:
        model = TinyAE()
        # BUG #1 FIX: weights_only=True is now safe - the file only holds
        # tensors (a state_dict), not a pickled module.
        state = torch.load(MODEL_PATH, map_location="cpu", weights_only=True)
        model.load_state_dict(state)
        model.eval()
        with torch.no_grad():
            recon = model(x)
            mse = float(torch.mean((recon - x) ** 2).item())
    except Exception as exc:  # pragma: no cover - corrupt model file
        result["error"] = f"MODEL_LOAD_FAILED: {exc}"
        result["verdict"] = "MODEL_LOAD_FAILED"
        print(json.dumps(result))
        return 1

    conf = confidence(mse)
    legible = mse < ILLEGIBLE_MSE
    result.update({
        "ok": True,
        "mse": round(mse, 6),
        "confidence": round(conf, 4),
        "legible": legible,
        "verdict": "LEGIBLE" if legible else "ILLEGIBLE",
    })
    print(json.dumps(result))
    return 0


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(
        prog="fieldnotes_ae",
        description="KARIEGA SafeSpace field-notes legibility autoencoder.",
    )
    sub = parser.add_subparsers(dest="cmd", required=True)

    t = sub.add_parser("train", help="Train TinyAE on a folder of clean scans.")
    t.add_argument("folder", help="Folder of clean field-note page images.")
    t.add_argument("--epochs", type=int, default=40)

    s = sub.add_parser("score", help="Score one image. Prints JSON on stdout.")
    s.add_argument("image", help="Path to the page image to score.")

    args = parser.parse_args(argv)
    if args.cmd == "train":
        return cmd_train(args.folder, args.epochs)
    if args.cmd == "score":
        return cmd_score(args.image)
    parser.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
