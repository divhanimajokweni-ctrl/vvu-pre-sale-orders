---
name: sketchfab-3d-pipeline
description: The 3D modelling pipeline that produces photorealistic, Sketchfab-publishable, SEARM-grade digital twin assets — covering topology discipline, UV unwrapping, PBR material authoring, decimation for real-time, GLB/GLTF export, and Sketchfab publish workflow. Use this skill whenever the agent is creating or modifying a 3D model that must look photorealistic in Unity HDRP, Three.js, or Sketchfab; exporting to GLB/GLTF; optimising triangle count for real-time rendering; or publishing to Sketchfab. Also trigger when the user mentions "GLB", "GLTF", "FBX", "OBJ", "Sketchfab", "PBR materials", "metallic-roughness", "specular-glossiness", "UV unwrap", "topology", "decimation", "LOD", "triangle count", "draw calls", "Blender", "Maya", "3ds Max", "ZBrush", "Substance Painter", "Marmoset Toolbag", or any 3D asset authoring or export work. This skill rejects non-PBR materials, broken UVs, no-LOD models, and any export that does not pass the GLB validator.
---

# Sketchfab 3D Pipeline · Photorealistic Twin Asset Authoring

## The Pipeline

A photorealistic digital twin asset flows through a strict pipeline from concept to runtime:

```
Concept / scan / reference
    ↓
Blockout (low-poly silhouette)
    ↓
High-poly sculpt (ZBrush / Blender sculpt)
    ↓
Retopology (clean low-poly mesh)
    ↓
UV unwrap (atlas packing)
    ↓
Bake (high → low: normal, AO, curvature, position)
    ↓
PBR material authoring (Substance Painter / Designer)
    ↓
Decimation + LOD generation
    ↓
Export to GLB 2.0 (with embedded textures)
    ↓
Sketchfab publish (CC-BY-4.0 attribution pattern)
    ↓
Runtime consumption (Unity HDRP / Three.js / native)
```

Each stage has canonical tooling, an output contract, and a quality gate. Skipping a stage or rushing the quality gate produces an asset that looks "gamey" — broken normals, stretched UVs, plastic materials, 200MB files that crash mobile GPUs.

## Why This Exists

A digital twin is only as photoreal as the underlying mesh and materials. The Unity HDRP renderer (Skill 1) can do everything right — ray-traced reflections, APV, ACES tonemapping — and the twin still looks fake if the mesh has bad topology (visible smoothing artifacts), bad UVs (stretched textures), bad materials (no roughness variation, uniform albedo), or no LODs (the 4K texture is sampled 2m away on a 1080p screen).

The pipeline above is the discipline that turns a 3D scan or a sculpt into a runtime-ready, photoreal asset that loads in 200ms on a desktop GPU and 1.5s on a Quest 3, with no visible quality loss at viewing distance.

Sketchfab is the canonical publishing target because:
- It hosts GLB/GLTF natively (the runtime format)
- It supports CC-BY-4.0 (the SEARM-required license for public assets)
- It provides a model viewer that customers can inspect without installing anything
- It tracks downloads, views, and attribution (important for asset provenance — see Skill 5 of the SEARM pack)

## When To Apply

Apply this skill whenever you are:

- Creating a new 3D model for a digital twin
- Modifying an existing model (retopo, UV, re-bake, re-material)
- Exporting to GLB/GLTF for runtime consumption
- Publishing to Sketchfab
- Optimising a model for a target device (decimation, LODs, texture compression)
- Reviewing a model that "doesn't look right" in Unity HDRP or Three.js
- Setting up the attribution chain (author → license → runtime asset)

## How To Apply

### Stage 1 — Blockout

Start with a low-poly silhouette of the asset. The goal is to verify proportions, scale, and composition before committing to high-poly work. Use Blender (free) or Maya/3ds Max (commercial).

- Real-world scale: set Blender units to meters; model at 1:1 with reality (a 4.2m pipe is 4.2 Blender units)
- Reference images on background planes (orthographic photos of the real asset)
- Block out at 500-2000 triangles — enough to read the silhouette
- Verify in Unity with the Unity HDRP preview (Skill 1) before moving to high-poly

### Stage 2 — High-Poly Sculpt

