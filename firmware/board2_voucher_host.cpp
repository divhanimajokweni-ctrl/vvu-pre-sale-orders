/**
 * (c) 2026 Vaguely Vanity (Pty) Ltd t/a Venture Vision Ubuntu.
 * All Rights Reserved. Confidential, Proprietary, and Trade Secret.
 * Unauthorized copying, decompilation, or distribution is strictly prohibited.
 *
 * Venture Vision Ubuntu (VVU) — Board 2 (Host Keypad Voucher Box) Firmware
 * Proprietary architecture: see VVU_IP_PROTECTION.md (VVU-IP-2026-V1).
 * Target MCU: ESP32-C3 SuperMini V2 (Dual-Core @ 240 MHz)
 * 
 * Features:
 *  - 4x4 Keypad Matrix Ingest for 16-digit FibreTime R5/day voucher codes
 *  - Hardware-accelerated HMAC-SHA256 receipt validation via mbedTLS
 *  - 2.4 GHz ESP-NOW peer-to-peer packet ingest from Board 1 (Field Node)
 *  - 0.96" SSD1306 I2C OLED display driver (GPIO 4 SDA / GPIO 5 SCL)
 *  - Status LED signaling: GPIO 8 (Pass/Green), GPIO 9 (Alarm/Red)
 *  - Driverless USB CDC-ACM streaming over native USB (GPIO 18 D- / GPIO 19 D+)
 */

#include <Arduino.h>
#include <WiFi.h>
#include <esp_now.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "mbedtls/md.h"
#include "nvs_flash.h"
#include "nvs.h"

// -------------------------------------------------------------------
// Hardware Pin Definitions
// -------------------------------------------------------------------
#define OLED_SDA        4
#define OLED_SCL        5
#define LED_PASS_PIN    8   // Green LED (Pass / Active)
#define LED_FAIL_PIN    9   // Red LED (Fail / Alarm)

// Keypad Matrix Pins
const uint8_t ROW_NUM = 4;
const uint8_t COL_NUM = 4;
uint8_t rowPins[ROW_NUM] = {0, 1, 2, 3};
uint8_t colPins[COL_NUM] = {6, 7, 10, 20};

char keys[ROW_NUM][COL_NUM] = {
  {'1','2','3','A'},
  {'4','5','6','B'},
  {'7','8','9','C'},
  {'*','0','#','D'}
};

// -------------------------------------------------------------------
// Display & Crypto Declarations
// -------------------------------------------------------------------
#define SCREEN_WIDTH  128
#define SCREEN_HEIGHT 64
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);

// FIX (2026-12 bench build): the draft hardcoded DEVICE_SECRET as a guessable
// string in source ("VVU-KEY-2026-KARIEGA-EPISTEMIC-SECRET-KEY" — rejected,
// burned; see VVU_IP_PROTECTION.md Round-3 adjudication). The key is now
// loaded from NVS (namespace "vvu-sec", key "hmac_key") at boot, provisioned
// by firmware/vvu-box-bench (provisioner or --inject from the offline vault).
// An unprovisioned unit HALTS fail-closed — it never verifies with a weak key.
static char DEVICE_SECRET[65] = {0};  // NVS-backed HMAC key (64 hex chars)
static bool hmac_key_loaded = false;

static bool load_hmac_key_nvs() {
  nvs_handle_t h;
  if (nvs_open("vvu-sec", NVS_READONLY, &h) != ESP_OK) return false;
  size_t len = sizeof(DEVICE_SECRET) - 1;
  esp_err_t err = nvs_get_str(h, "hmac_key", DEVICE_SECRET, &len);
  nvs_close(h);
  return (err == ESP_OK && len >= 32);
}
static uint32_t last_seen_seq = 0;
static bool voucher_active = true;
static String input_buffer = "";

// Incoming ESP-NOW Telemetry Payload Structure
typedef struct __attribute__((packed)) {
  char pipe_id[16];
  uint32_t epoch;
  uint32_t seq;
  uint32_t timestamp;
  float pressure_bar;
  float temp_c;
  float vibration_g;
  char status[16];
  uint8_t hmac_sig[32];
} TelemetryPacket;

TelemetryPacket last_pkt;

// -------------------------------------------------------------------
// HMAC Verification Engine
// -------------------------------------------------------------------
bool verify_hmac(const TelemetryPacket* pkt) {
  uint8_t computed_hmac[32];
  
  // Construct canonical byte buffer (excluding signature)
  size_t data_len = sizeof(TelemetryPacket) - 32;
  
  mbedtls_md_context_t ctx;
  mbedtls_md_type_t md_type = MBEDTLS_MD_SHA256;
  
  mbedtls_md_init(&ctx);
  mbedtls_md_setup(&ctx, mbedtls_md_info_from_type(md_type), 1);
  mbedtls_md_hmac_starts(&ctx, (const unsigned char*)DEVICE_SECRET, strlen(DEVICE_SECRET));
  mbedtls_md_hmac_update(&ctx, (const unsigned char*)pkt, data_len);
  mbedtls_md_hmac_finish(&ctx, computed_hmac);
  mbedtls_md_free(&ctx);

  // Constant-time memory comparison to defeat side-channel timing attacks
  int diff = 0;
  for (int i = 0; i < 32; i++) {
    diff |= (computed_hmac[i] ^ pkt->hmac_sig[i]);
  }

  return (diff == 0);
}

