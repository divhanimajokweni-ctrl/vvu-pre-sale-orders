# Multi-stage lightweight Dockerfile for VVU Comms-Bridge (Port 3021)
FROM python:3.12-slim AS builder

WORKDIR /app

# Prevent bytecode & buffer output
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    sqlite3 \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements and install
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source
COPY . .

# Run FTS5 indexing at build time
RUN python3 -m app.indexer

EXPOSE 3021

# Healthcheck for container runtime
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3021/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "3021"]
