/*
 * VVU Box Rev B.2 — Node B (Host / Bridge, Rotated 180) UART Responder & Prober
 * Target: ESP32-C3 SuperMini V2 (Cols 31-38, USB-C Right)
 * Compiler Setting: Tools -> USB CDC On Boot -> Enabled (GPIO 18/19 Console)
 * Inter-Board Link: UART1 on GPIO 20 (RX) / GPIO 21 (TX)
 */

#include <Arduino.h>

#define LED_PIN      8   // Supports both V2 WS2812 RGB LED and active-LOW Blue LED
#define UART_RX_PIN  20  // Wired to Node A GPIO 21 (TX) [Col 32, Row 14]
#define UART_TX_PIN  21  // Wired to Node A GPIO 20 (RX) [Col 31, Row 14]

HardwareSerial InterLink(1);

uint32_t probeSeq = 0;
uint32_t revOk    = 0;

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

  Serial.println("{\"node\":\"B\",\"rev\":\"B.2\",\"status\":\"READY\",\"uart_rx\":20,\"uart_tx\":21}");
}

void loop() {
  if (!InterLink.available()) return;

  String rx = InterLink.readStringUntil('\n');
  rx.trim();

  if (rx.startsWith("PING_A_")) {
    InterLink.println("ECHO_" + rx);

    probeSeq++;
    String probeMsg = "PROBE_B_" + String(probeSeq);
    InterLink.println(probeMsg);

    unsigned long t0 = millis();
    bool gotAck = false;
    while (millis() - t0 < 150) {
      if (InterLink.available()) {
        String ack = InterLink.readStringUntil('\n');
        ack.trim();
        if (ack == "ACK_" + probeMsg) {
          gotAck = true;
          break;
        }
      }
    }

    if (gotAck) {
      revOk++;
      Serial.printf("{\"node\":\"B\",\"bidir_ok\":%lu,\"link\":\"SYNC_OK\"}\n", (unsigned long)revOk);
      setIndicator(true, 0, 20, 55);
      delay(250);
      setIndicator(false, 0, 0, 0);
    } else {
      Serial.printf("{\"node\":\"B\",\"bidir_ok\":%lu,\"link\":\"REV_TIMEOUT\"}\n", (unsigned long)revOk);
    }
  }
}
