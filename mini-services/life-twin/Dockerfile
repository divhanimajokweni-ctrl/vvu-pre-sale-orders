# LIFE TWIN - FastAPI + PyTorch inference service
# Builds the MLOps inference stage that feeds the 3D twin.

FROM python:3.11-slim

WORKDIR /app

# System deps for torch CPU build (optional; skip if torch not installed)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential curl && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Source + data dirs
COPY src/ ./src/
RUN mkdir -p data/raw data/processed models

# Optional: train the model at build time (uncomment when torch is in requirements)
# RUN python3 src/ingest.py --source sensors && python3 src/train.py --epochs 40 --output models/

EXPOSE 8000

# The ingest + train stages can be run as separate runner steps (see MANIFEST.md).
# The container serves the infer API.
CMD ["python3", "src/infer.py"]
