#!/usr/bin/env bash
# ==============================================================================
# VVU Security Sentinel & God's-Eye Perimeter CV Pipeline Startup Script
# File: Kariega/sentinel/run_sentinel.sh
# ==============================================================================

set -e

SENTINEL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SENTINEL_DIR"

echo "=============================================================================="
echo "    VVU SECURITY SENTINEL & GOD'S-EYE PERIMETER CV PIPELINE"
echo "=============================================================================="

# 1. Ensure required directories exist
mkdir -p "$SENTINEL_DIR/config" "$SENTINEL_DIR/snapshots" "$SENTINEL_DIR/tests"

# 2. Check calibration config
if [ ! -f "$SENTINEL_DIR/config/zones.json" ]; then
    echo "[!] zones.json not found. Running calibration utility..."
    python3 calibrate_zone.py
fi

# 3. Default Environment Variables
export COMMS_BRIDGE_URL="${COMMS_BRIDGE_URL:-http://127.0.0.1:3021/event}"
export INGESTION_URL="${INGESTION_URL:-http://127.0.0.1:3013/api/ingest}"
export ENGINE_URL="${ENGINE_URL:-http://127.0.0.1:3012/api/worm/append}"

echo "[+] Starting Kariega Security Sentinel Engine..."
echo "    - Camera ID: CAM-01"
echo "    - Config:    $SENTINEL_DIR/config/zones.json"
echo "    - Snapshots: $SENTINEL_DIR/snapshots"
echo "    - Bridge:    $COMMS_BRIDGE_URL"

python3 detector.py "$@"

# 4. Loopback shared secret (Engineering Audit Part 2, Finding #4).
# Export VVU_SERVICE_TOKEN in the environment before starting the house services
# so detector POSTs carry the X-VVU-Token header.
if [ -n "$VVU_SERVICE_TOKEN" ]; then
    echo "    - Token:    X-VVU-Token attached (VVU_SERVICE_TOKEN is set)"
else
    echo "    - Token:    WARNING VVU_SERVICE_TOKEN not set — house POSTs are unauthenticated"
fi
