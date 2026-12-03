---
name: photoreal-unity-hdrp
description: 'Authoring Unity HDRP projects for photorealistic digital twins and physical-environment-aware native applications. Covers HDRP setup, ray-traced lighting, volumetric fog, post-processing volumes, Decal subscenes, APV, path-traced reflections, and performance budgets for native delivery. Use this skill whenever the agent is creating or modifying a Unity project that must look photorealistic, building a digital twin in Unity, configuring HDRP assets, writing custom shaders for HDRP, optimizing for Quest/Vision Pro/mobile GPU, or exporting to native desktop (Windows/macOS/Linux) and mobile (iOS/Android). Also trigger when the user mentions "Unity HDRP", "ray tracing", "path tracing", "volumetrics", "Probe Volume", "Decal Projector", "post-processing", "URP vs HDRP", "Quest rendering", "Vision Pro rendering", or any photorealistic Unity rendering work. This skill rejects LWRP/URP defaults, baked-only lighting for live scenes, and any photoreal pipeline that cannot run on the target native device.'
---

# Unity HDRP · Photorealistic Digital Twin Rendering

## The Constraint

A photorealistic digital twin must convince the viewer that what they are seeing is the estate — the actual pump, the actual street, the actual patient avatar — even though it is a rendered narrative on top of the estate. Unity HDRP is the rendering pipeline that can deliver this on desktop-native and high-end mobile, but only when configured deliberately. Out of the box, Unity ships with URP (Universal Render Pipeline) defaults that produce a flat, cartoonish look; HDRP requires explicit setup, careful lighting, and disciplined asset authoring to reach photorealism.

This skill defines the canonical HDRP configuration for SEARM-style photorealistic twins: the right project template, the right Volume framework, APV (Adaptive Probe Volumes) instead of baked probes, ray-traced reflections where the GPU allows, hybrid path-traced fallback where it does not, and the performance budgets that keep the twin running at 60fps on desktop native and 30-72fps on stand-alone VR/AR headsets.

## Why This Exists

Photorealism is not an aesthetic preference for digital twins — it is an epistemic requirement. The viewer (an auditor, a regulator, a clinician, an engineer) must trust that what they see on the screen corresponds to what is physically true. The moment the twin looks "gamey" — flat lighting, plastic materials, baked shadows that don't move with the sun — the viewer's confidence in the underlying data collapses. A photoreal twin, by contrast, signals "this is a faithful rendering of the estate"; the viewer trusts the data because they trust the rendering.

Unity HDRP is the right tool for this on desktop-native and high-end mobile. URP is faster but cannot achieve photorealism (no ray-traced reflections, no path tracing, no volumetric fog with proper scattering). Built-in (the legacy pipeline) is deprecated. HDRP is the only path to photorealism in Unity.

## When To Apply

Apply this skill whenever you are:

- Creating a new Unity project that must look photorealistic
- Configuring an HDRP asset (HDRP Asset, Volume Profile, APV profile)
- Setting up lighting for a digital twin (Directional + HDRI sky, area lights, emissive materials)
- Authoring custom shaders for HDRP (Shader Graph or HLSL)
- Optimizing HDRP for a target device (desktop GPU, Quest 3, Vision Pro, iPhone 15 Pro+)
- Building the project to native desktop (Windows/macOS/Linux) or mobile (iOS/Android)
- Reviewing a Unity scene that "doesn't look right" (likely a URP default or a missing Volume)

## How To Apply

### Project Setup

Start from the **HDRP template**, not the 3D (URP) or 3D Built-in template:

```bash
# Unity Hub → New Project → HDRP (High Definition Render Pipeline)
# Unity 2022.3 LTS or 6000.0 LTS — both work; 6000.0 has the latest APV and path tracing
```

After project creation, verify the render pipeline is set:

```
Project Settings → Graphics → Scriptable Render Pipeline Settings → HDRPAsset
Project Settings → Quality → HDRP → configured per quality tier
```

If the project was created from the URP template, you must migrate — do not "just switch the SRP asset". Migration requires: replacing the URP asset with an HDRP asset, replacing all URP shaders with HDRP equivalents (Lit → HDRP/Lit, etc.), re-baking lighting, and re-configuring volumes. The migration is non-trivial; starting fresh from the HDRP template is faster.

### The Volume Framework

HDRP uses a stack of Volumes (priority-ordered) to apply rendering settings to the scene. The canonical twin setup uses three Volumes:

1. **Global Volume** (priority 0, isGlobal=true) — the base look: tonemapping (ACES), white balance, color filter, lift/gamma/gain, saturation. This Volume defines the "house look" of the twin.

2. **Scene Volume** (priority 1, isGlobal=true or bounded) — per-scene overrides: exposure, depth of field, motion blur, vignette. For a digital twin, depth of field is usually disabled (everything must be in focus); motion blur is usually disabled (the twin should look like a still photograph even when the camera moves).

