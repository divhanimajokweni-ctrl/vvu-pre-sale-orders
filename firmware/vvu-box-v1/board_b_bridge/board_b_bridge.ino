/*
 * Venture Vision Ubuntu (VVU) - Board B Host Verifier & Bridge
 * Target: ESP32-C3 SuperMini V2 (Board B - Voucher Host / Bridge)
 * Function: Receives Board A UART JSON stream (GPIO 20/21), verifies
 *           mbedTLS HMAC-SHA256 tag in constant time, enforces monotonic
 *           (boot, seq) anti-replay counters, and forwards verified frames
 *           over USB Serial (and optional Wi-Fi HTTP POST).
 *
 * NVS: namespace "vvu_sec" (underscore — nvs_partition_gen rejects hyphens),
 *      key "secret" — the SAME 32-byte shared secret provisioned onto Board A
 *      by tools/provision_pair.py. Loaded READ-ONLY here (true = readonly).
 *
 * Verified outputs on USB Serial:
 *   {"status":"VERIFIED","auth":"HMAC-SHA256","boot":N,"seq":M,"payload":{...}}
 *   {"status":"REJECT","reason":"HMAC_TAMPER_DETECTED", ...}   (triple LED strobe)
 *   {"status":"REJECT","reason":"REPLAY_SEQ_DETECTED", ...}
 *   {"status":"REJECT","reason":"MALFORMED_ENVELOPE"}
 *
 * Wi-Fi uplink: leave WIFI_SSID empty for the USB-only bench demo (the demo
 * must not depend on venue Wi-Fi). INGEST_URL must be a complete URL when set.
 */

#include <Arduino.h>
#include <Preferences.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include "mbedtls/md.h"

#define UART_RX_PIN 20
#define UART_TX_PIN 21
#define LED_PIN     8    // Active-LOW onboard blue LED

// Optional Wi-Fi Uplink (leave WIFI_SSID empty for USB-only bench demo)
const char* WIFI_SSID     = "";
const char* WIFI_PASSWORD = "";
const char* INGEST_URL    = "";  // e.g. "http://192.168.1.50:3012/business/append"

HardwareSerial LinkSerial(1);
Preferences prefs;

String sharedSecret;
uint32_t lastBootEpoch = 0;
uint32_t lastSeqNum    = 0;

// Constant-time hex string comparison (blocks timing side-channels)
bool constantTimeEquals(const String& a, const String& b) {
    if (a.length() != b.length()) return false;
    uint8_t diff = 0;
    for (size_t i = 0; i < a.length(); i++) {
        diff |= (uint8_t)a[i] ^ (uint8_t)b[i];
    }
    return diff == 0;
}

String computeHmacSha256Hex(const String& payload, const String& secret) {
    byte hmacResult[32];
    mbedtls_md_context_t ctx;
    mbedtls_md_init(&ctx);
    mbedtls_md_setup(&ctx, mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), 1);
    mbedtls_md_hmac_starts(&ctx, (const unsigned char*)secret.c_str(), secret.length());
    mbedtls_md_hmac_update(&ctx, (const unsigned char*)payload.c_str(), payload.length());
    mbedtls_md_hmac_finish(&ctx, hmacResult);
    mbedtls_md_free(&ctx);

    char hexOut[65];
    for (int i = 0; i < 32; i++) {
        sprintf(hexOut + (i * 2), "%02x", hmacResult[i]);
    }
    hexOut[64] = '\0';
    return String(hexOut);
}

// Extracts exact raw JSON object substring for "data":{...} so byte-for-byte signing matches
bool extractEnvelopeFields(const String& line, String& rawDataObj, String& rxHmac, uint32_t& bootOut, uint32_t& seqOut) {
    int dataKeyIdx = line.indexOf("\"data\":{");
    int hmacKeyIdx = line.indexOf(",\"hmac\":\"");
    if (dataKeyIdx < 0 || hmacKeyIdx < 0 || hmacKeyIdx <= dataKeyIdx) return false;

    rawDataObj = line.substring(dataKeyIdx + 7, hmacKeyIdx); // Exact {...} substring

    int hmacValStart = hmacKeyIdx + 9;
    int hmacValEnd = line.indexOf("\"", hmacValStart);
    if (hmacValEnd < 0) return false;
    rxHmac = line.substring(hmacValStart, hmacValEnd);

    // Parse "boot":N and "seq":N for monotonic anti-replay check
    int bootIdx = rawDataObj.indexOf("\"boot\":");
    int seqIdx  = rawDataObj.indexOf("\"seq\":");
    if (bootIdx < 0 || seqIdx < 0) return false;

    bootOut = (uint32_t)rawDataObj.substring(bootIdx + 7).toInt();
    seqOut  = (uint32_t)rawDataObj.substring(seqIdx + 6).toInt();
    return true;
}

