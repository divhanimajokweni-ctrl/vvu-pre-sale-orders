---
name: cartographic-realistic-ui
description: Building cartographic, photorealistic UIs with Mapbox GL JS / MapLibre GL JS — covering 3D terrain (Mapbox Terrain-DEM v1), satellite imagery, vector tiles, custom 3D building extrusions, terrain-relative camera rigs, photorealistic atmosphere, and seamless integration with digital twin scenes. Use this skill whenever the agent is building a map UI that must look photorealistic, integrating a 3D twin with its geographic context, rendering terrain with satellite imagery, creating ward/site overviews, or designing a "command-center" cartographic surface. Also trigger when the user mentions "Mapbox", "MapLibre", "vector tiles", "raster DEM", "3D terrain", "satellite imagery", "buildings 3D", "ward map", "site map", "command center", "geo-located twin", "terrain following camera", "Mapboxgl", "deck.gl", or any cartographic rendering work. This skill rejects flat 2D maps, non-georeferenced 3D scenes, and any map UI that cannot run on mobile + desktop natively.
---

# Cartographic Realistic UI · Photorealistic Maps for Digital Twins

## The Constraint

A digital twin does not exist in isolation — it exists at a place. A water utility's twin lives at a specific lat/lng; a hospital's twin lives at a specific address; a mine's twin lives at specific coordinates. A photorealistic cartographic UI grounds the twin in its real geographic context: the surrounding terrain, the satellite imagery, the roads, the buildings, the weather.

The cartographic UI is what tells the viewer "this twin is real — it is here, on this map, at this location, with this terrain". Without it, the twin floats in a void. With it, the twin is anchored.

This skill defines the canonical photorealistic cartographic stack: Mapbox GL JS (or the open-source MapLibre GL JS fork) for the renderer, Mapbox Satellite Streets for the photoreal base, Mapbox Terrain-DEM v1 for the 3D terrain, custom 3D building extrusions for context, and the camera/lighting conventions that make the map look like a photograph rather than a flat tile.

## Why This Exists

A flat 2D map (OpenStreetMap tiles, Google Maps in 2D mode) is sufficient for navigation but not for digital twins. The twin is a 3D object in a 3D world; the map must render the world in 3D to ground the twin. A photorealistic map (3D terrain + satellite imagery + 3D buildings + atmosphere) is what makes the viewer believe "this is the real place".

Mapbox GL JS (and MapLibre GL JS) is the right tool because:

- It renders in WebGL (60fps on desktop, 30+fps on mobile)
- It supports 3D terrain via raster DEM tiles (no manual mesh generation)
- It supports custom 3D layers (deck.gl, three.js) for the twin itself
- It supports vector tiles (crisp at any zoom, small file sizes)
- It has a free tier sufficient for development (Mapbox) and is fully open-source (MapLibre)

Google Maps and Apple Maps are forbidden for SEARM twins because they require their JavaScript SDK (vendor lock-in, violates the local-first principle per SEARM Skill 2), they do not support custom 3D twin overlays cleanly, and their rendering cannot be styled to match the SEARM dark industrial aesthetic.

## When To Apply

Apply this skill whenever you are:

- Building a map UI for a digital twin
- Integrating a 3D twin with its geographic context
- Rendering 3D terrain with satellite imagery
- Creating a ward/site/campus overview
- Designing a "command center" cartographic surface
- Adding 3D building extrusions to a map
- Implementing terrain-relative camera rigs
- Styling a map to match the SEARM dark industrial aesthetic
- Loading a GLB twin at its real lat/lng on the map

## How To Apply

### The Stack

| Layer | Library | Notes |
|---|---|---|
| Map renderer | `mapbox-gl` or `maplibre-gl` | MapLibre is the open-source fork; use it if you want no vendor dependency |
| Base style | Mapbox Satellite Streets | Photoreal satellite + vector street labels |
| Terrain | Mapbox Terrain-DEM v1 (raster DEM) | Real elevation data, 30m resolution globally |
| 3D buildings | `fill-extrusion` layer from vector tiles | Optional; useful for urban context |
| 3D twin overlay | `three.js` + `threebox` or custom WebGL layer | Renders the GLB at the right lat/lng/altitude |
| Atmosphere | Mapbox Fog + custom sky | Photorealistic depth haze |
| Camera | Mapbox FreeCamera (3D position + lookAt) | Required for terrain-relative shots |

