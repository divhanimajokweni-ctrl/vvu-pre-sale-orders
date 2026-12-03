# VVU Box v1 (Rev B1) — Hardware Firmware & Pinout README

## Hardware Target
- Microcontroller: Dual ESP32-C3 SuperMini V2 (RISC-V 32-bit single-core @ 160MHz, 400KB SRAM, 4MB Flash)
- PCB Revision: Rev B1 Stacked Board Substrate

## Physical Pinout Matrix

### Board 1 (Field Telemetry Node / "The Ear"):
- `GPIO 0`: ADC1_CH0 — G1/4" Pressure Transducer Signal (0.5V - 4.5V scaled)
- `GPIO 1`: OneWire Bus — DS18B20 Temperature Lead (4.7kΩ pullup)
- `GPIO 2`: I2S SD — MEMS Acoustic Microphone Data
- `GPIO 3`: I2S WS / SCK
- `GPIO 4`: SPI SCK — W5500 Ethernet Module
- `GPIO 5`: SPI MISO — W5500 Ethernet Module
- `GPIO 6`: SPI MOSI — W5500 Ethernet Module
- `GPIO 7`: SPI CS — W5500 Ethernet Module
- `GPIO 8`: Onboard Blue LED (Active-LOW Heartbeat)
- `GPIO 20`: Hardware UART RX (Cross-linked to Board 2 GPIO 21 TX)
- `GPIO 21`: Hardware UART TX (Cross-linked to Board 2 GPIO 20 RX)

### Board 2 (Voucher Host & Bridge / "The Mouth"):
- `GPIO 8`: Onboard Blue LED
- `GPIO 9`: Boot Button / User Input
- `GPIO 18`: I2C SDA — 0.96" SSD1306 OLED Display (0x3C)
- `GPIO 19`: I2C SCL — 0.96" SSD1306 OLED Display (0x3C)
- `GPIO 20`: Hardware UART RX (Cross-linked to Board 1 GPIO 21 TX)
- `GPIO 21`: Hardware UART TX (Cross-linked to Board 1 GPIO 20 RX)

## Diagnostic Heartbeat
When powered on, both onboard blue LEDs (GPIO 8) blink in synchronized 1 Hz pulses to indicate 5V rail health and active cross-link communication.
