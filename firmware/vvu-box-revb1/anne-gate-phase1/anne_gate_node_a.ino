/*
 * VVU Box Rev B.1 — Anne Gate Phase 1 — Node A (Gate Sensor / Logic)
 * Target: ESP32-C3 SuperMini V2, PR700 Cols 6-13 (USB-C left)
 * Compiler Setting: Tools -> USB CDC On Boot -> Enabled (GPIO 18/19 console)
 * Inter-Board Link: UART1 on GPIO 20 (RX) / GPIO 21 (TX), crossed to Node B
 *
 * PR700 Rev B.1 taps (see README_REVB1.md wiring schedule):
 *   GPIO 4  <- Col 9,  Row 10 : Gate reed switch (INPUT_PULLUP, LOW = closed/magnet OK)
 *   GPIO 3  <- Col 10, Row 10 : NVR Alarm Out NO relay, active-LOW (optional, relay-less cams use Node B /camera-event)
 *   GND     <- Row 14 bus     : Common ground return
 *
 * Event vocabulary emitted on the crossed UART link:
 *   ALERT:CRITICAL_GATE_AND_CCTV  Tier 2 - gate open + camera correlated (<2% false alarms)
 *   ALERT:GATE_OPEN_NO_CODE       Gate opened without valid code (Tier 2, magnet failed/weak)
 *   ALERT:CCTV_PERIMETER_SPOT     Tier 1 - hot ~35% false-alarm band perimeter spot
 *   ALERT:GATE_STILL_OPEN         Reminder - gate open > 45 s
 *   INFO:GATE_CLOSED              Gate closed again (logged, no alert)
 */

#include <Arduino.h>

#define LED_PIN        8   // Onboard indicator LED (Active-LOW)
#define REED_PIN       4   // PR700 Col 9, Row 10 -> Gate Reed Switch (LOW = Closed, HIGH = Open)
#define CCTV_RELAY_PIN 3   // PR700 Col 10, Row 10 -> NVR Alarm Out NO (LOW = Triggered)
#define UART_RX_PIN   20   // Crossed to Node B GPIO 21 (TX)
#define UART_TX_PIN   21   // Crossed to Node B GPIO 20 (RX)

HardwareSerial LinkSerial(1);

const unsigned long CORRELATION_WINDOW_MS = 15000UL; // 15s window linking gate + camera
const unsigned long CCTV_COOLDOWN_MS      = 8000UL;  // Suppress duplicate relay chatter
const unsigned long STILL_OPEN_MS         = 45000UL; // Reminder if gate stays open > 45s

bool lastGateOpen          = false;
bool lastCctvTriggered     = false;
bool reminderSent          = false;
unsigned long gateOpenedMs = 0;
unsigned long lastCctvMs   = 0;

void blinkPulse(int count, int onMs, int offMs) {
  for (int i = 0; i < count; i++) {
    digitalWrite(LED_PIN, LOW);
    delay(onMs);
    digitalWrite(LED_PIN, HIGH);
    if (i + 1 < count) delay(offMs);
  }
}

void setup() {
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, HIGH);

  pinMode(REED_PIN, INPUT_PULLUP);
  pinMode(CCTV_RELAY_PIN, INPUT_PULLUP);

  Serial.begin(115200);
  LinkSerial.begin(115200, SERIAL_8N1, UART_RX_PIN, UART_TX_PIN);
  delay(500); // Flush ROM boot chatter
  Serial.println("{\"node\":\"A\",\"role\":\"DUAL_GATE_CCTV_SENSOR\",\"status\":\"READY\"}");
}

void loop() {
  // 1. Debounce Gate Reed Switch (GPIO 4)
  bool g1 = (digitalRead(REED_PIN) == HIGH);
  delay(35);
  bool g2 = (digitalRead(REED_PIN) == HIGH);
  bool gateOpen = (g1 == g2) ? g1 : lastGateOpen;

  // 2. Read NVR Alarm Relay (GPIO 3, Active-LOW)
  bool cctvTriggered = (digitalRead(CCTV_RELAY_PIN) == LOW);
  unsigned long now = millis();

  // Event A: Gate transitions CLOSED -> OPEN
  if (gateOpen && !lastGateOpen) {
    gateOpenedMs = now;
    reminderSent = false;

    // Check if CCTV already spotted someone within the last 15 seconds
    if (lastCctvMs > 0 && (now - lastCctvMs <= CORRELATION_WINDOW_MS)) {
      LinkSerial.println("ALERT:CRITICAL_GATE_AND_CCTV");
      Serial.println("[NODE A] -> ALERT:CRITICAL_GATE_AND_CCTV (Cam preceded gate)");
      blinkPulse(3, 100, 80);
    } else {
      LinkSerial.println("ALERT:GATE_OPEN_NO_CODE");
      Serial.println("[NODE A] -> ALERT:GATE_OPEN_NO_CODE");
      blinkPulse(2, 150, 100);
    }
  }

  // Event B: NVR Alarm Relay closes (Camera spots human/motion)
  if (cctvTriggered && !lastCctvTriggered) {
    if (now - lastCctvMs >= CCTV_COOLDOWN_MS) {
      lastCctvMs = now;
      bool gateRecentlyOpened = gateOpen || (gateOpenedMs > 0 && (now - gateOpenedMs <= CORRELATION_WINDOW_MS));

      if (gateRecentlyOpened) {
        LinkSerial.println("ALERT:CRITICAL_GATE_AND_CCTV");
        Serial.println("[NODE A] -> ALERT:CRITICAL_GATE_AND_CCTV (Gate + Cam correlated)");
        blinkPulse(3, 100, 80);
      } else {
        // Tier-1 hot-sensitivity (~35% false-alarm band) perimeter spot
        LinkSerial.println("ALERT:CCTV_PERIMETER_SPOT");
        Serial.println("[NODE A] -> ALERT:CCTV_PERIMETER_SPOT");
        blinkPulse(1, 200, 0);
      }
    }
  }

  // Event C: Gate left open > 45 seconds
  if (gateOpen && !reminderSent && (now - gateOpenedMs >= STILL_OPEN_MS)) {
    reminderSent = true;
    LinkSerial.println("ALERT:GATE_STILL_OPEN");
    Serial.println("[NODE A] -> ALERT:GATE_STILL_OPEN");
  }

  // Event D: Gate closed again
  if (!gateOpen && lastGateOpen) {
    LinkSerial.println("INFO:GATE_CLOSED");
    Serial.println("[NODE A] -> INFO:GATE_CLOSED");
  }

  lastGateOpen      = gateOpen;
  lastCctvTriggered = cctvTriggered;
  delay(40);
}
