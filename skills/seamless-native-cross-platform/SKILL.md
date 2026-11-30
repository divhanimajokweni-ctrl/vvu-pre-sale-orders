---
name: seamless-native-cross-platform
description: Delivers photorealistic digital twins as seamless native applications across desktop (Windows/macOS/Linux via Tauri) and mobile (iOS/Android via Capacitor or React Native WebView) — one codebase, native binaries on every platform, with consistent photoreal rendering, sensor access, and offline operation. Use this skill whenever the agent is packaging a twin for desktop or mobile native distribution, configuring Tauri or Capacitor, setting up code-signing, optimising bundle size, handling WebGL/WebGPU preservation across platforms, or shipping an offline-capable native build. Also trigger when the user mentions "Tauri", "Electron", "Capacitor", "React Native", "Expo", "native build", "code signing", "notarisation", "App Store", "Play Store", "MSI", "DMG", "AppImage", "APK", "AAB", "IPA", "WebGL context", "WebGPU", or any packaging/distribution work. This skill rejects hosted web apps as primary surfaces, separate codebases per platform, and any native build that compromises the photoreal rendering pipeline.
---

# Seamless Native Cross-Platform · One Codebase, Every Surface

## The Constraint

A photorealistic digital twin must run natively on desktop (Windows, macOS, Linux) and mobile (iOS, Android) — without compromise to rendering quality, sensor access, or offline operation. The same codebase, the same assets, the same verifier (per SEARM Skill 2), packaged as native binaries on every platform.

The forbidden pattern is "build N native apps with N codebases" — that's how teams end up with a Swift app that lags the React Native app that lags the web app, and the photoreal rendering is different on each. The required pattern is "one web codebase, native shell per platform" — Tauri for desktop, Capacitor for mobile, with platform-specific plugins for sensor access where the WebView falls short.

## Why This Exists

The twin's value depends on its availability — a twin that only runs in Chrome on a desktop is a twin that an auditor cannot use on-site, a clinician cannot use at the bedside, and an engineer cannot use walking the plant floor. The twin must run wherever the user is, with the same rendering quality and the same access to local hardware (per SEARM Skill 4).

Native is also required for sensor access. A hosted web app cannot reliably access BLE, HealthKit, TrueDepth, or the depth camera — these require native APIs. Even the W3C Ambient Light Sensor API is gated behind permission prompts and not supported on iOS. The native shell provides the bridge.

Finally, native is required for offline operation (per SEARM Skill 2). A hosted web app requires an internet connection to load. A native app is installed locally and runs without any network — the verifier runs offline, the chain is local, the twin renders from local assets.

## When To Apply

Apply this skill whenever you are:

- Packaging a twin for desktop native distribution
- Packaging a twin for mobile native distribution
- Choosing between Tauri, Electron, Capacitor, React Native, Flutter
- Configuring code-signing and notarisation (macOS, iOS)
- Setting up App Store / Play Store submission
- Optimising bundle size for distribution
- Handling WebGL/WebGPU context preservation across platforms
- Implementing a sensor plugin (BLE, HealthKit, TrueDepth) for the native shell
- Reviewing a build that "doesn't run on this platform"

## How To Apply

### The Stack Choices

| Surface | Primary | Acceptable | Forbidden (for primary surface) |
|---|---|---|---|
| Desktop (Windows/macOS/Linux) | **Tauri 2.0** (Rust + system webview) | Electron (heavier, ~150MB binaries, bundled Chromium) | Hosted web app |
| Mobile (iOS) | **Capacitor** (WebView + native plugins) | React Native (rewrite required), Swift (separate codebase) | Hosted web app |
| Mobile (Android) | **Capacitor** (WebView + native plugins) | React Native, Kotlin (separate codebase) | Hosted web app |
| Cross-platform AR | **WebXR** (browser-native) | ARKit/ARCore via Capacitor plugins | Custom AR engines |
| Cross-platform WebGL | **WebGL 2.0** (universal) | WebGPU (newer, partial support) | Platform-specific 3D engines |

**Tauri over Electron** because:
- ~10MB binaries (vs ~150MB)
- Uses the system webview (WebKit on macOS, WebView2 on Windows, WebKitGTK on Linux) — no bundled Chromium
- Rust backend (memory safety, no GC pauses)
- Updates with the OS webview (security patches come from the OS)
- The resulting app feels native, not like a web page wrapped in chrome

