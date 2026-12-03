/*
 * Venture Vision Ubuntu (VVU) - Board A Hardware Firmware Signing Engine
 * Target: ESP32-C3 SuperMini V2 (Board A - Field Telemetry)
 * Hardware Crypto: mbedTLS HMAC-SHA256 via ESP32-C3 Hardware Accelerator
 *
 * SOP v3 wiring: Board A GPIO 21 (TX) -> Board B GPIO 20 (RX)
 *                Board A GPIO 20 (RX) <- Board B GPIO 21 (TX)
 * NVS: namespace "vvu_sec", key "secret" (64-char lowercase hex = 32 bytes,
 *      provisioned by tools/provision_pair.py — NEVER compiled into source).
 *
 * Security posture (fixes applied vs. the pasted draft, kept in force):
 *   1. Buffers sized: hmacResult[32], hexOut[65], coreJson[192] (the draft
 *      declared single bytes/chars — did not compile).
 *   2. NO hardcoded fallback secret. Default is "" -> the board HALTS
 *      (fail-closed UNPROVISIONED_NVS_KEY_HALT) if NVS is blank. The burned
 *      public string from the draft must never appear in any repo.
 *   3. Flash wear: seqNum lives in RAM; only boot_epoch is persisted, ONCE
 *      per boot (~28,800 NVS writes/day otherwise kills the sector in weeks).
 *      (boot_epoch, ram_seq) together remain monotonic + anti-replayable.
 *
 * NVS namespace note: "vvu_sec" (underscore), NOT "vvu-sec" — the ESP-IDF
 * nvs_partition_gen CSV tool rejects hyphens in namespace/key names, and the
 * provisioner (tools/provision_pair.py) builds the NVS image with it.
 */

#include <Arduino.h>
#include <Preferences.h>
#include "mbedtls/md.h"

#define UART_RX_PIN 20
#define UART_TX_PIN 21
#define LED_PIN     8    // Active-LOW onboard blue LED

HardwareSerial LinkSerial(1);
Preferences prefs;

String deviceSecret;
uint32_t bootEpoch = 0;
uint32_t seqNum = 1;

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

void setup() {
    Serial.begin(115200);
    LinkSerial.begin(115200, SERIAL_8N1, UART_RX_PIN, UART_TX_PIN);
    pinMode(LED_PIN, OUTPUT);
    digitalWrite(LED_PIN, HIGH);

    // Fail-closed NVS load (NO hardcoded fallback secret)
    prefs.begin("vvu_sec", false);
    deviceSecret = prefs.getString("secret", "");
    bootEpoch = prefs.getUInt("boot_epoch", 0) + 1;
    prefs.putUInt("boot_epoch", bootEpoch); // Written ONCE per boot to protect flash
    prefs.end();

    if (deviceSecret.length() < 32) {
        Serial.println("{\"error\":\"UNPROVISIONED_NVS_KEY_HALT\"}");
        while (true) {
            digitalWrite(LED_PIN, LOW); delay(80);
            digitalWrite(LED_PIN, HIGH); delay(80);
        }
    }
}

void loop() {
    float p_bar = 4.25;
    float t_c = 21.4;
    float vib_g = 0.02;
    const char* state = "PASS";

    char coreJson[192];
    snprintf(coreJson, sizeof(coreJson),
        "{\"node\":\"vvu-csi-01\",\"boot\":%lu,\"seq\":%lu,\"p_bar\":%.2f,\"t_c\":%.1f,\"vib_g\":%.2f,\"state\":\"%s\"}",
        (unsigned long)bootEpoch, (unsigned long)seqNum, p_bar, t_c, vib_g, state);

    String coreStr = String(coreJson);
    String hmacTag = signCanonicalPayload(coreStr, deviceSecret);
    String envelope = "{\"data\":" + coreStr + ",\"hmac\":\"" + hmacTag + "\"}";

    LinkSerial.println(envelope);
    Serial.println("[BOARD A TX] " + envelope);

    digitalWrite(LED_PIN, LOW);
    delay(100);
    digitalWrite(LED_PIN, HIGH);

    seqNum++;
    delay(3000);
}
