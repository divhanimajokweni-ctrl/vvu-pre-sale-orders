---
name: physical-environment-binding
description: 'Binds the digital twin to the real physical environment — GPS, compass, ambient light, depth camera, IMU, weather, time-of-day sun, ARKit/ARCore spatial tracking, live sensor streams. The twin responds to the real world — real shadows fall on the digital model when the user holds up their phone; twin lighting matches room ambient light; camera bearing matches user compass heading. Use this skill whenever the agent is implementing environment-aware twin rendering, AR features, sensor-driven UI, GPS-anchored twins, time-of-day sun matching, or any feature where the digital surface responds to the physical world. Also trigger when the user mentions "ARKit", "ARCore", "ambient light", "compass", "GPS", "IMU", "accelerometer", "gyroscope", "magnetometer", "spatial tracking", "world tracking", "sun position", "weather API", "depth camera", "TrueDepth", "LiDAR", or any environment-aware feature. Rejects twins that ignore the physical context and AR features that do not respect the user actual physical environment.'
---

# Physical Environment Binding · Environment-Aware Digital Twins

## The Constraint

A digital twin is more than a 3D model — it is a 3D model that *knows where it is, when it is, and what is around it*. The twin's lighting should match the actual sun position at the user's lat/lng/time. The twin's reflections should match the user's actual ambient light. The twin's camera should match the user's actual compass heading. When the user moves their phone, the twin should respond. When the user walks around the twin in AR, the twin should stay anchored to the real ground.

This is what separates a digital twin from a 3D render. A 3D render is the same every time you look at it. A digital twin is different at noon vs. midnight, different in summer vs. winter, different in Johannesburg vs. Cape Town, different when the user is standing in front of it vs. looking at it from across the room.

The physical environment binding is the discipline of wiring the twin to the real world's signals: GPS for location, compass for heading, ambient light for brightness, time-of-day for sun position, IMU for orientation, depth camera for AR occlusion.

## Why This Exists

A twin that ignores its physical context is a render. A twin that responds to its physical context is a presence — it feels like the real thing is in the room with the user. This is the difference between a CAD model on a screen and an AR hologram of a pump that the user can walk around and inspect from any angle. The latter is what the VVU/SEARM vision calls for — the estate rendered as a twin that you cannot tell from the real thing.