**Capacitor over React Native** because:
- Capacitor wraps a WebView, so the same React/Svelte/Vue code runs in the browser and native — no rewrite
- React Native requires rewriting the UI in React Native components (different from web React)
- Capacitor provides native plugins for sensor access (BLE, HealthKit, etc.) — same API, native implementation per platform
- The trade-off: WebView rendering is slightly slower than fully native, but for a twin UI (mostly WebGL canvas + DOM overlays), this is acceptable

### Project Setup (Tauri 2.0)

```bash
# Create a Tauri 2.0 project (with the web framework of your choice)
npm create tauri-app@latest
# Choose: SolidJS / SvelteKit / Next.js / Vanilla
# Choose: TypeScript
# Choose: Tauri 2.0

# Install Tauri CLI
npm install -D @tauri-apps/cli

# Add the WebGL/WebGPU permission (for the photoreal renderer)
# src-tauri/tauri.conf.json:
# {
#   "app": {
#     "security": {
#       "capabilities": ["webgl", "webgpu"]
#     }
#   }
# }

# Run in development
npm run tauri dev

# Build native binaries
npm run tauri build
# → src-tauri/target/release/bundle/{msi,dmg,appimage}/...
```

### Project Setup (Capacitor 6+)

```bash
# In an existing web project (Next.js / Svelte / vanilla)
npm install @capacitor/core @capacitor/cli

# Initialize Capacitor
npx cap init "SEARM Twin" "com.searm.twin" --web-dir=dist

# Add platforms
npm install @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android

# Build the web assets and copy them into native projects
npm run build
npx cap copy

# Open in Xcode / Android Studio for native building
npx cap open ios       # opens Xcode
npx cap open android   # opens Android Studio
```

### Code-Signing and Notarisation

#### macOS (Tauri)

```bash
# In src-tauri/tauri.conf.json:
# {
#   "bundle": {
#     "macOS": {
#       "signingIdentity": "Developer ID Application: Your Name (XXXXXXXXXX)",
#       "entitlements": "entitlements.plist"
#     }
#   }
# }

# Build with signing
npm run tauri build

# Notarise the .app bundle
xcrun notarytool submit target/release/bundle/macos/SEARM Twin.app \
  --keychain-profile "AC_PASSWORD" \
  --wait

# Staple the notarisation ticket
xcrun stapler staple target/release/bundle/macos/SEARM Twin.app
```

#### iOS (Capacitor)

```bash
# In Xcode:
# 1. Set the Signing Team (Apple Developer account)
# 2. Set the Bundle Identifier (com.searm.twin)
# 3. Archive → Distribute App → App Store Connect

# Or via command line:
xcrun altool --upload-app \
  --type ios \
  --file SEARM-Twin.ipa \
  --apiKey XXXXXXXXXX \
  --apiIssuer YYYYYYYYYY
```

#### Android (Capacitor)

```bash
# Generate a keystore (once, store it securely)
keytool -genkey -v -keystore searm.keystore -alias searm \
  -keyalg RSA -keysize 2048 -validity 10000

# In android/app/build.gradle:
# signingConfigs {
#   release {
#     storeFile file('../../searm.keystore')
#     storePassword System.getenv('KEYSTORE_PASSWORD')
#     keyAlias 'searm'
#     keyPassword System.getenv('KEY_PASSWORD')
#   }
# }

# Build the signed AAB
cd android && ./gradlew bundleRelease
# → app/build/outputs/bundle/release/app-release.aab

# Upload to Play Console
```

### WebGL Context Preservation

The photoreal renderer (Unity HDRP via WebGL export, or three.js) needs a preserved WebGL context — otherwise, when the app goes background → foreground, the WebGL context is lost and the twin disappears.

```js
// In the WebGL context creation
const gl = canvas.getContext('webgl2', {
  antialias: true,
  preserveDrawingBuffer: true,  // required for screenshots
  powerPreference: 'high-performance',
  failIfMajorPerformanceCaveat: false,  // fall back to software if needed
  desynchronized: true,  // reduce latency
}) || canvas.getContext('webgl', { /* same options */ });

// Listen for context loss
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  console.warn('WebGL context lost — pausing renderer');
  renderer.setAnimationLoop(null);
}, false);

canvas.addEventListener('webglcontextrestored', () => {
  console.log('WebGL context restored — resuming renderer');
  // Re-init renderer state (textures, shaders, etc.)
  initRenderer();
  renderer.setAnimationLoop(animate);
}, false);
```

