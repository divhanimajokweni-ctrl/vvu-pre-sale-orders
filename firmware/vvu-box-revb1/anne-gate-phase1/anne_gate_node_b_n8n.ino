/*
 * VVU Box Rev B.1 — Anne Gate Phase 1 — Node B (Wi-Fi / n8n / WhatsApp Bridge)
 * Target: ESP32-C3 SuperMini V2, PR700 Cols 26-33 (rotated 180, USB-C right)
 * Compiler Setting: Tools -> USB CDC On Boot -> Enabled (GPIO 18/19 console)
 * Inter-Board Link: UART1 on GPIO 20 (RX) / GPIO 21 (TX), crossed to Node A
 *
 * Before flashing, update these three lines for your network:
 *   WIFI_SSID, WIFI_PASSWORD, N8N_WEBHOOK_URL
 * (Run n8n on the same LAN, e.g. http://192.168.1.50:5678/webhook/vvu-anne-gate,
 *  to avoid ESP32 TLS certificate issues; HTTP POST fires in < 1 s.)
 *
 * Also exposes an optional HTTP push endpoint for relay-less Dahua/Hikvision
 * cameras: http://<NODE_B_IP>/camera-event
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <HTTPClient.h>

#define LED_PIN      8
#define UART_RX_PIN 20   // Crossed to Node A GPIO 21 (TX)
#define UART_TX_PIN 21   // Crossed to Node A GPIO 20 (RX)

// --- UPDATE THESE 3 LINES FOR YOUR NETWORK ---
const char* WIFI_SSID       = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD   = "YOUR_WIFI_PASSWORD";
const char* N8N_WEBHOOK_URL = "http://YOUR_N8N_IP:5678/webhook/vvu-anne-gate";

HardwareSerial LinkSerial(1);
WebServer httpListener(80); // Optional HTTP push endpoint for relay-less cameras

bool gateCurrentlyOpen = false;
unsigned long lastGateEventMs = 0;

String classifyPriority(const String &eventCode) {
  if (eventCode == "ALERT:CRITICAL_GATE_AND_CCTV") return "CRITICAL_BREACH";
  if (eventCode == "ALERT:GATE_OPEN_NO_CODE")      return "HIGH_GATE_BREACH";
  if (eventCode == "ALERT:CCTV_PERIMETER_SPOT")    return "TIER1_HOT_PERIMETER";
  if (eventCode == "ALERT:GATE_STILL_OPEN")        return "REMINDER_OPEN";
  return "INFO";
}

void forwardToN8n(const String &eventCode, const String &source) {
  String priority = classifyPriority(eventCode);
  bool grabSnapshot = eventCode.startsWith("ALERT:");

  String payload = "{\"unit\":\"VVU-AG-01\""
                   ",\"source\":\"" + source + "\""
                   ",\"event\":\"" + eventCode + "\""
                   ",\"priority\":\"" + priority + "\""
                   ",\"grab_snapshot\":" + String(grabSnapshot ? "true" : "false") +
                   ",\"rssi\":" + String(WiFi.RSSI()) + "}";

  Serial.println("[NODE B -> N8N] " + payload);

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[NODE B] WiFi offline, attempting reconnect...");
    WiFi.reconnect();
    delay(1000);
    if (WiFi.status() != WL_CONNECTED) return;
  }

  for (int attempt = 1; attempt <= 2; attempt++) {
    HTTPClient http;
    http.begin(N8N_WEBHOOK_URL);
    http.addHeader("Content-Type", "application/json");
    http.setTimeout(3000);
    int code = http.POST(payload);
    http.end();

    if (code >= 200 && code < 300) {
      Serial.printf("[NODE B] n8n POST OK (HTTP %d)\n", code);
      break;
    }
    Serial.printf("[NODE B] n8n POST attempt %d failed (HTTP %d)\n", attempt, code);
    delay(250);
  }
}

// Optional HTTP listener for Dahua/Hikvision cameras without physical relay wires
// Camera sends GET or POST to: http://<NODE_B_IP>/camera-event
void handleCameraHttpPush() {
  httpListener.send(200, "application/json", "{\"status\":\"RECEIVED\"}");
  digitalWrite(LED_PIN, LOW); delay(120); digitalWrite(LED_PIN, HIGH);

  bool correlated = gateCurrentlyOpen || (lastGateEventMs > 0 && (millis() - lastGateEventMs <= 15000UL));
  if (correlated) {
    forwardToN8n("ALERT:CRITICAL_GATE_AND_CCTV", "WIFI_CAM_PUSH");
  } else {
    forwardToN8n("ALERT:CCTV_PERIMETER_SPOT", "WIFI_CAM_PUSH");
  }
}

void setup() {
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, HIGH);

  Serial.begin(115200);
  LinkSerial.begin(115200, SERIAL_8N1, UART_RX_PIN, UART_TX_PIN);
  LinkSerial.setTimeout(150);
  delay(500);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("[NODE B] Connecting WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.print("\n[NODE B] Connected! Local IP: ");
  Serial.println(WiFi.localIP());

  httpListener.on("/camera-event", handleCameraHttpPush);
  httpListener.begin();
}

void loop() {
  httpListener.handleClient();

  if (!LinkSerial.available()) return;

  String event = LinkSerial.readStringUntil('\n');
  event.trim();
  if (event.length() == 0) return;

  // Ignore ROM boot lines if Node A resets
  if (!event.startsWith("ALERT:") && !event.startsWith("INFO:")) return;

  digitalWrite(LED_PIN, LOW); delay(120); digitalWrite(LED_PIN, HIGH);

  if (event == "ALERT:GATE_OPEN_NO_CODE" || event == "ALERT:CRITICAL_GATE_AND_CCTV") {
    gateCurrentlyOpen = true;
    lastGateEventMs = millis();
  } else if (event == "INFO:GATE_CLOSED") {
    gateCurrentlyOpen = false;
  }

  forwardToN8n(event, "UART_NODE_A");
}