### Project Setup

```bash
# Install
npm install mapbox-gl  # or: npm install maplibre-gl

# In the React/Next.js/Svelte app:
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN; // user-provided, never hardcoded
```

For MapLibre (no token needed if you host your own tiles, or use MapTiler/Stadia as the tile provider):

```bash
npm install maplibre-gl
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
```

### The Photorealistic Map Style

The default Mapbox Satellite Streets style is photorealistic but generic. For SEARM twins, customise the style to match the dark industrial aesthetic:

```js
const map = new mapboxgl.Map({
  container: 'map',
  style: {
    version: 8,
    sources: {
      'mapbox-satellite': {
        type: 'raster',
        url: 'mapbox://mapbox.satellite',
        tileSize: 256,
      },
      'mapbox-terrain-dem': {
        type: 'raster-dem',
        url: 'mapbox://mapbox.terrain-dem-v1',
        tileSize: 256,
        maxzoom: 14,
      },
      'mapbox-streets': {
        type: 'vector',
        url: 'mapbox://mapbox.mapbox-streets-v8',
      },
    },
    layers: [
      {
        id: 'satellite',
        type: 'raster',
        source: 'mapbox-satellite',
        paint: {
          'raster-saturation': -0.1,    // slightly desaturated
          'raster-contrast': 0.05,
          'raster-brightness': -0.05,    // slightly darker
        },
      },
      {
        id: 'roads',
        type: 'line',
        source: 'mapbox-streets',
        'source-layer': 'road',
        paint: {
          'line-color': '#c8ff00',      // SEARM lime accent
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 16, 2],
          'line-opacity': 0.4,
        },
        filter: ['==', ['get', 'class'], 'primary'],
      },
      {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'mapbox-streets',
        'source-layer': 'building',
        paint: {
          'fill-extrusion-color': '#1a1a1a',
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': ['get', 'min_height'],
          'fill-extrusion-opacity': 0.6,
        },
      },
    ],
    light: {
      anchor: 'viewport',
      color: '#f3e38a',          // warm ochre key light
      intensity: 0.6,
      position: [1.5, 90, 80],   // sun position
    },
    sky: {
      'sky-color': '#0a0e09',
      'horizon-color': '#1a1a1a',
      'fog-color': '#050505',
      'fog-ground-blend': 0.5,
    },
  },
  center: [25.6145, -33.9608],  // Bird Street, Nelson Mandela Bay
  zoom: 16,
  pitch: 60,                    // 3D tilt
  bearing: -20,                 // camera rotation
  antialias: true,
});

// Enable 3D terrain
map.on('load', () => {
  map.setTerrain({ source: 'mapbox-terrain-dem', exaggeration: 1.2 });
  map.setFog({
    range: [1, 12],
    color: '#050505',
    'high-color': '#0a0e09',
    'horizon-blend': 0.1,
    'space-color': '#050505',
    'star-intensity': 0.0,
  });
});
```

### Loading a 3D Twin at Its Real Location

A GLB twin (per Skill 2) is loaded into the map at its real lat/lng/altitude. Use the `threebox` library (or a custom three.js integration):

```js
import Threebox from '@direktspeed/threebox';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// After the map loads
const tb = new Threebox(map, map.getCanvas().getContext('webgl'), { defaultLights: true });

const loader = new GLTFLoader();
loader.load('./models/isuzu-dmax.glb', (gltf) => {
  const model = gltf.scene;
  // Scale to real-world meters (the model is already in meters per Skill 2)
  // Convert lat/lng to mapbox Mercator coordinates
  const center = mapboxgl.MercatorCoordinate.fromLngLat(
    [25.6145, -33.9608],
    0  // altitude in meters
  );
  const scale = center.meterInMercatorCoordinateUnits();

  const twinOptions = {
    obj: model,
    type: 'gltf',
    scale: { x: scale, y: -scale, z: scale },  // y inverted for mapbox
    rotation: { x: 90, y: 0, z: 0 },            // Z-up model → Y-up map
  };
  const tbModel = tb.Model(twinOptions);
  tbModel.setCoords([25.6145, -33.9608, 0]);
  tb.add(tbModel);
});
```

### The Camera Rig

The map's FreeCameraAPI allows a 3D position + lookAt, which is required for terrain-relative shots (e.g., a low-angle view of the twin against the terrain):