The signals are all available on modern devices:
- GPS (5-10m accuracy on phones, sub-meter with RTK)
- Compass (magnetometer, 1-2° accuracy with calibration)
- Ambient light sensor (lux, on most phones)
- IMU (accelerometer + gyroscope, 1000Hz)
- Depth camera (TrueDepth on iPhone, LiDAR on iPad Pro / iPhone Pro)
- Time of day (system clock, accurate to ms)
- Weather API (real-time conditions for the user's location)
- ARKit (iOS) / ARCore (Android) for full 6DOF world tracking

Wiring these to the twin's rendering is the work of this skill.

## When To Apply

Apply this skill whenever you are:

- Building an AR feature (the twin appears in the user's real environment)
- Implementing time-of-day sun matching (the twin's lighting matches the real sun)
- Anchoring a twin to a GPS location
- Implementing compass-driven camera bearing
- Using the ambient light sensor to drive twin exposure
- Implementing AR occlusion (real objects occlude the twin)
- Building a "walk around the twin" feature (the user physically moves around the virtual model)
- Integrating weather data into the twin (rain, fog, snow, cloud cover)
- Using the depth camera for surface detection (the twin sits on a real table)

## How To Apply

### The Signal Stack

| Signal | Source | Accuracy | Use |
|---|---|---|---|
| GPS | `navigator.geolocation` / `CLLocationManager` / `FusedLocationProvider` | 5-10m (phone), <1m (RTK) | Anchor the twin to its real location |
| Compass (heading) | `navigator.compass` / `CLHeading` / `SensorManager` | 1-2° (calibrated) | Match camera bearing to user's facing direction |
| Ambient light | `AmbientLightSensor` (W3C) / `UIScreen.brightness` (iOS) / `SensorManager` (Android) | ±10 lux | Match twin exposure to room brightness |
| IMU (orientation) | `DeviceOrientationEvent` / `CMMotionManager` / `SensorManager` | 1° (after Kalman filtering) | Drive twin camera from phone orientation |
| Time of day | `Date.now()` | <1ms | Position the sun, moon, stars |
| Weather | Open-Meteo / OpenWeather API | 1km grid, 5-min updates | Drive rain, fog, cloud cover |
| Sun position | SunCalc library (pure JS, no deps) | ±0.1° | Compute sun azimuth/elevation from lat/lng/time |
| Depth camera | ARKit / ARCore / WebXR Depth API | mm-level (LiDAR), cm-level (stereo) | Real-world occlusion of twin |
| World tracking | ARKit / ARCore / WebXR HitTest | mm-level (feature points), cm-level (no LiDAR) | Anchor twin to real ground |

### GPS Anchoring

When the twin is loaded at its real location, the GPS coordinates are the canonical anchor:

```js
// Get the user's current position
navigator.geolocation.getCurrentPosition((position) => {
  const userLat = position.coords.latitude;
  const userLng = position.coords.longitude;
  const userAccuracy = position.coords.accuracy;  // meters

  // If the user is within 100m of the twin's location, offer AR mode
  const twinLat = -33.9608;
  const twinLng = 25.6145;
  const distance = haversine(userLat, userLng, twinLat, twinLng);

  if (distance < 100) {
    enableARMode();
  } else {
    // Show the twin on the map (per Skill 3)
    showOnMap();
  }
});

// Watch for continuous position updates (AR mode)
const watchId = navigator.geolocation.watchPosition((position) => {
  updateTwinAnchor(position.coords);
});
```

### Compass-Driven Camera

The twin's camera bearing should match the user's actual compass heading — so when the user faces north, the twin's camera also faces north:

```js
// iOS: request permission for device orientation
if (typeof DeviceOrientationEvent.requestPermission === 'function') {
  DeviceOrientationEvent.requestPermission().then((permission) => {
    if (permission === 'granted') {
      window.addEventListener('deviceorientation', handleOrientation);
    }
  });
} else {
  // Android / desktop: just listen
  window.addEventListener('deviceorientationabsolute', handleOrientation);
}

function handleOrientation(event) {
  const heading = event.webkitCompassHeading || event.alpha;  // 0-360 degrees from north
  if (map.current) {
    map.current.setBearing(heading);
  }
  if (threeCamera) {
    threeCamera.rotation.y = THREE.MathUtils.degToRad(-heading);
  }
}
```

### Ambient Light Matching

The twin's exposure should match the room's ambient light — so the twin does not look like a "screen" superimposed on reality:

```js
// W3C AmbientLightSensor (Chrome, partial support)
if ('AmbientLightSensor' in window) {
  const sensor = new AmbientLightSensor({ frequency: 1 });
  sensor.addEventListener('reading', () => {
    const lux = sensor.illuminance;  // 0-100,000+
    // Map lux to exposure EV
    // 1 lux = indoor dim, 100 lux = indoor bright, 1000 lux = overcast outdoor, 10000+ lux = direct sun
    const ev = Math.log2(lux / 2.5);  // rough EV mapping
    if (threeRenderer) {
      threeRenderer.toneMappingExposure = Math.max(0.5, Math.min(2.0, ev / 6));
    }
    if (map.current) {
      // Adjust map's light intensity to match
      map.current.setLight({ intensity: Math.max(0.3, Math.min(1.5, lux / 500)) });
    }
  });
  sensor.start();
} else {
  // Fallback: use the screen brightness (iOS) or a default
  const brightness = window.matchMedia('(prefers-color-scheme: dark)').matches ? 0.3 : 0.7;
  applyExposure(brightness);
}
```

### Time-of-Day Sun Matching

The twin's sun should match the real sun at the user's location and time. Use SunCalc (a pure-JS library, no dependencies):

```js
import SunCalc from 'suncalc';

function updateSunPosition(lat, lng, date = new Date()) {
  const sunPos = SunCalc.getPosition(date, lat, lng);
  const sunAzimuth = sunPos.azimuth;  // radians, 0 = south, π/2 = west
  const sunAltitude = sunPos.altitude;  // radians, 0 = horizon, π/2 = overhead

  // Convert to degrees
  const azimuthDeg = (sunPos.azimuth * 180 / Math.PI + 180) % 360;  // 0 = north, 90 = east
  const altitudeDeg = sunPos.altitude * 180 / Math.PI;

  if (map.current) {
    // Mapbox light position is [x, y, z] where x is east, y is north, z is up
    map.current.setLight({
      position: [
        Math.sin(sunPos.azimuth),
        Math.cos(sunPos.azimuth),
        Math.sin(sunPos.altitude),
      ],
      color: sunColor(altitudeDeg),  // warm at low altitude, white at high
    });
  }

  if (threeSun) {
    threeSun.position.set(
      Math.sin(sunPos.azimuth) * Math.cos(sunPos.altitude),
      Math.sin(sunPos.altitude),
      Math.cos(sunPos.azimuth) * Math.cos(sunPos.altitude)
    );
  }
}

function sunColor(altitudeDeg) {
  // Below horizon: night (deep blue)
  // 0-5°: sunrise/sunset (warm orange #ff8c42)
  // 5-15°: golden hour (#ffd700)
  // 15-90°: daylight (white #ffffff)
  if (altitudeDeg < -6) return '#0a0e2a';  // astronomical twilight
  if (altitudeDeg < 0) return '#ff6600';
  if (altitudeDeg < 5) return '#ff8c42';
  if (altitudeDeg < 15) return '#ffd700';
  return '#ffffff';
}

// Update every minute (sun moves ~0.25° per minute)
setInterval(() => updateSunPosition(currentLat, currentLng), 60_000);
```

### AR Mode (ARKit / ARCore / WebXR)

When the user is at the twin's location (or wants to "place" the twin in their room), AR mode renders the twin anchored to the real ground:

```js
// WebXR (Chrome on Android, Safari Tech Preview on iOS)
if ('xr' in navigator) {
  const session = await navigator.xr.requestSession('immersive-ar', {
    optionalFeatures: ['dom-overlay', 'local-floor', 'hit-test'],
    domOverlay: { root: document.getElementById('ar-overlay') },
  });

  const renderer = new THREE.WebGLRenderer({ xr: true, alpha: true });
  renderer.xr.setSession(session);

  // Hit-test for placing the twin on the ground
  const hitTestSource = await session.requestHitTestSource({ space: 'viewer' });

  renderer.setAnimationLoop((time, frame) => {
    if (frame) {
      const hitTestResults = frame.getHitTestResults(hitTestSource);
      if (hitTestResults.length > 0) {
        const pose = hitTestResults[0].getPose(session.requestReferenceSpace('local-floor'));
        twinModel.position.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z);
        twinModel.quaternion.set(pose.transform.orientation.x, pose.transform.orientation.y, pose.transform.orientation.z, pose.transform.orientation.w);
      }
    }
    renderer.render(scene, camera);
  });
}
```

For native iOS (ARKit) and Android (ARCore), use:
- **iOS**: `ARKit` framework via Swift, or `react-native-ar` / `expo-ar`
- **Android**: `ARCore` via Kotlin, or `Google ARCore Unity SDK`
- **Cross-platform**: `viro-react` or `react-native-ar`

### Depth Camera Occlusion

Real objects should occlude the virtual twin — so when a real person walks in front of the twin, the twin is hidden behind them. This requires the depth camera (LiDAR on iPhone Pro / iPad Pro; stereo depth on iPhone TrueDepth front camera; ARCore depth API on Android).

```js
// WebXR Depth API (Chrome on Android with ARCore)
if (frame && frame.getDepthInformation) {
  const depthInfo = frame.getDepthInformation();
  if (depthInfo) {
    // For each pixel of the twin, check if the real depth is closer
    // If so, discard the fragment (occlude)
    // This is implemented in a custom shader; see three.js WebXR depth examples
  }
}
```

In ARKit (iOS), use `ARDepthView` or the depth data from the LiDAR scanner.

### Weather Integration

Real-time weather affects the twin's rendering — rain creates wet surfaces (lower roughness), fog adds volumetric scattering, snow accumulates:

```js
// Open-Meteo API (free, no key required — perfect for local-first)
async function fetchWeather(lat, lng) {
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,cloud_cover,wind_speed_10m`);
  const data = await response.json();
  return {
    temperature: data.current.temperature_2m,  // °C
    precipitation: data.current.precipitation,  // mm/h
    cloudCover: data.current.cloud_cover,       // 0-100%
    windSpeed: data.current.wind_speed_10m,     // km/h
  };
}

function applyWeather(twin, weather) {
  // Rain: lower roughness on outdoor surfaces (wet look)
  if (weather.precipitation > 0) {
    twin.traverse((child) => {
      if (child.isMesh && child.material.roughness) {
        child.material.roughness = Math.max(0.1, child.material.roughness * 0.5);
      }
    });
  }
  // Cloud cover: dim the sun
  if (map.current) {
    const sunIntensity = 1.0 - (weather.cloudCover / 100) * 0.7;
    map.current.setLight({ intensity: sunIntensity });
  }
  // Fog: add volumetric fog to the scene
  if (weather.cloudCover > 50 || weather.precipitation > 5) {
    scene.fog = new THREE.FogExp2(0x0a0e09, 0.02);
  }
}

// Update weather every 15 minutes
setInterval(async () => {
  const weather = await fetchWeather(currentLat, currentLng);
  applyWeather(twinModel, weather);
}, 15 * 60 * 1000);
```

## Worked Examples

### Example 1 — AR twin at the Bird Street site

The user is on-site at Bird Street. They open the SEARM app, which:
1. Gets their GPS → confirms they are within 100m of the Bird Street PLC tap
2. Activates AR mode
3. Loads the DN300 pipe GLB at the PLC tap's real coordinates
4. Matches the sun position to the current time (10:32 AM, sun azimuth 105°, altitude 52°)
5. Matches the ambient light to the room's brightness (lux sensor reads 5400)
6. Renders the twin anchored to the real ground; the user can walk around it

### Example 2 — Compass-driven map bearing

The user holds up their phone to inspect the twin on the map. The map's bearing matches the user's facing direction — when the user turns north, the map rotates to face north; when they turn east, the map rotates east. The twin stays anchored at its real coordinates.

### Example 3 — Time-of-day sun matching

The user opens the SEARM app at 18:00 (sunset). The twin's sun is positioned at the actual sunset azimuth and altitude (per SunCalc). The lighting is warm orange (#ff8c42), the shadows are long, the sky transitions to a deep blue horizon. At 22:00, the twin's sun is below the horizon; the scene is lit by moonlight (deep blue, low intensity). At 06:00, sunrise lighting kicks in (warm orange from the east).

## Test Checklist

- [ ] GPS anchoring works — twin appears at its real coordinates on the map
- [ ] Compass bearing matches the user's actual facing direction (within 2°)
- [ ] Ambient light sensor drives twin exposure (brighter in sunlight, dimmer indoors)
- [ ] Sun position matches the real sun at the user's lat/lng/time
- [ ] AR mode anchors the twin to the real ground (mm-level with LiDAR, cm-level with stereo)
- [ ] Real objects occlude the virtual twin (depth camera works)
- [ ] Weather data is fetched from a free, keyless API (Open-Meteo)
- [ ] Weather affects rendering (rain → wet surfaces, fog → volumetric scattering)
- [ ] All sensor access requires explicit user permission (never silent)
- [ ] When sensors are unavailable, the twin falls back to a sensible default (does not break)

## Related Skills

- **Skill 1 (Unity HDRP)** — the twin rendering inside Unity (alternative to three.js).
- **Skill 3 (Cartographic Realistic UI)** — the map UI that hosts the GPS-anchored twin.
- **Skill 5 (Native Cross-Platform)** — wraps the AR features in Tauri/Capacitor for native delivery.

## The One-Liner

> *A twin that ignores its physical context is a render. A twin that responds to its physical context is a presence — and presence is what makes the viewer believe.*
