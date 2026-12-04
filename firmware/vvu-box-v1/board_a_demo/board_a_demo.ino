/*
 * Venture Vision Ubuntu (VVU) - Board A Signer + Live Tamper Demo Trigger
 * Target: ESP32-C3 SuperMini V2 (Board A - Field Telemetry)
 *
 * Live Tamper Triggers (for the Mayoral & Advisory demonstration):
 *   1) Send "TAMPER" (or "T") in USB Serial Monitor (115200 baud)
 *      One-command trigger from any laptop terminal:
 *        echo "TAMPER" > /dev/ttyACM0
 *   2) Press the physical BOOT button (GPIO 9) on the ESP32-C3 SuperMini V2
 *
 * What happens: Board A computes a GENUINE HMAC-SHA256 signature over the real
 * payload, then flips one digit in the payload (p_bar 4.25 -> 9.25) AFTER
 * signing, and sends the tampered envelope anyway. Board B (board_b_bridge.ino)
 * recomputes the tag, catches the mismatch, and prints live on USB Serial:
 *   {"status":"REJECT","reason":"HMAC_TAMPER_DETECTED","boot":N,"seq":M}
 * followed by a triple rapid blue LED strobe, then automatic recovery to
 * VERIFIED on the next clean packet 3 seconds later.
 *
 * NVS: namespace "vvu_sec" (underscore — nvs_partition_gen rejects hyphens),
 * key "secret" — provisioned by tools/provision_pair.py, never in source.
 */

#include <Arduino.h>
#include <Preferences.h>
#include "mbedtls/md.h"

#define UART_RX_PIN   20
#define UART_TX_PIN   21
#define LED_PIN        8   // Active-LOW onboard blue LED
#define TAMPER_BTN_PIN 9   // Onboard BOOT button (Active-LOW with internal pull-up)

HardwareSerial LinkSerial(1);
Preferences prefs;

String deviceSecret;
uint32_t bootEpoch = 0;
uint32_t seqNum    = 1;
volatile bool tamperNextPacket = false;

String signCanonicalPayload(const String& payload, const String& secret) {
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

void checkTamperTriggers() {
    // 1. Check physical BOOT button (GPIO 9)
    if (digitalRead(TAMPER_BTN_PIN) == LOW) {
        tamperNextPacket = true;
    }

    // 2. Check USB Serial command ("TAMPER" or "T")
    while (Serial.available()) {
        String cmd = Serial.readStringUntil('\n');
        cmd.trim();
        cmd.toUpperCase();
        if (cmd == "TAMPER" || cmd == "T") {
            tamperNextPacket = true;
            Serial.println("[DEMO] Tamper armed -> next packet will have a 1-bit payload flip!");
        }
    }
}

void setup() {
    Serial.begin(115200);
    LinkSerial.begin(115200, SERIAL_8N1, UART_RX_PIN, UART_TX_PIN);

    pinMode(LED_PIN, OUTPUT);
    digitalWrite(LED_PIN, HIGH);
    pinMode(TAMPER_BTN_PIN, INPUT_PULLUP);

    // Fail-closed NVS secret load (namespace: vvu_sec)
    prefs.begin("vvu_sec", false);
    deviceSecret = prefs.getString("secret", "");
    bootEpoch = prefs.getUInt("boot_epoch", 0) + 1;
    prefs.putUInt("boot_epoch", bootEpoch);
    prefs.end();

    if (deviceSecret.length() < 32) {
        Serial.println("{\"error\":\"UNPROVISIONED_NVS_KEY_HALT\"}");
        while (true) {
            digitalWrite(LED_PIN, LOW);  delay(80);
            digitalWrite(LED_PIN, HIGH); delay(80);
        }
    }

    Serial.println("[BOARD A READY] Type TAMPER + Enter (or press GPIO 9 BOOT) to inject 1-bit fault.");
}

void loop() {
    // Poll triggers continuously during the 3-second window so response feels instant
    unsigned long waitStart = millis();
    while (millis() - waitStart < 3000) {
        checkTamperTriggers();
        if (tamperNextPacket) break;
        delay(20);
    }

    float p_bar = 4.25;
    float t_c   = 21.4;
    float vib_g = 0.02;
    const char* state = "PASS";

    char coreJson[192];
    snprintf(coreJson, sizeof(coreJson),
        "{\"node\":\"vvu-csi-01\",\"boot\":%lu,\"seq\":%lu,\"p_bar\":%.2f,\"t_c\":%.1f,\"vib_g\":%.2f,\"state\":\"%s\"}",
        (unsigned long)bootEpoch, (unsigned long)seqNum, p_bar, t_c, vib_g, state);

    String cleanPayload = String(coreJson);

    // Sign the clean payload first using hardware mbedTLS HMAC-SHA256
    String validHmacTag = signCanonicalPayload(cleanPayload, deviceSecret);

    String txPayload = cleanPayload;
    if (tamperNextPacket) {
        // Deliberate 1-bit / 1-digit spoof: alter p_bar "4.25" -> "9.25" AFTER signing
        txPayload.replace("\"p_bar\":4.25", "\"p_bar\":9.25");
        Serial.println("[BOARD A TAMPER INJECTED] Modified p_bar 4.25 -> 9.25 with original HMAC!");
        tamperNextPacket = false;
    }

    String envelope = "{\"data\":" + txPayload + ",\"hmac\":\"" + validHmacTag + "\"}";

    LinkSerial.println(envelope);
    Serial.println("[BOARD A TX] " + envelope);

    digitalWrite(LED_PIN, LOW);
    delay(100);
    digitalWrite(LED_PIN, HIGH);

    seqNum++;
}