```js
// Set camera position in 3D space
const cameraLngLat = { lng: 25.6145, lat: -33.9580 };  // 200m south of the twin
const cameraAltitude = 30;  // 30m above the ground
const cameraMercator = mapboxgl.MercatorCoordinate.fromLngLat(cameraLngLat, cameraAltitude);

const lookAtLngLat = { lng: 25.6145, lat: -33.9608 };  // look at the twin
const lookAtMercator = mapboxgl.MercatorCoordinate.fromLngLat(lookAtLngLat, 0);

map.setFreeCameraOptions({
  position: cameraMercator,
  lookAtPoint: lookAtMercator,
});
```

### Atmospheric Effects (Photorealism)

The `sky` and `fog` properties in the map style produce photorealistic depth haze. Combined with the right camera pitch, distant terrain fades into the horizon naturally. For a "command center" overview:

- Pitch: 45-60 degrees (tilted view, not top-down)
- Bearing: rotated to face the sun (warmer light on the satellite imagery)
- Fog range: [1, 12] (visible haze at distance 10+ km)
- Star intensity: 0.0 (urban context; enable 0.5+ for rural scenes)

For a "hero shot" (close-up of the twin in context):

- Pitch: 70-80 degrees (almost side-on)
- Camera altitude: 5-15m above the terrain
- Fog range: [0.5, 4] (haze just behind the twin)
- Sky: a real HDRI sky (load via three.js background — see Skill 1)

### The Mobile + Desktop Native Build

The map UI runs in a browser, but for desktop-native (Tauri) and mobile-native (Capacitor / React Native WebView), wrap it:

```js
// Tauri (desktop native)
import { listen } from '@tauri-apps/api/event';
// The map runs in the webview; Tauri provides the native shell
// No special mapbox configuration needed

// Capacitor (mobile native)
import { Capacitor } from '@capacitor/core';
// The map runs in the WebView; Capacitor provides the native shell
// Ensure the WebView has WebGL enabled (default on iOS/Android)

// React Native (truly native)
// Use react-native-maps (limited) or @maplibre/maplibre-react-native (fuller)
// Or use a WebView with the mapbox-gl JS bundle (the most photoreal option)
```

The WebGL context must be preserved when the app goes background → foreground. Configure:

```js
// In the WebView / browser / Tauri config
// preserveDrawingBuffer: true (for screenshots)
// antialias: true (for photoreal edges)
// failIfMajorPerformanceCaveat: false (fall back to software rendering if needed)
```

### Performance Budgets

Map rendering is GPU-heavy. The per-device budget:

| Device | Target FPS | Notes |
|---|---|---|
| Desktop (RTX 3060+) | 60 | Full satellite + 3D terrain + 3D buildings + twin |
| Desktop (integrated GPU) | 30-60 | Reduce tile resolution, disable 3D buildings |
| iPhone 12+ / Pixel 6+ | 60 | Mobile-optimised tile URL, reduced pitch |
| Older mobile | 30 | Raster-only base, no 3D terrain |
| Quest / Vision Pro | 72-90 | Use Mapbox AR mode or custom tile loading |

Measure with the Mapbox Performance API:

```js
map.on('render', () => {
  // After each render frame, log performance
  const stats = map.painter.getStats();
  if (stats.totalDrawCalls > 200) {
    console.warn('Too many draw calls:', stats.totalDrawCalls);
  }
});
```

### Tile Caching (Offline)

For local-first operation (per SEARM Skill 2), cache tiles for offline use:

```js
import { offlineManager } from '@mapbox/mapbox-sdk/services/offline';

// Download tiles for a region (e.g., NMB central business district)
offlineManager.downloadRegion({
  name: 'nmb-bird-street',
  styleURL: 'mapbox://styles/mapbox/satellite-streets-v12',
  bounds: [[25.55, -33.99], [25.70, -33.91]],  // west,south → east,north
  minZoom: 12,
  maxZoom: 18,
}, (err, region) => {
  if (err) return console.error(err);
  console.log('Region downloaded:', region.name);
});

// Later, when offline, the map loads from the cached tiles
```

This is essential for field deployment — the SEARM edge node may have no internet, and the map UI must still render the cached region.

## Worked Examples

### Example 1 — Bird Street pilot site overview

