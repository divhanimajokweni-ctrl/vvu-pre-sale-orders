---
name: searm-cross-platform
description: Enforces the SEARM mobile-first + desktop-native cross-platform engineering constraint. SEARM must run on mobile (Android via Termux, iOS via Shortcuts/HealthKit, PWA) and desktop-native (Tauri preferred, Electron acceptable, never a hosted web app as the primary surface). Use this skill whenever the agent is choosing a cross-platform framework, packaging for distribution, integrating mobile hardware (TrueDepth, HealthKit, BLE, Camera, GPS), parsing device exports (Huawei Health CSV, Cubot BLE UUIDs), or building the desktop application shell. Also trigger when the user mentions "Tauri", "Electron", "Termux", "PWA", "HealthKit", "TrueDepth", "BLE", "Huawei Health", "Cubot", "mobile-first", "desktop-native", "Android", "iOS", or any packaging format (APK, DMG, MSI, AppImage). The skill rejects web-only or cloud-only architectures as primary SEARM surfaces.
---

# SEARM Skill 4 · Mobile-First & Desktop-Native Cross-Platform

## The Two Surfaces

SEARM has two product surfaces, and the agent must build both deliberately:

1. **Mobile-first** — for the field agent, the clinician at the bedside, the engineer walking the plant floor, the auditor on-site. Mobile is where the estate is touched (a wearable on a wrist, a BLE scan of a sensor, a TrueDepth face scan, a photo of a pipe). Mobile is where the user is *moving*. The UI must work on a 6-inch screen, in sunlight, with one hand, often with gloves.

2. **Desktop-native** — for the auditor, the analyst, the regulator, the verifier. Desktop is where chains are inspected at length, where twins are rendered large, where the verifier runs against gigabyte-scale `chain.json` files. Desktop-native means a real binary that the user installs — not a tab in Chrome.

What SEARM is **not**: a hosted web app that you log into from anywhere. That's a SaaS product, and Skill 2 forbids it.

## Why This Exists

Field operators and auditors live in different environments and need different tools. The field operator needs something that fits in a pocket, reads the local hardware, works on a spotty network, and survives a battery day. The auditor needs something that runs on their locked-down work laptop, installs without admin privileges (or with explicit admin consent), operates entirely offline, and produces verifiable output.

A web app serves neither well. The web app can't read BLE, can't reliably read HealthKit, can't survive a flaky network, and is invisible to an auditor who is not allowed to log into a third-party service. A pure mobile app, conversely, is awkward for chain inspection and impossible to run on the auditor's locked-down laptop.

The answer is: build both. Mobile-first because the estate is touched there; desktop-native because the audit happens there.

## When To Apply

Apply this skill whenever you are:

- Choosing a cross-platform framework or build system
- Packaging the application for distribution (APK, AAB, DMG, MSI, AppImage, .exe, .deb)
- Implementing a mobile hardware integration (camera, BLE, TrueDepth, HealthKit, GPS, accelerometer, NFC)
- Parsing a device-specific export format (Huawei Health CSV, Garmin FIT, Apple Health XML, Cubot BLE GATT)
- Designing the primary UI shell — what does the user see when they open the app
- Building the desktop application shell — Tauri window, Electron BrowserWindow, etc.
- Deciding between a PWA and a native app
- Reviewing a feature that assumes a specific platform

## How To Apply

### Stack Choices

| Surface | Primary | Acceptable | Forbidden (for the primary surface) |
|---|---|---|---|
| Mobile (Android) | Termux + Node.js script (the verifier and chain append run on-device) | React Native, Flutter, native Kotlin — for the UI shell | A hosted web app |
| Mobile (iOS) | Shortcuts + HealthKit (for vitals ingestion), Safari PWA for the verifier UI | React Native, Flutter — for the UI shell | A hosted web app as the only surface |
| Desktop (Windows/macOS/Linux) | **Tauri** (Rust + system webview, ~10MB binaries, no Chromium bundled) | Electron (acceptable but ~150MB binaries, bundled Chromium) | A hosted web app |
| Browser preview | A local Next.js or Vite app bound to `localhost:3000` for development only | Static HTML+JS bundle that runs from `file://` | A deployed web app at `searm.io` |
| Verifier | Pure Node.js script (`verify-chain.js`), also distributed as a single HTML file with inlined WASM | Bun, Deno — also acceptable | Anything that requires a runtime download |