3. **Local Volume** (priority 2, isGlobal=false, with a Collider as trigger) — interior overrides: when the camera enters a building, swap to interior lighting (warmer color temperature, lower exposure, different ambient occlusion settings).

Each Volume's profile is an asset (so it can be reused across scenes). The Volume component itself is on a GameObject in the scene.

### Lighting The Twin

The twin's lighting must look like a real photograph, not a render. The recipe:

1. **HDRI Sky** — a high-dynamic-range environment map captures real-world lighting. Use a real HDRI captured on-site (a sunlit street, an industrial interior, a hospital corridor) for the most faithful look. Poly Haven and HDRI Haven are acceptable for generic scenes; for client-specific twins, capture on-site with a 360° camera (Ricoh Theta, Insta360 Pro) and process to HDRI EXR.

2. **Directional Light** — the sun. Match the directional light's rotation to the HDRI's sun position (HDRI Sun in the HDRP asset visualises this). Enable shadows (High quality, distance 100m, normal bias 0.5). Enable specular highlights on the directional light for water/glass reflections.

3. **Adaptive Probe Volumes (APV)** — replace baked light probes with APV. APV bakes a 3D grid of probes that adapt to scene density; the runtime samples the nearest probes and blends. APV is what makes interiors look real without manual probe placement. Enable via Window → Rendering → Probe Volume.

4. **Area Lights** (Rect, Tube, Disc) — for interior lighting (a fluorescent tube, an LED panel, a window). Area lights produce realistic specular highlights that point lights cannot. Use them liberally for any visible light fixture in the twin.

5. **Emissive Materials** — for screens, indicator LEDs, glow signs. Set the material's Emission Color with HDR intensity (> 1.0). Enable "Bake Emissive" if the emissive source is static (it contributes to the baked lighting).

### Post-Processing (The House Look)

The Global Volume's post-processing stack defines the photoreal look. Canonical settings for a digital twin:

| Effect | Setting | Why |
|---|---|---|
| Tonemapping | ACES | Film-like rolloff in highlights; the standard photoreal tonemap |
| White Balance | White: 6500K (outdoor), 4000-5000K (indoor warm) | Matches real-world color temperature |
| Color Filter | None (or slight warm tint for older scenes) | Avoid heavy filters that look "Instagram" |
| Lift/Gamma/Gain | Subtle (±0.05) | Match the HDRI's color cast |
| Saturation | 0 to -5 | Twin renders should not look oversaturated |
| Contrast | +5 to +10 | Slightly punchier than flat |
| Vignette | Off or very subtle (intensity 0.1) | Avoid for technical twins |
| Bloom | Threshold 1.0, intensity 0.2 | Subtle glow on emissive sources only |
| Depth of Field | Off (for technical twins) | Everything must be in focus |
| Motion Blur | Off | Twin should look like a photograph |
| Screen Space Reflections | On (or Ray Traced Reflections on RT GPUs) | Critical for water/glass/metal |
| Screen Space Ambient Occlusion | On, intensity 0.5, radius 0.5 | Adds contact shadows |
| Contact Shadows | On, length 0.15, opacity 1.0 | Sharp small-scale occlusion |
| Volumetric Fog | On for outdoor scenes with atmosphere | Real light scattering through air |
| Motion Vectors | On (required for TAA, ray-traced effects) | TAA reduces shimmer |
| Anti-aliasing | TAA (Temporal Anti-Aliasing) | Best quality for photoreal |

### Ray Tracing (Optional, RT GPUs Only)

If the target device has a ray-tracing GPU (RTX 20+, AMD RX 6000+, Apple M3+, Snapdragon 8 Gen 3+), enable ray-traced effects:

```
Project Settings → HDRP → Ray Tracing → Enable
- Ray-Traced Reflections (replaces SSR for higher quality)
- Ray-Traced Ambient Occlusion (replaces GTAO)
- Ray-Traced Global Illumination (replaces APV for dynamic scenes)
- Ray-Traced Shadows (replaces shadow maps for sharp shadows)
- Path Tracing (offline-quality; for still renders, not real-time)
```

Path Tracing is the gold standard for photoreal stills — it's not real-time but produces images indistinguishable from photography. Use it for marketing renders, hero shots, and the "frozen frame" previews a customer sees in a pitch deck. Use real-time ray tracing for the live, interactive twin.

### Performance Budgets

Photorealism is worthless if the twin runs at 12fps. The performance budget per target device:

| Device | Target FPS | Resolution | RT | Notes |
|---|---|---|---|---|
| Desktop native (RTX 3070+) | 60-120 | 1440p-4K | Yes | Full HDRP, ray-traced reflections |
| Desktop native (GTX 1060+) | 60 | 1080p | No | HDRP without RT, SSR + GTAO |
| Apple Vision Pro | 90 | 4K per eye | Yes (Metal RT) | HDRP with M3+ ray tracing |
| Meta Quest 3 | 72 | 2064x2208 per eye | No | HDRP-VR profile, foveated rendering, lower texture memory |
| iPhone 15 Pro+ | 60 | 1080p | Yes (Metal RT) | HDRP mobile profile, screen-space only |
| Android (Snapdragon 8 Gen 3+) | 60 | 1080p | Yes (Vulkan RT) | HDRP mobile profile, ray queries |
| Older mobile | 30 | 720p | No | Fall back to URP — see Skill 5 |

