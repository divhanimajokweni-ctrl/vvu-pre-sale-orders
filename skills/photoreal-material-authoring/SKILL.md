---
name: photoreal-material-authoring
description: 'Authors photorealistic PBR materials — surface textures that make a 3D model look like real metal, plastic, skin, concrete. Covers the metallic-roughness workflow, capture-based textures (photogrammetry, polarised light), procedural materials (Substance Designer), Substance Painter layering, and calibration against real-world swatches. Use this skill whenever the agent is creating or modifying a PBR material, writing a custom shader for photorealism, capturing real-world surface data, calibrating materials, or exporting materials for GLB/Unity/Three.js. Also trigger when the user mentions "PBR", "metallic-roughness", "albedo", "roughness map", "normal map", "AO", "Substance Painter", "Substance Designer", "shader graph", "HLSL", "GLSL", "photogrammetry", "polarised light", "MatCap", "swatch", "calibration", or material/shader authoring work. Rejects non-PBR workflows (Specular-Glossiness), baked-lighting materials, and any material whose roughness/metallic values do not match the real-world surface.'
---

# Photoreal Material Authoring · PBR Materials That Fool The Eye

## The Constraint

A 3D model is photorealistic when its materials fool the eye. The mesh can be perfect — the right topology, the right UVs, the right scale — but if the materials are wrong (uniform roughness, no albedo variation, no normal detail), the model looks plastic. The materials are what make the viewer believe "this is real metal, real plastic, real skin, real concrete".

This skill defines the canonical PBR material pipeline: the metallic-roughness workflow (the GLB/Unity/Three.js standard), the texture maps (albedo, normal, roughness, metallic, AO, emissive, height), the capture methods (photogrammetry for real surfaces, procedural for variations), the calibration process (matching materials to real-world swatches), and the export to GLB/Unity/Three.js.

## Why This Exists

PBR (Physically-Based Rendering) is the modern standard for photorealistic materials. It models how light interacts with surfaces using physically accurate equations — the Fresnel effect (reflection intensity depends on viewing angle), energy conservation (a surface cannot reflect more light than it receives), microfacet theory (roughness controls the blur of reflections). When done correctly, a PBR material looks identical to the real surface under any lighting.

The alternative — non-PBR workflows like Specular-Glossiness or Lambert + Phong — produces materials that look right under one lighting condition and wrong under all others. A Specular-Glossiness metal looks correct in the studio where it was authored and plastic in the sun. A PBR metal looks correct everywhere.

PBR is also the GLB standard (the runtime format per Skill 2). The `KHR_materials_pbrSpecularGlossiness` extension is deprecated; `KHR_materials metallic_roughness` is the only path. Materials authored in the wrong workflow must be converted before GLB export.

## When To Apply

Apply this skill whenever you are:

- Creating or modifying a PBR material for a digital twin
- Capturing real-world surface data for textures (photogrammetry, polarised scanning)
- Authoring procedural materials in Substance Designer
- Painting materials in Substance Painter
- Writing custom shaders (Shader Graph, HLSL, GLSL) for photoreal effects
- Calibrating materials against real-world reference swatches
- Exporting materials to GLB, Unity, Three.js, or Sketchfab
- Reviewing a material that "doesn't look right" (likely a roughness/metallic mismatch)

## How To Apply

### The Metallic-Roughness Workflow

The PBR metallic-roughness workflow uses these texture maps:

| Map | Channels | Range | Purpose |
|---|---|---|---|
| **Albedo** (Base Color) | RGB | 0-1 | Raw surface color, no baked lighting |
| **Normal** | RGB (tangent-space) | 0-1 (decoded to -1 to 1) | High-frequency surface detail |
| **Roughness** | Grayscale | 0 (mirror) to 1 (diffuse) | Controls specular blur |
| **Metallic** | Grayscale | 0 (dielectric) or 1 (metal) | Whether the surface is a metal |
| **Ambient Occlusion** (AO) | Grayscale | 0 (occluded) to 1 (open) | Contact shadows, multiplied with albedo in shader |
| **Emissive** | RGB (HDR) | 0 to >1 | Glow color, intensity >1 for bloom |
| **Height** (optional) | Grayscale | 0-1 | For parallax / displacement |
| **Opacity** (alpha) | Grayscale | 0-1 | For transparent surfaces (glass, foliage) |

**Critical**: Albedo must not contain baked lighting. Real surfaces have variation in their base color (a metal panel has slight color differences from fingerprints, oxidation, dust), but they do not have shadows baked in. The renderer adds lighting dynamically; if the albedo has baked shadows, the shadows appear doubled.