### Sensor Plugin Pattern

When the WebView cannot access a sensor (e.g., BLE on iOS, HealthKit, TrueDepth), implement a Capacitor plugin:

```typescript
// plugins/ble/index.ts (Capacitor plugin definition)
import { registerPlugin } from '@capacitor/core';
export const BLE = registerPlugin('BLE');

// plugins/ble/ios/Plugin.swift (iOS implementation)
import Foundation
import Capacitor
import CoreBluetooth

@objc(BLEPlugin)
public class BLEPlugin: CAPPlugin, CBCentralManagerDelegate {
  // ... native BLE implementation
}

// plugins/ble/android/Plugin.kt (Android implementation)
package com.searm.ble
import com.getcapacitor.Plugin
import com.getcapacitor.annotation.CapacitorPlugin
// ... native BLE implementation
```

The frontend calls `BLE.startScan({ services: [CUBOT_UUID] })` — same API on iOS, Android, and web (with a web fallback via `navigator.bluetooth`).

### Bundle Size Optimisation

Photoreal assets (GLB models, 4K textures, HDRIs) bloat the bundle. Strategies:

1. **Stream large assets from CDN (with local cache)** — the GLB is downloaded on first run, cached locally, and loaded from cache on subsequent runs. The native binary stays small.

2. **Use KTX2/Basis textures** — 70% smaller than JPEG for the same quality, with universal GPU support (desktop + mobile + Quest).

3. **Meshopt compression** — for GLB models, reduces file size by 50-70% with no quality loss.

4. **Split per-scene assets** — don't bundle every scene's assets into the main binary. Load on-demand when the user navigates to a scene.

5. **App thinning (iOS) / App bundles (Android)** — deliver only the assets the device needs (e.g., no 4K textures on a 720p phone).

Target bundle sizes:

| Surface | Target | Notes |
|---|---|---|
| Tauri desktop (.msi/.dmg/.AppImage) | <50MB | Binary + web bundle |
| Capacitor iOS (.ipa) | <100MB | Below App Store cellular limit |
| Capacitor Android (.aab) | <100MB | Below Play Store warning threshold |
| WebGL context (loaded over network) | <20MB initial | Stream the rest on-demand |

### Performance Budgets (Per Surface)

| Surface | FPS | Resolution | Notes |
|---|---|---|---|
| Tauri desktop (RTX 3070+) | 60-120 | 1440p-4K | Full HDRP via Unity WebGL |
| Tauri desktop (integrated GPU) | 30-60 | 1080p | Reduced post-processing |
| Capacitor iOS (iPhone 15 Pro+) | 60 | 1080p | Metal-backed WebGL2 |
| Capacitor iOS (iPhone 12+) | 30-60 | 1080p | Reduced shaders |
| Capacitor Android (Snapdragon 8 Gen 3+) | 60 | 1080p | Vulkan-backed WebGL2 |
| Capacitor Android (older) | 30 | 720p | Raster-only, no RT |

### The Offline Test

For each surface, the agent must pass:

> *Take the install artefact. Put it on a machine with no internet. Install it. Open a `chain.json` file. Run the verifier. Does it produce `✅ CHAIN INTACT`? Open the twin. Does it render with cached assets?*

If the answer is no for any surface, that surface is not shippable (per SEARM Skill 2).

For mobile, the equivalent test:

> *Put the phone in airplane mode. Open the SEARM app. Open a `chain.json` from local storage. Run the verifier. Does it produce `✅ CHAIN INTACT`? Open the twin. Does it render from cached assets?*

## Worked Examples

### Example 1 — Tauri desktop app for the IVE dashboard

The IVE dashboard (built in Next.js per the VVU build) wrapped as a Tauri desktop app:

```bash
# In the Next.js project
npm install -D @tauri-apps/cli
npx cap init # not needed; use Tauri's init instead
npm run tauri init

# Configure src-tauri/tauri.conf.json:
{
  "productName": "SEARM IVE",
  "version": "1.0.0",
  "identifier": "com.searm.ive",
  "build": {
    "beforeDevCommand": "npm run dev",
    "beforeBuildCommand": "npm run build && next export",
    "devUrl": "http://localhost:3000",
    "frontendDist": "../out"
  },
  "app": {
    "windows": [
      {
        "title": "SEARM IVE — Integrated Verification Environment",
        "width": 1600,
        "height": 1000,
        "minWidth": 1024,
        "minHeight": 768,
        "fullscreen": false,
        "resizable": true,
        "decorations": true
      }
    ],
    "security": {
      "capabilities": ["webgl", "filesystem-read"]
    }
  },
  "bundle": {
    "active": true,
    "targets": ["msi", "dmg", "appimage", "deb"],
    "icon": ["icons/icon.png"]
  }
}

# Build
npm run tauri build
# → src-tauri/target/release/bundle/{msi,dmg,appimage}/...
```

The resulting .dmg / .msi / .AppImage is a ~15MB native binary that runs the IVE dashboard offline.

### Example 2 — Capacitor mobile app with BLE plugin

```bash
# In the web project
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap init "SEARM Twin" "com.searm.twin" --web-dir=dist

# Add the BLE plugin (custom or community)
npm install @capacitor-community/ble
npx cap add ios
npx cap add android
npx cap sync

# Build and open in Xcode / Android Studio
npm run build
npx cap copy
npx cap open ios
```

In the frontend:

```js
import { BleClient } from '@capacitor-community/ble';

// Request permission (iOS prompts explicitly; Android requests on first scan)
await BleClient.requestLEScan({ services: [CUBOT_SERVICE_UUID] }, (result) => {
  console.log('BLE advertisement:', result.device.id, result.rssi);
});
```

### Example 3 — Bundle size reduction with KTX2 textures

```bash
# Convert PNG/JPEG textures to KTX2/Basis
# Use the Khronos Group's toktx tool:
# https://github.com/KhronosGroup/KTX-Software

toktx --bcmp --uastc 4 isuzu-dmax_body.ktx2 isuzu-dmax_body.png
# Output: KTX2 file, ~30% the size of the PNG

# In three.js, use the KTX2Loader
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
const ktx2Loader = new KTX2Loader();
ktx2Loader.setTranscoderPath('/basis/');
const texture = await ktx2Loader.loadAsync('./models/isuzu-dmax_body.ktx2');
material.map = texture;
```

The 4K PNG texture (12MB) becomes a 3.5MB KTX2 file — same visual quality, 70% smaller.

## Test Checklist

For each platform surface:

- [ ] **Tauri desktop (Windows/macOS/Linux)** — `.msi` / `.dmg` / `.AppImage` builds, runs offline, WebGL2 context preserved
- [ ] **Capacitor iOS** — `.ipa` builds, code-signed, notarised, App Store-ready, Metal-backed WebGL2
- [ ] **Capacitor Android** — `.aab` builds, signed, Play Store-ready, Vulkan-backed WebGL2
- [ ] **WebGL context loss** — context loss on background → foreground is handled (renderer pauses and resumes)
- [ ] **Sensor access** — BLE, GPS, compass, ambient light work via Capacitor plugins (or fall back gracefully on web)
- [ ] **Offline operation** — verifier runs offline, twin renders from cached assets
- [ ] **Bundle size** — desktop <50MB, mobile <100MB
- [ ] **Performance** — 60fps desktop, 30-60fps mobile (per device class)
- [ ] **Code signing** — macOS notarised, iOS signed, Android signed (per platform)
- [ ] **App Store / Play Store submission** — meets guidelines (no private APIs, no bundled Chromium, etc.)

## Related Skills

- **Skill 1 (Unity HDRP)** — the photoreal renderer that runs in the native shell (via Unity WebGL export or as a native plugin).
- **Skill 2 (Sketchfab 3D Pipeline)** — produces the GLB assets the native app loads.
- **Skill 3 (Cartographic Realistic UI)** — the Mapbox/MapLibre UI that runs in the native WebView.
- **Skill 4 (Physical Environment Binding)** — the sensor integrations accessed via native plugins.

## The One-Liner

> *One codebase, every surface. The same twin, the same verifier, the same chain — packaged natively for desktop and mobile, with the same photoreal rendering on each. The viewer cannot tell which platform they are on; they only know the twin is here.*