In ZBrush or Blender's sculpt mode, push the blockout to high poly (1M-20M triangles). The goal is to capture every visible surface detail: panel gaps, bolts, scratches, dents, surface grain. The high-poly will never run in real-time — it's the source for baking.

- Use Dynamesh (ZBrush) or Dyntopo (Blender) for organic shapes
- Use ZModeler (ZBrush) or Blender modeling for hard-surface details
- Capture surface details that the runtime will read as normal maps (bakes them later)
- Aim for 5M-15M triangles for a hero asset (vehicle, building facade); 1M-3M for a prop

### Stage 3 — Retopology

Create a clean low-poly mesh that captures the silhouette with minimal triangles. This is the mesh that runs in real-time. Use:

- **Blender** (free) — RetopoFlow add-on, or the built-in Poly Build tool
- **Maya** — Quad Draw
- **3D-Coat** — dedicated retopo tool, fast for organic shapes
- **ZBrush** — ZRemesher (auto-retopo, then manual cleanup)

Targets per asset class:

| Asset class | Triangle target | Notes |
|---|---|---|
| Hero asset (vehicle, central character) | 30k-80k | Highest LOD; gets 4K textures |
| Environment asset (building, machine) | 5k-30k | Mid-detail; 2K textures |
| Prop (chair, tool, small item) | 500-5k | Lower-detail; 1K textures |
| Background (distant building, terrain feature) | 100-500 | Silhouette only; 512px textures |

All-quads where possible (better deformations, cleaner normals). Tris acceptable at edge loops. N-gons forbidden (they break normal interpolation).

### Stage 4 — UV Unwrap

UV unwrapping maps the 3D surface to a 2D texture space. Bad UVs produce stretched textures, visible seams, and mipped artifacts. Use:

- **Blender** — Smart UV Project for hard-surface, manual unwrap for hero assets
- **Maya** — UV Editor with unfold
- **RizomUV** — dedicated UV tool, fastest for complex assets
- **3D-Coat** — integrated UV tools

Rules:

- Pack UVs into a single atlas (one material per asset where possible — fewer draw calls)
- Use 80% of the 0-1 UV space (leave margin for mip padding)
- No overlapping UVs (unless intentional — like symmetric halves)
- Seams on hard edges or hidden areas (under the asset, behind panels)
- For tiled textures (bricks, concrete), use a separate UV channel (UV1) with non-overlapping tiles

### Stage 5 — Baking

Bake the high-poly detail onto the low-poly mesh. Tools:

- **Substance Painter** — the industry standard; bakes to PBR-compatible maps
- **Marmoset Toolbag** — fast, high-quality bakes
- **Blender** (Cycles bake) — free, slower
- **xNormal** — free, traditional, command-line capable

Bake these maps at the target texture resolution (typically 4K for hero assets, 2K for environment, 1K for props):

| Map | Channel | Purpose |
|---|---|---|
| **Normal** | tangent-space | High-frequency surface detail (scratches, panel gaps) |
| **Ambient Occlusion** (AO) | grayscale | Contact shadows, crevices |
| **Curvature** | grayscale | Convex/concave edges (for edge wear) |
| **Position** | RGB | World-space position (for tri-planar projection) |
| **Thickness** | grayscale | Cavity, sub-surface scattering masks |
| **Bent Normal** | tangent-space | AO-blurred normal (softens reflections in crevices) |
| **Color ID** | RGB | Material ID per polygon (for masking in Substance) |

### Stage 6 — PBR Material Authoring

In Substance Painter (or Substance Designer for procedural materials), apply PBR materials:

- **Metallic-Roughness** workflow (the GLB standard; do not use Specular-Glossiness — it's deprecated and not supported by GLB)
- **Albedo** (base color) — raw color, no baked lighting (the renderer adds lighting)
- **Normal** — tangent-space, OpenGL convention (GLB standard; DirectX convention is +Y flipped)
- **Roughness** — grayscale, controls specular blur (0 = mirror, 1 = diffuse)
- **Metallic** — binary (0 or 1, with anti-aliasing on edges) — no "half-metallic"
- **AO** — multiply with albedo in the shader (do not bake AO into albedo)
- **Height** (optional) — for parallax / displacement
- **Emissive** (optional) — for glowing parts

Each material layer should have **roughness variation**. Real-world surfaces are never uniform roughness — a metal panel has fingerprints (smoother), scratches (rougher), dust (rougher). Substance Painter's generators (Dirt, Edge Wear, Grunge) add this variation procedurally.

### Stage 7 — Decimation + LODs

For runtime, generate LODs (Level of Detail) so distant instances use lower-poly meshes:

```
LOD0 (close): 30k-80k triangles, 4K textures — full detail
LOD1 (mid):   10k-25k triangles, 2K textures — same silhouette, fewer details
LOD2 (far):    3k-8k triangles,  1K textures — silhouette + base color
LOD3 (very far): 500-2k triangles, 512px texture — silhouette only
```

Tools:
- **Simplygon** (commercial, cloud) — automatic LOD generation with material baking
- **InstaLOD** (commercial, plugin) — fast, integrated with Unity/Unreal
- **Blender** (Decimate modifier) — free, manual
- **MeshLab** (free) — quadric edge collapse decimation

The LOD transition should be invisible. Test by walking the camera from LOD0 to LOD2 distance and watching for pops.

### Stage 8 — GLB 2.0 Export

GLB (binary glTF) is the runtime format. It's a single binary file containing the mesh, materials, textures, and animations. Export from:

- **Blender** — File → Export → glTF 2.0 (.glb)
- **Substance Painter** — File → Export → glTF 2.0
- **Maya** — Babylon.js exporter (plugin)
- **Marmoset Toolbag** — Export → glTF

Export settings (Blender):

```
Format: glTF Binary (.glb)
Geometry:
  ☑ Apply Modifiers (so the decimation is baked in)
  ☑ UVs
  ☑ Normals
  ☑ Tangents (required for normal mapping)
  ☑ Vertex Colors (if used)
  Compression: None (or Meshopt for smaller files)
Materials:
  ☑ Export Materials
  ☐ Strip (keep materials, do not strip)
  PBR: Metallic-Roughness
  ☑ Include Node Animations (if any)
  ☑ Export Textures (embedded in the GLB)
Textures:
  ☑ JPEG (for color, smaller) or PNG (for normal/AO, lossless)
  Quality: 80-90 (for JPEG)
```

### Stage 9 — Sketchfab Publish

Sketchfab is the canonical host. Publish the GLB with proper attribution:

1. Upload the GLB to sketchfab.com
2. Set the title, description, and tags
3. Set the license: CC-BY-4.0 (for public SEARM assets)
4. Credit the author: "Isuzu D-Max" by Şevki ÜNAL (CC BY 4.0)
5. Configure the 3D viewer: lighting, environment, post-processing
6. Copy the model URL — this is the canonical reference for the asset

The Sketchfab URL is then used in:
- The `NOTICE.md` file (per SEARM Skill 5)
- The runtime asset loader (loads the GLB from Sketchfab or a local mirror)
- The attribution UI (shown in the runtime when the asset is displayed)

### Stage 10 — Runtime Consumption

The runtime (Unity HDRP, Three.js, native) loads the GLB:

```js
// Three.js loader
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const loader = new GLTFLoader();
loader.load('./models/isuzu-dmax.glb', (gltf) => {
  scene.add(gltf.scene);
});
```

```csharp
// Unity HDRP — use the glTFast importer or Unity's GLTF importer
// (Unity does not natively import GLB at runtime; use a runtime importer)
// https://github.com/atteneder/glTFast
```

The runtime must:
- Apply its own lighting (the GLB has no baked lighting — it has PBR materials)
- Apply its own post-processing (per Skill 1)
- Render with the runtime's renderer (HDRP, Three.js, native)

## Worked Examples

### Example 1 — A water pipe asset

**Asset class:** environment asset (industrial / IoT vertical)
**Triangle target:** 8k-15k (LOD0), 3k (LOD1), 800 (LOD2)
**Texture resolution:** 2K (LOD0), 1K (LOD1), 512px (LOD2)

Workflow:
1. Blockout: a cylinder with the right diameter and length, plus a flange at each end
2. High-poly: sculpt the weld seams, bolts, surface rust, dents
3. Retopo: 12k quad mesh with hard edges on the flanges
4. UV unwrap: one atlas (UV0) for the body, one for the flanges
5. Bake: Normal (2K tangent-space), AO (2K), Curvature (2K)
6. PBR material: rusty metal base (albedo #5a4a3a, roughness 0.7), with edge wear (roughness 0.3 at the flanges), dirt in the crevices (AO multiplied)
7. LODs: decimate to 3k (LOD1) and 800 (LOD2)
8. Export GLB 2.0 with embedded 2K JPEG textures
9. Publish to Sketchfab as "DN300 Water Pipe" by [author], CC-BY-4.0
10. Runtime: load GLB, apply HDRP lighting, render with ray-traced reflections on the metal flanges

### Example 2 — A vehicle (Isuzu D-Max)

**Asset class:** hero asset
**Triangle target:** 50k-80k (LOD0), 20k (LOD1), 5k (LOD2), 1.5k (LOD3)
**Texture resolution:** 4K (LOD0), 2K (LOD1), 1K (LOD2), 512px (LOD3)

Workflow:
1. Blockout: silhouette of the D-Max at 1:1 scale (5.3m long, 1.8m wide, 1.8m tall)
2. High-poly: sculpt every panel gap, the grille, the headlights, the wheel rims, the tire tread
3. Retopo: 60k quad mesh, all quads on the body panels (clean reflections)
4. UV unwrap: separate UVs for body, wheels, interior, lights (4 materials, 4 draw calls)
5. Bake: 4K Normal, 4K AO, 4K Curvature, 4K Position
6. PBR material: car paint (albedo #c8ff00 lime, roughness 0.15, clearcoat), chrome (roughness 0.05, metallic 1.0), rubber (roughness 0.85), glass (transmission, roughness 0.02, IOR 1.5)
7. LODs: decimate to 20k, 5k, 1.5k
8. Export GLB 2.0 with 4K textures (target file size ~25-35MB; compress with Meshopt if needed)
9. Publish to Sketchfab as "Isuzu D-Max" by Şevki ÜNAL, CC-BY-4.0 (per SEARM Skill 5)
10. Runtime: load GLB, apply HDRP lighting + ray-traced reflections on the car paint and chrome

### Example 3 — Validating a GLB before publish

```bash
# Use the glTF-Validator to check the GLB for spec compliance
# https://github.com/KhronosGroup/glTF-Validator
gltf-validator isuzu-dmax.glb

# Expected output:
# ✓ Valid GLB 2.0
# ✓ Materials use metallic-roughness
# ✓ No unused materials or textures
# ✓ No missing UVs on materials that need them
# ✓ No overlapping UVs (within tolerance)
# ⚠ Hint: texture is 4096x4096 but model is only viewed at 2m distance — consider 2048x2048
```

If the validator reports errors (not warnings), do not publish — fix the issues first.

## Test Checklist

- [ ] Model has 4 LOD levels (LOD0-LOD3) with appropriate triangle counts
- [ ] All-quads topology on hero assets (no tris on reflective surfaces)
- [ ] UVs are packed into the 0-1 space with 80%+ utilisation
- [ ] No overlapping UVs (unless intentional)
- [ ] All materials use Metallic-Roughness workflow (no Specular-Glossiness)
- [ ] Normal maps are OpenGL convention (+Y up)
- [ ] Roughness has variation (no uniform 0.5 — use Substance generators)
- [ ] AO is not baked into albedo (it's a separate map, multiplied in shader)
- [ ] GLB passes glTF-Validator with no errors
- [ ] GLB file size is appropriate for the target device (under 50MB for mobile, under 200MB for desktop)
- [ ] Sketchfab publish includes author name, CC-BY-4.0 license, and tags
- [ ] Runtime loads the GLB and renders it with the runtime's lighting (not Sketchfab's baked lighting)

## Related Skills

- **Skill 1 (Unity HDRP)** — consumes the GLB and renders it photorealistically.
- **Skill 5 (Native Cross-Platform)** — handles the build that ships the GLB to mobile/desktop.
- **Skill 6 (Photoreal Material Authoring)** — produces the PBR textures the materials use.

## The One-Liner

> *A photoreal twin is built from photoreal assets. The pipeline — blockout, sculpt, retopo, UV, bake, PBR, LOD, GLB, Sketchfab — turns a scan or a concept into a runtime-ready, attribution-tracked, license-clean asset.*