Measure with the Unity Profiler (Window → Analysis → Profiler). The frame budget breakdown for a photoreal twin:

- CPU main thread: <8ms (scripting + culling)
- CPU render thread: <4ms (draw call submission)
- GPU: <8ms (shading + post)
- Total: <16ms for 60fps, <14ms for 72fps, <11ms for 90fps

If the GPU budget is exceeded, the most common culprits are: too many overdrawn pixels (reduce shader complexity on distant materials), too many shadow casters (use shadow LODs), too many draw calls (use GPU instancing or SRP Batcher), too much VRAM (use texture streaming).

### The Build

For native desktop builds:

```
File → Build Settings → Platform: PC, Mac & Linux Standalone
- Target Platform: Windows / macOS / Linux
- Architecture: x86_64 (or ARM64 for Apple Silicon)
- Development Build: off (for release)
- Scripting Backend: IL2CPP (smaller binary, faster)
- API Compatibility Level: .NET Standard 2.1
```

For mobile:

```
File → Build Settings → Platform: iOS / Android
- iOS: Target Device: iPhone, Camera Usage Description (if AR), Metal
- Android: Minimum API 24, Vulkan, ARM64
- IL2CPP, .NET Standard 2.1
- Strip engine code (smaller binary)
```

For Apple Vision Pro:

```
File → Build Settings → Platform: visionOS
- Apple Developer account required
- Unity PolySpatial for Material customisation
- Hand tracking, eye gaze (with foveated rendering)
```

## Worked Examples

### Example 1 — Setting up the global photoreal Volume

```csharp
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

[RequireComponent(typeof(Volume))]
public class PhotorealTwinLook : MonoBehaviour {
    public Volume volume;
    public VolumeProfile profile;

    void Start() {
        if (volume == null) volume = GetComponent<Volume>();
        volume.isGlobal = true;
        volume.priority = 0;
        volume.weight = 1f;
        volume.sharedProfile = profile;
    }
}
```

The VolumeProfile asset (created via Right-Click → Create → Volume Profile) contains the Overrides for Tonemapping, White Balance, Bloom, SSR, etc.

### Example 2 — Capturing and using an on-site HDRI

```bash
# 1. Capture on-site with Ricoh Theta Z1 (or similar)
# 2. Process to HDR EXR using HDR software (Luminance HDR, Adobe Camera Raw)
# 3. Export as EXR (32-bit float, 8K equirectangular)
# 4. Import into Unity: TextureImporter → Texture Shape: Cube, Mapping: Auto, Convolution: Filtered
# 5. Assign to the HDRP Sky Settings (Volume → Visual Environment → Sky Type: HDRI Sky → HDRI: <texture>)
```

### Example 3 — Path-traced hero render (offline)

```csharp
// Enable Path Tracing for a still render, then disable for runtime
public class PathTracedRender : MonoBehaviour {
    public Volume volume;
    PathTracing pathTracing;

    void OnEnable() {
        if (volume.profile.TryGet<PathTracing>(out var pt)) {
            pathTracing = pt;
            pathTracing.enable.value = true;
            pathTracing.maximumSamples.value = 4096;
            pathTracing.minimumDepth.value = 8;
            pathTracing.maximumDepth.value = 16;
        }
    }

    public IEnumerator CaptureAfterConvergence() {
        // Wait until the path tracer converges (variance < threshold)
        yield return new WaitUntil(() => pathTracing.converged);
        ScreenCapture.CaptureScreenshot("hero_render.png");
        pathTracing.enable.value = false;
    }
}
```

## Test Checklist

- [ ] Project is created from the HDRP template (not URP or Built-in)
- [ ] Global Volume has ACES tonemapping, White Balance, subtle Bloom, SSR/GTAO enabled
- [ ] Lighting uses HDRI Sky + Directional Light with shadows
- [ ] APV is enabled (no manual light probes scattered in the scene)
- [ ] Performance: 60fps on desktop, 72fps on Quest 3, 30fps+ on iPhone 15 Pro
- [ ] No baked-only lighting for live scenes (baked GI + realtime direct for moving objects)
- [ ] Path-traced hero renders used for marketing stills
- [ ] Native desktop build runs without the editor (no editor DLLs in the build)

## Related Skills

- **Skill 2 (Sketchfab 3D Pipeline)** — produces the GLB/GLTF models that HDRP renders.
- **Skill 5 (Native Cross-Platform)** — handles the build/distribution of HDRP binaries.
- **Skill 6 (Photoreal Material Authoring)** — produces the PBR materials HDRP consumes.

## The One-Liner

> *Photorealism is an epistemic signal: if the twin looks like a render, the viewer does not trust the data. If it looks like a photograph, they do.*