void forwardOverWifiIfConnected(const String& verifiedJson) {
    if (strlen(WIFI_SSID) == 0 || strlen(INGEST_URL) == 0 || WiFi.status() != WL_CONNECTED) return;
    HTTPClient http;
    http.begin(INGEST_URL);
    http.addHeader("Content-Type", "application/json");
    http.POST(verifiedJson);
    http.end();
}

void setup() {
    Serial.begin(115200);
    LinkSerial.begin(115200, SERIAL_8N1, UART_RX_PIN, UART_TX_PIN);
    LinkSerial.setTimeout(150);

    pinMode(LED_PIN, OUTPUT);
    digitalWrite(LED_PIN, HIGH); // Active-LOW OFF

    // Fail-closed NVS secret load (must match Board A's provisioned secret)
    prefs.begin("vvu_sec", true);
    sharedSecret = prefs.getString("secret", "");
    prefs.end();

    if (sharedSecret.length() < 32) {
        Serial.println("{\"status\":\"FATAL\",\"error\":\"UNPROVISIONED_NVS_KEY_HALT\"}");
        while (true) {
            digitalWrite(LED_PIN, LOW);  delay(80);
            digitalWrite(LED_PIN, HIGH); delay(80);
        }
    }

    if (strlen(WIFI_SSID) > 0) {
        WiFi.mode(WIFI_STA);
        WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }

    Serial.println("{\"status\":\"READY\",\"role\":\"BOARD_B_VERIFIER_BRIDGE\",\"uart_rx\":20,\"uart_tx\":21}");
}

void loop() {
    if (!LinkSerial.available()) return;

    String line = LinkSerial.readStringUntil('\n');
    line.trim();
    if (line.length() == 0) return;

    // Support bench self-test ping frame (QC-4 / VVU_PING-VVU_PONG handshake)
    if (line == "VVU_PING") {
        LinkSerial.println("VVU_PONG");
        digitalWrite(LED_PIN, LOW); delay(100); digitalWrite(LED_PIN, HIGH);
        return;
    }

    String rawDataObj, rxHmac;
    uint32_t bootEpoch = 0, seqNum = 0;

    if (!extractEnvelopeFields(line, rawDataObj, rxHmac, bootEpoch, seqNum)) {
        Serial.println("{\"status\":\"REJECT\",\"reason\":\"MALFORMED_ENVELOPE\"}");
        return;
    }

    // 1. Verify HMAC-SHA256 tag in constant time
    String expectedHmac = computeHmacSha256Hex(rawDataObj, sharedSecret);
    if (!constantTimeEquals(expectedHmac, rxHmac)) {
        Serial.println("{\"status\":\"REJECT\",\"reason\":\"HMAC_TAMPER_DETECTED\",\"boot\":" +
                       String(bootEpoch) + ",\"seq\":" + String(seqNum) + "}");
        // Triple rapid flash on tamper rejection
        for (int i = 0; i < 3; i++) {
            digitalWrite(LED_PIN, LOW); delay(40); digitalWrite(LED_PIN, HIGH); delay(40);
        }
        return;
    }

    // 2. Enforce strict monotonic (boot, seq) anti-replay check
    bool isMonotonic = (bootEpoch > lastBootEpoch) ||
                       (bootEpoch == lastBootEpoch && seqNum > lastSeqNum);
    if (!isMonotonic) {
        Serial.println("{\"status\":\"REJECT\",\"reason\":\"REPLAY_SEQ_DETECTED\",\"boot\":" +
                       String(bootEpoch) + ",\"seq\":" + String(seqNum) + "}");
        return;
    }

    lastBootEpoch = bootEpoch;
    lastSeqNum    = seqNum;

    // 3. Emit clean verified status line over USB Serial & optional Wi-Fi uplink
    String verifiedOut = "{\"status\":\"VERIFIED\",\"auth\":\"HMAC-SHA256\",\"boot\":" +
                         String(bootEpoch) + ",\"seq\":" + String(seqNum) +
                         ",\"payload\":" + rawDataObj + "}";

    Serial.println(verifiedOut);
    forwardOverWifiIfConnected(verifiedOut);

    // Clean 100 ms pulse mirroring Board A's transmission
    digitalWrite(LED_PIN, LOW);
    delay(100);
    digitalWrite(LED_PIN, HIGH);
}