**Tauri over Electron** because: smaller binaries (~10MB vs ~150MB), no bundled Chromium (uses the OS webview, which is more secure and updates with the OS), Rust backend (memory safety), and the resulting app feels native rather than like a web page wrapped in chrome.

**Termux on Android** because: it gives the user a real Linux environment on the phone. The verifier runs as `node verify-chain.js` exactly as on desktop. The chain file is a real file in `~/searm/chain.json` that the user can `cp` to their laptop. This is the killer feature: the same script, the same chain format, the same verifier, on the phone and on the laptop.

### Mobile Hardware Integrations

The pattern for any hardware integration:

1. **Detect** — `if (navigator.bluetooth)`, `if (window.HealthKit)`, `if ('FaceID' in device)`.
2. **Request permission explicitly** — never silently scan, never silently read.
3. **Read once** — get the value, sign it, append it, render it. Do not stream continuously unless the user has explicitly enabled streaming mode.
4. **Fail closed** — if the hardware is unavailable or permission denied, emit `SENSOR_ABSENT`, do not fall back to a default value.
5. **Tag the source** — every entry's `source` field names the hardware: `wearable_device`, `truedepth_camera`, `ble_cubot_v2`, `healthkit_export`.

#### Specific Integrations

**Huawei Health CSV (P40)**
- File appears at `~/HuaweiHealth/MotionPathDetail/date.csv` after export from the Huawei Health app
- Headers must be verified against the real export format (unverified per Skill 10 — `[VERIFY]`)
- Parse with `csv-parse/sync`, emit one `VITALS` entry per row, sign with the device key
- Tag `source: "huawei_health_csv_p40"` and `meta.device_id` from the file's metadata

**Cubot BLE**
- Service UUID: `[VERIFY]` — confirm via `nRF Connect` on a real device
- Scan with `navigator.bluetooth.requestLEScan`, connect, read the characteristic
- Emit `VITALS` entries with `source: "ble_cubot_v2"` and the device MAC in `meta.device_id`
- Heartbeat every 60s if no data; `SENSOR_ABSENT` if >15s silence (Skill 7)

**TrueDepth / FaceID (iOS)**
- Use the ARKit face tracking API via a Swift bridge or React Native native module
- The depth map is *not* stored — only derived metrics (HR from micro-blush, etc.)
- Tag `source: "truedepth_face_scan"` and `meta.device_id` from the device identifier
- Never store raw face data — POPIA (Skill 11) forbids storing biometric identifiers

**HealthKit (iOS)**
- Read via `react-native-health` or a Swift shortcut
- Each reading becomes a `VITALS` entry with `source: "healthkit"`
- The HealthKit export includes the source device — record it in `meta.device_id`

### Desktop Shell (Tauri)

```rust
// src-tauri/src/main.rs
fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      commands::verify_chain,
      commands::append_entry,
      commands::load_chain,
      commands::save_chain,
    ])
    .setup(|app| {
      // Bind a localhost server for the Next.js dev preview (dev only)
      #[cfg(debug_assertions)]
      {
        std::thread::spawn(|| {
          // dev server on localhost:3000
        });
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
```

The Tauri commands are the only bridge between the Rust backend and the JS frontend. The frontend is a static bundle (Vite-built React, Svelte, or vanilla). The Tauri webview loads from `tauri://localhost/` — no network.

### The Distribution Test

For each surface, the agent must pass:

> *Take the install artefact. Put it on a clean machine with no internet. Install it. Open a `chain.json`. Run the verifier. Does it produce `✅ CHAIN INTACT`?*

If the answer is no for any surface, that surface is not shippable.

For mobile, the equivalent test:

> *Take the phone into airplane mode. Open the SEARM app. Open a `chain.json` from local storage. Run the verifier. Does it produce `✅ CHAIN INTACT`?*

### Mobile-First UX Constraints

When designing the mobile UI:

- **Touch targets ≥ 44pt** (Apple HIG) / 48dp (Material). Smaller is unusable with gloves.
- **One-handed operation** — the primary actions (verify, ingest, view receipt) are reachable with the thumb on the bottom third of the screen.
- **Sunlight-readable** — high contrast (dark background, lime accent, large text). No greys-on-greys.
- **Offline indicator** — a permanent banner showing "OFFLINE" or "ONLINE" so the user always knows whether the chain is appending locally or anchored.
- **Battery-aware** — sensor polling pauses when the screen is off (unless explicitly enabled), BLE scans are batched, GPS is opportunistic.

## Worked Examples

### Example 1 — Adding a new BLE integration

**Bad:**
```js
// Scan silently in the background, log to console
navigator.bluetooth.requestLEScan({ acceptAllAdvertisements: true });
// then later, somehow read the value
```

**Good:**
```js
// 1. Detect capability
if (!navigator.bluetooth) {
  return emitSensorAbsent('ble_cubot_v2', 'BLE_NOT_SUPPORTED');
}

// 2. Request permission explicitly
const device = await navigator.bluetooth.requestDevice({
  filters: [{ services: [CUBOT_SERVICE_UUID] }],
});

// 3. Connect, read, sign, append
const server = await device.gatt.connect();
const service = await server.getPrimaryService(CUBOT_SERVICE_UUID);
const characteristic = await service.getCharacteristic(CUBOT_HR_UUID);
const value = await characteristic.readValue();

await chain.append({
  type: 'VITALS',
  source: 'ble_cubot_v2',
  metrics: { heart_rate: value.getUint8(0) },
  meta: { device_id: device.id },
});
```

### Example 2 — Choosing Tauri over Electron

**Bad (Electron):**
```json
// package.json
{
  "main": "main.js",
  "dependencies": {
    "electron": "^32.0.0"
  }
}
```
- App bundle: ~150MB (Chromium + Node + your code)
- Memory: ~200MB at idle
- Security surface: Chromium vulnerabilities inherit into your app
- Updates: Chromium updates require you to re-package

**Good (Tauri):**
```json
// src-tauri/Cargo.toml
[dependencies]
tauri = { version = "2.0", features = [] }
```
- App bundle: ~10MB (Rust + your JS bundle, uses system webview)
- Memory: ~80MB at idle
- Security surface: minimal — Rust memory safety, system webview sandboxed
- Updates: webview updates with the OS

## Test Checklist

For each platform surface:

- [ ] **Mobile (Android/Termux)** — `verify-chain.js` runs in Termux on a P40 in airplane mode; produces `✅ CHAIN INTACT`
- [ ] **Mobile (iOS/PWA)** — verifier runs in Safari from `file://`; produces `✅ CHAIN INTACT` offline
- [ ] **Desktop (Tauri)** — install the `.dmg`/`.msi`/`.AppImage` on a clean machine; verifier runs offline
- [ ] **Hardware** — every integration detects → requests permission → reads → signs → appends → fails closed if unavailable
- [ ] **Touch targets** — all primary buttons ≥ 44pt on mobile
- [ ] **Offline indicator** — visible at all times in the UI chrome
- [ ] **No silent network** — `grep -r 'fetch\|XMLHttpRequest'` in the frontend returns only user-initiated calls

## Related Skills

- **Skill 2 (Local-First)** — the cross-platform surfaces must each preserve local-first operation.
- **Skill 7 (Fail-Closed Monitoring)** — defines what happens when hardware goes silent.
- **Skill 10 (Claim Classification)** — `[VERIFY]`-tagged items above must be verified before being marked LIVE.
- **Skill 11 (POPIA/GxP)** — biometric integrations must store only derived metrics, never raw identifiers.

## The One-Liner

> *The same script, the same chain, the same verifier, on the phone in your pocket and on the laptop on the auditor's desk. Local on both. Online on neither.*