A ward-level overview showing the Bird Street / Cuyler Street site in Nelson Mandela Bay with the water utility twin:

```jsx
function BirdStreetOverview() {
  const mapContainer = useRef(null);
  const map = useRef(null);

  useEffect(() => {
    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/satellite-streets-v12',
      center: [25.6145, -33.9608],
      zoom: 17,
      pitch: 60,
      bearing: -20,
      antialias: true,
    });

    map.current.on('load', () => {
      map.current.setTerrain({ source: 'mapbox-dem', exaggeration: 1.5 });
      map.current.setFog({ 'horizon-blend': 0.3, color: '#0a0e09' });

      // Load the water utility twin at the PLC tap location
      loadGLBAtCoords(map.current, './models/dn300-pipe.glb', [25.6145, -33.9608, 0]);

      // Add a marker for the leak receipt
      new mapboxgl.Popup({ closeButton: false })
        .setLngLat([25.6145, -33.9608])
        .setHTML('<div style="background:#e5484d;color:white;padding:4px 8px;font-family:monospace;font-size:10px;">LEAK_ACTIVE · 8.0 L/s</div>')
        .addTo(map.current);
    });
  }, []);

  return <div ref={mapContainer} className="w-full h-screen" />;
}
```

### Example 2 — Multi-ward command center

A grid of 4 maps, each showing a different ward, for a command-center overview:

```jsx
function CommandCenter() {
  const wards = [
    { id: 'ward-12', center: [25.6145, -33.9608], name: 'Bird Street' },
    { id: 'ward-34', center: [25.5800, -33.9700], name: 'Cuyler Street' },
    { id: 'ward-08', center: [25.6400, -33.9500], name: 'Korsten' },
    { id: 'ward-21', center: [25.6600, -33.9850], name: 'Walmer' },
  ];
  return (
    <div className="grid grid-cols-2 grid-rows-2 h-screen">
      {wards.map((ward) => (
        <MapTile key={ward.id} ward={ward} />
      ))}
    </div>
  );
}
```

Each `MapTile` is a small Mapbox instance (240×180px), with cached tiles for offline use.

### Example 3 — Loading a GLB at real-world scale

```js
function loadGLBAtCoords(map, glbUrl, [lng, lat, alt]) {
  const tb = new Threebox(map, map.getCanvas().getContext('webgl'), { defaultLights: true });
  const loader = new GLTFLoader();
  loader.load(glbUrl, (gltf) => {
    const model = gltf.scene;
    const center = mapboxgl.MercatorCoordinate.fromLngLat([lng, lat], alt);
    const scale = center.meterInMercatorCoordinateUnits();
    const tbModel = tb.Model({
      obj: model,
      type: 'gltf',
      scale: { x: scale, y: -scale, z: scale },
      rotation: { x: 90, y: 0, z: 0 },
    });
    tbModel.setCoords([lng, lat, alt]);
    tb.add(tbModel);
  });
}
```

## Test Checklist

- [ ] Map renders at 60fps on desktop, 30fps+ on mobile
- [ ] 3D terrain is enabled (pitch > 0, terrain source loaded)
- [ ] Satellite imagery is photoreal (not flat 2D tiles)
- [ ] GLB twin loads at its real lat/lng/altitude with correct scale
- [ ] Camera rig supports terrain-relative shots (FreeCameraAPI)
- [ ] Atmospheric fog + sky produce photoreal depth haze
- [ ] Style matches the SEARM dark industrial aesthetic (lime/ochre/sage)
- [ ] Tiles are cached for offline use (per SEARM Skill 2)
- [ ] Map runs in Tauri (desktop native) and Capacitor (mobile native) WebView
- [ ] Mapbox token is user-provided, never hardcoded (per SEARM Skill 5)

## Related Skills

- **Skill 1 (Unity HDRP)** — for twin rendering inside Unity (alternative to three.js).
- **Skill 2 (Sketchfab 3D Pipeline)** — produces the GLB twins loaded at lat/lng.
- **Skill 4 (Physical Environment Binding)** — binds real-world sensor data to map markers.
- **Skill 5 (Native Cross-Platform)** — wraps the map in Tauri/Capacitor for native delivery.

## The One-Liner

> *A twin does not exist in a void. It exists at a place. The cartographic UI grounds the twin in its real terrain, with its real satellite imagery, at its real coordinates — so the viewer believes "this is here".*
