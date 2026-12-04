# LIFE TWIN — RUNNER MANIFEST
# Project: Gqeberha-Struandale 3D PVC Pipeline Digital Twin
# Owner: Life Twin / Kariega MLOps C&C

## MISSION
A live MLOps Digital Twin that reads org data + sensors, learns leak patterns
with PyTorch, and serves predictions to a 3D frontend. The 3D page is the
Twin that shows what the model learned — no fake data when the backend is live.

## 1. REPO STRUCTURE (life-twin mini-service)
mini-services/life-twin/
├── MANIFEST.md                 (this file, copied to repo root on package)
├── src/ingest.py               (reads data/raw/*.csv + sensors -> data/processed/latest.json)
├── src/train.py                (PyTorch LeakNet -> models/leaknet.pt)
├── src/infer.py                (FastAPI on :8000 — GET /api/telemetry, POST /api/fault)
├── requirements.txt            (fastapi, uvicorn; torch optional)
├── Dockerfile                  (python:3.11-slim, exposes :8000)
├── package.json                (mini-service discoverability; scripts: dev/ingest/train/health)
├── data/raw/                   (drop org CSVs / ESP32 / iTALK-200 logs here)
├── data/processed/latest.json  (ingest output)
└── models/leaknet.pt           (train output, state_dict, weights_only-safe)

Frontend:
├── public/life-twin.html       (3D pipeline twin — Three.js, 5 nodes, HBK Mk-III)
└── public/life-twin-bridge.js  (gateway bridge: polls /api/telemetry, POSTs /api/fault)

GitHub Actions:
└── .github/workflows/mlops.yml (ingest -> train -> serve -> verify)

## 2. STACK
- Python 3.11
- torch (CPU build is fine for LeakNet), fastapi, uvicorn
- Three.js frontend (no build step — served as static HTML)

## 3. RUNNER STEPS — IN ORDER
STEP 1 - INGEST:
  Run:  python3 mini-services/life-twin/src/ingest.py --source github --source org_data --source sensors
  Must: read data/raw/*.csv + sensor baseline, output data/processed/latest.json

STEP 2 - TRAIN:
  Run:  python3 mini-services/life-twin/src/train.py --epochs 40 --output mini-services/life-twin/models/
  Must: train LeakNet (10 -> 32 -> 16 -> 3), save models/leaknet.pt (state_dict),
        log final loss + accuracy. Requires torch.

STEP 3 - SERVE:
  Run:  python3 mini-services/life-twin/src/infer.py   (FastAPI on :8000)
  Must expose:
    GET  /api/telemetry  -> {nodes:[5 x {id,name,km,p,f,aFreq,aDb,status}], faultType, model_status}
    POST /api/fault      {faultType, leakRateLs, faultKm} -> predicted nodes
    GET  /health         -> {ok, model_status}
  model_status is one of: LIVE | BASELINE_NO_MODEL | BASELINE_NO_TORCH | BASELINE_MODEL_LOAD_FAILED
  (honest — never claims a model is running when it isn't)

STEP 4 - FRONTEND:
  Serve public/life-twin.html (served by the Next.js app at /life-twin.html)
  The bridge (life-twin-bridge.js) polls /api/telemetry?XTransformPort=8000 every 2s
  and POSTs /api/fault?XTransformPort=8000 on scenario apply.
  Gateway routing: the Caddy gateway (:81) forwards ?XTransformPort=8000 to :8000.
  When the backend is offline, the twin falls back to its built-in physics (baseline).

STEP 5 - VERIFY:
  curl http://localhost:8000/api/telemetry  -> 5 nodes
  curl -X POST http://localhost:8000/api/fault -d '{"faultType":"leak","leakRateLs":6.5,"faultKm":4.6}'
       -> downstream pressures drop, N3 flagged CANDIDATE
  Open /life-twin.html in a browser -> click "Korsten Leak" -> 3D colours + pressures
       change from the backend, not Math.random.

## 4. SUCCESS CRITERIA
- Push to main -> GitHub Actions (mlops.yml) goes green
- /api/telemetry returns 5 nodes with model_status reported honestly
- Clicking LEAK in the frontend changes 3D colours + pressures from the backend
- models/leaknet.pt exists (after train step, when torch is installed)
- The twin shows a BACKEND · LIVE / BASELINE badge (never silent about model state)

## 5. INTEGRATIONS
- PyTorch: model training + inference (LeakNet)
- FastAPI: inference API on :8000
- Caddy gateway: :81 -> ?XTransformPort routing (same-origin from the browser)
- ESP32 / iTALK-200: replace ingest_sensors() placeholder with paho-mqtt subscribe
- MLflow: log every train run (optional — add to train.py in production)

## 6. AFTER BUILD — PACKAGE FOR PROSPECTS
- docs/PROSPECT.md is the plain-language client document
- Export as 2-page PDF (scripts/prospect-pdf or the pdf skill)
- No code in the prospect — only what it is, how it works, what it saves