### The Material Capture Methods

There are three ways to obtain PBR textures for a real-world surface:

#### Method 1 — Photogrammetry (Capture All Maps At Once)

Use a polarised light setup to capture albedo, normal, and roughness simultaneously. The setup:

1. Cross-polarised light: a polarising filter on the camera, a polarising filter on the light source (rotated 90° to the camera). This eliminates specular reflections, capturing pure albedo.
2. Co-polarised light: same polarisation on camera and light. This captures only specular reflections, used to derive roughness.
3. Multiple angles: capture from 8-12 angles around the surface, photogrammetry software (Reality Capture, Metashape, Meshroom) reconstructs the surface mesh and derives the normal map.

```bash
# Process in Substance Alchemist (now Adobe Substance 3D Sampler)
# 1. Import the cross-polarised photos → albedo
# 2. Import the co-polarised photos → roughness
# 3. Substance derives normal, AO, height from the photogrammetry mesh
# 4. Export as a Substance material (.sbsar) or PBR textures (.png/.exr)
```

This produces the highest-fidelity materials — the textures are direct captures of the real surface. Use for hero assets (the Isuzu D-Max body panels, the DN300 pipe surface, the hospital corridor wall).

#### Method 2 — Procedural (Substance Designer)

Author materials procedurally in Substance Designer (now Adobe Substance 3D Designer). Build a node graph that generates the maps mathematically:

```
[Noise] → [Color Ramp] → Albedo
[Noise] → [Curvature] → Roughness
[Noise] → [Normal] → Normal
[Noise] → [AO] → AO
```

Procedural materials are tileable, resolution-independent (regenerate at 1K, 2K, 4K, 8K), and parametric (adjust "rust amount" or "scratch density" with a slider). Use for surfaces that need to be tiled over large areas (concrete, asphalt, brick, grass) or for variations on a hero material.

#### Method 3 — Hand-Painted (Substance Painter)

Paint textures by hand in Substance Painter. Use the baked maps (per Skill 2) as a base, then paint additional detail (dirt, wear, scratches, logos). Substance Painter's generators (Dirt, Edge Wear, Grunge) add procedural variation on top of the painted detail.

Use for hero assets that need specific storytelling (a worn pump with rust around the bolts, a hospital bed with scuff marks, a vehicle with custom decals).

### The Calibration Process

Every PBR material must be calibrated against a real-world reference. The process:

1. **Capture a reference photo** of the real surface under known lighting (midday sun, ~5500K, no clouds).
2. **Capture a Macbeth ColorChecker** in the same lighting (for color reference).
3. **Sample the albedo** from the reference photo (after correcting for the ColorChecker).
4. **Compare the albedo to the captured/material albedo** — adjust the material albedo until it matches.
5. **Verify the roughness** by comparing highlights in the reference photo to the rendered material under the same lighting.

If you cannot capture a reference photo (the surface is fictional, inaccessible, or you are authoring procedurally), use a known material database:

- **Adobe Substance 3D Assets** — calibrated materials for common surfaces (metal, plastic, fabric, wood)
- **Quixel Megascans** — photogrammetry-captured materials (free with Unreal Engine license)
- **Poliigon** — calibrated materials with reference photos
- **AmbientCG** — free, CC0-licensed PBR materials

### Substance Painter Authoring Pattern

The canonical Substance Painter workflow for a hero asset:

```
1. Import the baked mesh + baked maps (per Skill 2 Stage 5)
2. Create a fill layer with the base material (e.g., "Galvanised Steel")
3. Add a "Dirt" generator (mask: AO) → darkens crevices
4. Add an "Edge Wear" generator (mask: Curvature) → exposes bare metal at edges
5. Add a "Grunge" layer (mask: procedural noise) → adds surface variation
6. Add hand-painted details (logos, scratches, dents)
7. Add an "Emissive" layer for any glowing parts (LEDs, screens)
8. Export as PBR Metallic-Roughness textures (4K JPEG for albedo, 4K PNG for normal/AO)
```

### Shader Graph Authoring (Custom Shaders)

For effects that PBR materials cannot achieve (animated water, refractive glass, subsurface skin), author custom shaders in Shader Graph (Unity HDRP / URP) or HLSL/GLSL (Three.js, raw WebGL).

Unity HDRP Shader Graph patterns:

```
- Subgraph: Fresnel Effect (Schlick's approximation)
- Subgraph: Energy Conservation (normalize albedo + specular)
- Subgraph: PBR Master (Unity's HDRP/Lit shader is already PBR; use Shader Graph for variations)
- Custom: Animated water (vertex displacement + normal map blend)
- Custom: Refractive glass (transmission + IOR + roughness)
- Custom: Subsurface scattering (separate SSS color + transmission)
```

Three.js shader patterns (GLSL):

```glsl
// Fragment shader for a PBR material with custom detail
uniform sampler2D albedoMap;
uniform sampler2D normalMap;
uniform sampler2D roughnessMap;
uniform sampler2D metallicMap;

void main() {
  vec3 albedo = texture(albedoMap, vUv).rgb;
  vec3 normal = texture(normalMap, vUv).rgb * 2.0 - 1.0;
  float roughness = texture(roughnessMap, vUv).r;
  float metallic = texture(metallicMap, vUv).r;

  // PBR lighting (Schlick Fresnel, GGX BRDF)
  vec3 F0 = mix(vec3(0.04), albedo, metallic);  // dielectric F0 = 0.04, metal F0 = albedo
  vec3 F = fresnelSchlick(max(dot(normal, viewDir), 0.0), F0);
  // ... full PBR BRDF
}
```

### Export to GLB

After authoring, export the material as PBR Metallic-Roughness textures:

```bash
# Substance Painter → Export Textures → glTF 2.0 ( Metallic - Roughness )
# Output:
#   isuzu-dmax_body_albedo.jpg      (sRGB, 4K, JPEG quality 85)
#   isuzu-dmax_body_normal.jpg      (Linear, 4K, JPEG quality 95 — normal maps need higher quality)
#   isuzu-dmax_body_roughness.jpg   (Linear, 4K, JPEG quality 85)
#   isuzu-dmax_body_metallic.jpg    (Linear, 4K, JPEG quality 85 — usually near-binary)
#   isuzu-dmax_body_ao.jpg          (Linear, 4K, JPEG quality 85)
#   isuzu-dmax_body_emissive.jpg    (sRGB, 4K, JPEG quality 85 — only if emissive)
```

The GLB exporter (in Blender, Substance Painter, or Marmoset) bundles these textures into the GLB file with the right color space assignments.

### Common Material Recipes

#### Galvanised Steel (Industrial / IoT vertical)

```
Albedo: #b8b8b8 (slightly cool grey)
Roughness: 0.4-0.6 (slightly rough; galvanised steel is not mirror-polished)
Metallic: 1.0 (metal)
Normal: subtle surface texture (small bumps from the galvanising process)
AO: in crevices (bolt holes, welds)
Variation: 5-10% roughness variation across the surface (fingerprints, dust)
```

#### Car Paint (Lime #c8ff00)

```
Albedo: #c8ff00 (lime)
Roughness: 0.15 (smooth but not mirror — car paint has a clearcoat)
Metallic: 0.0 (dielectric — the pigment is non-metallic; the clearcoat is dielectric)
Clearcoat: 1.0 (separate clearcoat layer; roughness 0.05)
Normal: subtle orange-peel texture (the clearcoat's surface)
Variation: 2-5% albedo variation (slight color difference across panels)
```

#### Wet Asphalt (Community/Gov after rain)

```
Albedo: #1a1a1a (dark grey, but darker when wet)
Roughness: 0.3 (wet: lower roughness; dry: 0.7)
Metallic: 0.0
Normal: small bumps from the aggregate
AO: deep in the asphalt pores
Variation: puddles (very low roughness 0.05 where water has pooled)
```

#### Hospital Corridor Wall (Health vertical)

```
Albedo: #e8e8e0 (off-white, slightly warm)
Roughness: 0.7 (matte painted wall)
Metallic: 0.0
Normal: subtle texture from the paint roller
AO: in corners and around door frames
Variation: scuff marks (darker albedo at the bottom 1m), handprints (slightly higher roughness)
```

### The Material Validation

Before exporting, validate the material in a neutral lighting environment:

```js
// Three.js — load the material in a test scene with neutral HDRI
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromScene(new RoomEnvironment()).texture;

// Load the material on a sphere
const sphere = new THREE.Mesh(
  new THREE.SphereGeometry(1, 64, 32),
  new THREE.MeshStandardMaterial({
    map: albedoTexture,
    normalMap: normalTexture,
    roughnessMap: roughnessTexture,
    metalnessMap: metallicTexture,
    aoMap: aoTexture,
  })
);
scene.add(sphere);

// Render from multiple angles to verify the material looks correct
```