// -------------------------------------------------------------------
// ESP-NOW Packet Ingest Callback
// -------------------------------------------------------------------
void OnDataRecv(const uint8_t * mac, const uint8_t *incomingData, int len) {
  if (len != sizeof(TelemetryPacket)) return;
  if (!hmac_key_loaded) return;  // fail-closed: never verify without the provisioned key

  memcpy(&last_pkt, incomingData, sizeof(TelemetryPacket));

  bool sig_valid = verify_hmac(&last_pkt);
  bool seq_valid = (last_pkt.seq > last_seen_seq);

  if (sig_valid && seq_valid) {
    last_seen_seq = last_pkt.seq;
    digitalWrite(LED_PASS_PIN, HIGH);
    digitalWrite(LED_FAIL_PIN, LOW);

    // Stream verified canonical JSON to USB CDC-ACM (/dev/ttyACM0)
    Serial.printf("{\"verified\":true,\"node\":\"%s\",\"seq\":%u,\"p_bar\":%.2f,\"temp_c\":%.1f,\"vib_g\":%.2f,\"status\":\"%s\"}\n",
                  last_pkt.pipe_id, last_pkt.seq, last_pkt.pressure_bar, 
                  last_pkt.temp_c, last_pkt.vibration_g, last_pkt.status);
  } else {
    digitalWrite(LED_PASS_PIN, LOW);
    digitalWrite(LED_FAIL_PIN, HIGH);

    Serial.printf("{\"verified\":false,\"error\":\"%s\",\"seq\":%u}\n",
                  !sig_valid ? "HMAC_MISMATCH" : "REPLAY_DETECTED", last_pkt.seq);
  }
}

// -------------------------------------------------------------------
// Keypad Matrix Scanner
// -------------------------------------------------------------------
char getKey() {
  for (uint8_t r = 0; r < ROW_NUM; r++) {
    digitalWrite(rowPins[r], LOW);
    for (uint8_t c = 0; c < COL_NUM; c++) {
      if (digitalRead(colPins[c]) == LOW) {
        delay(20); // Debounce
        while (digitalRead(colPins[c]) == LOW);
        digitalWrite(rowPins[r], HIGH);
        return keys[r][c];
      }
    }
    digitalWrite(rowPins[r], HIGH);
  }
  return 0;
}

// -------------------------------------------------------------------
// Setup & Main Loop
// -------------------------------------------------------------------
void setup() {
  Serial.begin(115200);

  // Load the provisioned HMAC key FIRST — fail-closed on any failure.
  esp_err_t nret = nvs_flash_init();
  if (nret == ESP_ERR_NVS_NO_FREE_PAGES || nret == ESP_ERR_NVS_NEW_VERSION_FOUND) {
    nvs_flash_erase();
    nret = nvs_flash_init();
  }
  hmac_key_loaded = (nret == ESP_OK) && load_hmac_key_nvs();
  if (!hmac_key_loaded) {
    Serial.println("[CRITICAL] NVS 'vvu-sec'/'hmac_key' not provisioned — HALTING (fail-closed).");
    Serial.println("           Provision with firmware/vvu-box-bench (provisioner or --inject).");
    pinMode(LED_FAIL_PIN, OUTPUT);
    digitalWrite(LED_FAIL_PIN, HIGH);
    while (true) { delay(1000); }
  }
  Serial.println("[SECURITY] Hardware HMAC key loaded from NVS.");

  pinMode(LED_PASS_PIN, OUTPUT);
  pinMode(LED_FAIL_PIN, OUTPUT);
  digitalWrite(LED_PASS_PIN, LOW);
  digitalWrite(LED_FAIL_PIN, LOW);

  // Initialize Keypad Pins
  for (uint8_t r = 0; r < ROW_NUM; r++) {
    pinMode(rowPins[r], OUTPUT);
    digitalWrite(rowPins[r], HIGH);
  }
  for (uint8_t c = 0; c < COL_NUM; c++) {
    pinMode(colPins[c], INPUT_PULLUP);
  }

  // Initialize OLED
  Wire.begin(OLED_SDA, OLED_SCL);
  if (display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("VVU VOUCHER HOST B2");
    display.println("FibreTime R5/Day Mode");
    display.println("---------------------");
    display.println("Status: READY");
    display.display();
  }

  // Initialize ESP-NOW
  WiFi.mode(WIFI_STA);
  if (esp_now_init() == ESP_OK) {
    esp_now_register_recv_cb(OnDataRecv);
  }
}

void loop() {
  char key = getKey();
  if (key) {
    if (key == '#') {
      // Validate 16-digit voucher input
      if (input_buffer.length() == 16) {
        voucher_active = true;
        display.clearDisplay();
        display.setCursor(0, 0);
        display.println("VOUCHER ACCEPTED!");
        display.println("FibreTime R5/Day: ON");
        display.printf("Code: %s\n", input_buffer.c_str());
        display.display();
      } else {
        display.clearDisplay();
        display.setCursor(0, 0);
        display.println("INVALID VOUCHER");
        display.println("Must be 16 digits");
        display.display();
      }
      input_buffer = "";
    } else if (key == '*') {
      input_buffer = "";
      display.clearDisplay();
      display.setCursor(0, 0);
      display.println("INPUT CLEARED");
      display.display();
    } else {
      input_buffer += key;
      display.clearDisplay();
      display.setCursor(0, 0);
      display.println("ENTER VOUCHER CODE:");
      display.println(input_buffer);
      display.display();
    }
  }
}
