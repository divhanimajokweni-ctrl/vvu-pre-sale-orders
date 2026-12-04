/*
 * VVU Box Rev B.2 — Node A (Field Telemetry) Bidirectional UART & LED Sync Test
 * Target: ESP32-C3 SuperMini V2 (Cols 2-9, USB-C Left)
 * Compiler Setting: Tools -> USB CDC On Boot -> Enabled (GPIO 18/19 Console)
 * Inter-Board Link: UART1 on GPIO 20 (RX) / GPIO 21 (TX)
 */

#include <Arduino.h>

#define LED_PIN      8   // Supports both V2 WS2812 RGB LED and active-LOW Blue LED
#define UART_RX_PIN  20  // Wired to Node B GPIO 21 (TX) [Col 8, Row 4 -> Col 31, Row 14]
#define UART_TX_PIN  21  // Wired to Node B GPIO 20 (RX) [Col 9, Row 4 -> Col 32, Row 14]

HardwareSerial InterLink(1);

uint32_t txCount       = 0;
uint32_t okCount       = 0;
uint32_t revAckCount   = 0;
unsigned long startMs  = 0;
bool qc5Logged         = false;

void setIndicator(bool on, uint8_t r, uint8_t g, uint8_t b) {
#ifdef RGB_BUILTIN
  neopixelWrite(LED_PIN, on ? r : 0, on ? g : 0, on ? b : 0);
#else
  digitalWrite(LED_PIN, on ? LOW : HIGH);
#endif
}

void setup() {
  pinMode(LED_PIN, OUTPUT);
  setIndicator(false, 0, 0, 0);

  Serial.begin(115200);
  InterLink.begin(115200, SERIAL_8N1, UART_RX_PIN, UART_TX_PIN);
  InterLink.setTimeout(120);

  delay(500);
  while (InterLink.available()) {
    InterLink.read();
  }

  startMs = millis();
  Serial.println("{\"node\":\"A\",\"rev\":\"B.2\",\"status\":\"READY\",\"uart_rx\":20,\"uart_tx\":21}");
}

void loop() {
  txCount++;
  String pingMsg = "PING_A_" + String(txCount);

  InterLink.println(pingMsg);

  unsigned long t0 = millis();
  bool gotEcho = false;

  while (millis() - t0 < 250) {
    if (InterLink.available()) {
      String rx = InterLink.readStringUntil('\n');
      rx.trim();
      if (rx == "ECHO_" + pingMsg) {
        gotEcho = true;
      } else if (rx.startsWith("PROBE_B_")) {
        InterLink.println("ACK_" + rx);
        revAckCount++;
      }
    }
  }

  unsigned long elapsedSec = (millis() - startMs) / 1000UL;

  if (gotEcho) {
    okCount++;
    Serial.printf("{\"node\":\"A\",\"sec\":%lu,\"tx\":%lu,\"ok\":%lu,\"rev_ack\":%lu,\"link\":\"SYNC_OK\"}\n",
                  elapsedSec, (unsigned long)txCount, (unsigned long)okCount, (unsigned long)revAckCount);
    setIndicator(true, 0, 45, 0);
    delay(250);
    setIndicator(false, 0, 0, 0);
    delay(750);
  } else {
    Serial.printf("{\"node\":\"A\",\"sec\":%lu,\"tx\":%lu,\"ok\":%lu,\"link\":\"TIMEOUT\"}\n",
                  elapsedSec, (unsigned long)txCount, (unsigned long)okCount);
    for (int i = 0; i < 4; i++) {
      setIndicator(true, 55, 0, 0);
      delay(50);
      setIndicator(false, 0, 0, 0);
      delay(50);
    }
    delay(600);
  }

  if (!qc5Logged && elapsedSec >= 60) {
    qc5Logged = true;
    bool passed = (okCount >= 55 && revAckCount >= 50);
    Serial.printf("{\"gate\":\"QC-5\",\"duration_s\":%lu,\"tx\":%lu,\"ok\":%lu,\"rev_ack\":%lu,\"qc5\":\"%s\"}\n",
                  elapsedSec, (unsigned long)txCount, (unsigned long)okCount, (unsigned long)revAckCount,
                  passed ? "PASS" : "FAIL");
  }
}