If the material looks "off" (too dark, too shiny, too uniform), the most common culprits are:

- **Too dark**: albedo has baked AO. Re-author albedo without shadows.
- **Too shiny**: roughness is too low. Real surfaces are rougher than you think.
- **Too uniform**: no roughness variation. Add Substance generators (Dirt, Edge Wear, Grunge).
- **Wrong metal**: metallic is 0.5 (should be 0 or 1). Metals are metallic=1; dielectrics are metallic=0.

## Worked Examples

### Example 1 — Capturing a real galvanised steel surface

```bash
# Equipment:
# - Camera with polarising filter (Canon EOS R5 + C-PL filter)
# - Polarised LED light (Rotolight AEOS with polarising film)
# - Macbeth ColorChecker
# - Tripod

# 1. Set up the polarised light at 45° to the surface
# 2. Camera perpendicular to the surface, polariser aligned (cross-polarised)
# 3. Capture 12 photos around the surface (for photogrammetry)
# 4. Rotate the camera polariser 90° (co-polarised)
# 5. Capture 12 more photos (for roughness)

# Process in Adobe Substance 3D Sampler:
# - Import cross-polarised photos → Albedo
# - Import co-polarised photos → derive Roughness
# - Substance derives Normal, AO, Height from photogrammetry mesh
# - Export as Substance material (.sbsar) + PBR textures (4K PNG)

# Result: a calibrated galvanised steel material that matches the real surface
# under any lighting condition.
```

### Example 2 — Procedural rust material in Substance Designer

```
Node graph:
[Perlin Noise] → [Color Ramp] → [Invert] → Mask (rusty areas)
[Blend] ← [Galvanised Steel Base] ← [Rust Color]
[Curvature] → [Edge Wear] → Mask (rust at edges)
[Noise] → [Normal from Height] → [Blend] ← [Base Normal]

Parameters:
- Rust Amount: 0.3 (slider, 0-1)
- Rust Color: #6b4226 (warm brown)
- Edge Wear: 0.4 (slider, 0-1)
- Resolution: 4K (regeneratable at 1K, 2K, 8K)

Output: tileable rust material, parametric, resolution-independent
```

### Example 3 — Validating the Isuzu D-Max car paint

```js
// Load the car paint material in a test scene
const sphere = new THREE.Mesh(
  new THREE.SphereGeometry(1, 64, 32),
  new THREE.MeshPhysicalMaterial({
    color: 0xc8ff00,           // lime albedo
    roughness: 0.15,           // smooth base
    metalness: 0.0,            // dielectric pigment
    clearcoat: 1.0,            // separate clearcoat layer
    clearcoatRoughness: 0.05,  // very smooth clearcoat
    normalMap: orangePeelTexture,
    normalScale: new THREE.Vector2(0.1, 0.1),  // subtle orange peel
  })
);

// Compare to a real Isuzu D-Max in lime, photographed under midday sun
// Adjust roughness until the highlight shape matches the real photo
// Adjust clearcoatRoughness until the clearcoat reflection matches
```

## Test Checklist

- [ ] All materials use the Metallic-Roughness workflow (no Specular-Glossiness)
- [ ] Albedo has no baked lighting (no shadows, no AO in the albedo map)
- [ ] Roughness has variation (no uniform 0.5 — use Substance generators)
- [ ] Metallic is binary (0 or 1, with anti-aliasing on edges)
- [ ] Normal maps are OpenGL convention (+Y up, the GLB standard)
- [ ] AO is a separate map (multiplied in shader, not baked into albedo)
- [ ] Materials are calibrated against real-world reference (or a known database)
- [ ] Material validation scene shows correct PBR response under neutral HDRI
- [ ] Exported textures are at the right resolution (4K hero, 2K environment, 1K prop)
- [ ] Textures are compressed (JPEG for color, PNG for normal/AO) or KTX2 for runtime
- [ ] Material loads correctly in the runtime (Unity HDRP / Three.js / Sketchfab)

## Related Skills

- **Skill 1 (Unity HDRP)** — consumes the PBR materials in the photoreal renderer.
- **Skill 2 (Sketchfab 3D Pipeline)** — defines the export format (GLB 2.0 with embedded PBR textures).
- **Skill 5 (Native Cross-Platform)** — handles the runtime loading of materials on each platform.

## The One-Liner

> *A photoreal twin is built from photoreal materials. The material is what makes the viewer believe "this is real metal, real paint, real skin" — and belief is the entire epistemic point.*
