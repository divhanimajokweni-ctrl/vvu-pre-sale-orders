# Venture Vision Ubuntu (VVU) — Comms-Bridge & Knowledge System (:3021)

An ultra-lightweight, offline-first communication bridge and spatial digital twin map server.

## Key Capabilities
1. **WhatsApp 1-Sentence Safety Alerts**:
   - Responds to query inputs like `/ask?q=gate magnet failed` with a grounded 1-sentence alert and source tags.
   - **Fail-Closed Guarantee**: Never crashes, never invents prices or PINs, never returns empty strings—even if LLM or Kiwix services are offline.
2. **Integrated MapLibre GL Digital Twin Map**:
   - No Google API key required.
   - Self-hosted vector/raster tile viewer centered on South Africa (Steynsburg, Gqeberha, Kariega).
   - Embedded real-time search HUD over port 3021.
3. **Kiwix + OSM + VVU Docs RAG Pipeline**:
   - Indexes local markdown docs using SQLite FTS5.
   - Supports 313GB human knowledge dataset layout (Kiwix ZIM, Stack Overflow, OSM planet PBF).
   - Feeds small 2-3 chunk contexts to a 1.5B local model in ~4GB VRAM.
4. **Fly.io On-Demand Deployment**:
   - Auto-stops when idle to minimize resource usage.
   - Wakes instantly on incoming requests.

---

## Quickstart & Testing

### 1. Run Locally
```bash
python3 -m app.indexer
python3 -m uvicorn app.main:app --host 0.0.0.0 --port 3021
```

### 2. Verify Endpoints
- **Health Check**:
  ```bash
  curl http://localhost:3021/health
  ```

- **Edge Event Ingestion (ESP32-C3 Node B POSTs here)** — set Node B's
  `N8N_WEBHOOK_URL` to `http://<BRIDGE_IP>:3021/event`:
  ```bash
  curl -X POST http://localhost:3021/event \
    -H "Content-Type: application/json" \
    -d '{"unit":"VVU-AG-01","event":"ALERT:GATE_OPEN_NO_CODE","priority":"HIGH_GATE_BREACH","grab_snapshot":false,"rssi":-58}'
  ```
  Returns a compact <200-byte action directive:
  `{"action":"SEND_WHATSAPP_CAUTION","unit":"VVU-AG-01","total_alerts":1,"ack":true}`
  Events are appended to the local `gate_events` SQLite memory; snapshot-grabbing
  alerts are forwarded to the optional `N8N_WHATSAPP_HOOK` (never blocking the edge).

- **Ask Gate Magnet Query**:
  ```bash
  curl "http://localhost:3021/ask?q=gate%20magnet%20failed"
  ```

- **MapLibre Interactive Map UI**:
  Open `http://localhost:3021/map` or `http://localhost:3021/` in your browser.

---

## Deploying to Fly.io

1. Use `fly launch` to initialize your application environment.
2. Run `fly deploy` to deploy the application on port 3021.
