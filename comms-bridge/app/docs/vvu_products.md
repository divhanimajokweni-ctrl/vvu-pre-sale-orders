# Venture Vision Ubuntu (VVU) — Product Catalog & Technical Specifications

## 1. VVU Box v1 (Dual-Board Edge Node)
The **VVU Box v1** is a self-contained, low-cost edge telemetry and spatial sensing node housed in a $100 \times 100 \times 40\text{ mm}$ IP54/IP65 PVC enclosure or recycled Dell Latitude chassis.

### Hardware Components:
- **Board 1 (Field Telemetry / "The Ear")**: ESP32-C3 SuperMini V2 with G1/4" pressure transducer ADC, DS18B20 temperature lead, I2S MEMS acoustic sensor, and 1S Li-ion/65Wh UPS backup.
- **Board 2 (Voucher Host / "The Mouth")**: ESP32-C3 SuperMini V2 with native USB CDC-ACM, 4x4 matrix keypad header, 0.96" SSD1306 OLED, and UART cross-link (GPIO 20/21).
- **Power & Charger**: TP4056 USB-C charger module with SPDT master power switch and $10\,\mu\text{F}$ decoupling capacitor.
- **Ethernet Subsystem**: W5500 SPI Ethernet module connected via SCK (GPIO 4), MISO (GPIO 5), MOSI (GPIO 6), CS (GPIO 7).

### Dual Sensing Subsystems:
1. **Wi-Fi CSI Spatial & Respiration Sensing**: Captures 52 OFDM subcarriers, computes motion variance (threshold $> 1.85$), and extracts respiration rate (8–28 BPM) via 0.15–0.40 Hz 2nd-order Butterworth filtering.
2. **OpenHaystack BLE Anti-Theft Tracking**: 28-byte rotated Apple Find My public key beacon (15-min key rotation) providing zero-SIM, zero-GPS crowdsourced location recovery.

## 2. VVU Comms-Bridge (Port 3021)
An ultra-lightweight, offline-first communication and RAG bridge that wakes on demand on Fly.io / local home servers.
- **Port**: 3021
- **Latency**: Sub-50ms query processing
- **Fail-Closed Resilience**: Operates uninterrupted during Eskom Stage 6 load shedding with local SQLite FTS5 index and zero-cloud fallback alerts.
