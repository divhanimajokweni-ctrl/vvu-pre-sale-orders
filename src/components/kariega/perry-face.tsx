"use client";

/**
 * KARIEGA · Perry Face — the embodied face of the agent mesh (raw three.js).
 *
 * WHY RAW THREE.JS (not react-three/fiber):
 *   r3f compiles a large reconciler chunk that, under the 4GB / no-swap sandbox,
 *   OOM-kills next-server when the Perry panel mounts. The proven memory-safe
 *   pattern in this codebase is raw three.js sharing the already-compiled
 *   `three` module (see gqeberha-twin.tsx / struandale-hall.tsx). One renderer,
 *   one scene, one animation loop, cleaned up on unmount.
 *
 * THE FACE — what "Perry" actually is:
 *   The base asset is LeePerrySmith.glb — the canonical photoreal head SCAN.
 *   A scan has NO morph targets and (in this pose) CLOSED eyes. The user's
 *   brief — "eyes opened, realistic, eye contact, expressions, gestures" —
 *   cannot be met by deforming the scan (no morphs) and must not be faked
 *   (No-Primitives Law). The honest, photoreal-credible solution implemented
 *   here:
 *
 *     • EYES OPENED   — two procedural eyeball rigs (sclera + iris + pupil)
 *                       are parented into the eye sockets of the scan. The
 *                       iris is the visible "open eye" disc; the scan's lid
 *                       crease (from the normal map) drapes over the top of
 *                       the iris exactly as a relaxed-open human eye does.
 *     • EYE CONTACT   — the irises track a gaze target. The default target is
 *                       the camera (so Perry looks AT you). Pointer movement
 *                       over the panel shifts the target — Perry's eyes
 *                       follow your cursor. Subtle saccades fire every ~2s.
 *     • EXPRESSIONS   — the scan has no facial morphs, so expression is
 *                       carried honestly by eye state (WIDE for alert,
 *                       SQUINT for listening, DART for talking, SOFT for
 *                       idle) + skin material (alert/fever → red attenuation,
 *                       dry → high clearcoat) + head gesture. No fake mouth.
 *     • GESTURES      — head nod (amplitude-driven when talking), listening
 *                       tilt, idle breathing sway, alert forward snap. Audio
 *                       amplitude flows in via ampRef from the Web Audio
 *                       graph in perry-twin-panel.
 *
 * Everything added is tagged PARAMETRIC_FIXTURE / procedural — it is geometry
 * we authored, not sensor evidence. If the GLB fails to load, ZERO fallback
 * geometry is rendered (No-Primitives Law) and onBlocked fires.
 */

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export type PerryState = "booting" | "idle" | "listening" | "talking" | "alert";

export interface PerryFaceHandle {
  /** Set the live expression; the loop reads this each frame. */
  setExpression: (s: PerryState) => void;
  /** Set the live audio amplitude 0..1 (drives the talking nod). */
  setAmplitude: (a: number) => void;
  /** Update skin-binding telemetry (HR bpm, HYD 0..1). */
  setVitals: (hr: number, hyd: number) => void;
}

interface PerryFaceProps {
  talking?: boolean;
  alert?: boolean;
  listening?: boolean;
  hr?: number;
  hyd?: number;
  ampRef?: React.MutableRefObject<number>;
  onReady?: () => void;
  onBlocked?: (msg: string) => void;
}

const GLB_URL = "/perry/head/LeePerrySmith.glb";
const MAP_URL = "/perry/head/Map-COL.jpg";
const NORMAL_URL = "/perry/head/Infinite-Level_02_Tangent_SmoothUV.jpg";

// Eye rig sizing (PARAMETRIC_FIXTURE — authored geometry, not survey).
// Placement is computed at LOAD time from the scan's real bounding box so
// the irises land in the actual eye sockets and the iris disc pokes proud
// of the closed lid surface (the scan has no morph targets; the iris disc
// renders in front of the lid, reading as an open eye — see makeEye).
const SCLERA_R = 0.066;
const IRIS_R = 0.036;
const PUPIL_R = 0.017;

export function PerryFace({
  talking = false,
  alert = false,
  listening = false,
  hr = 73,
  hyd = 0.82,
  ampRef,
  onReady,
  onBlocked,
}: PerryFaceProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<PerryState>(
    alert ? "alert" : talking ? "talking" : listening ? "listening" : "idle",
  );
  const vitalsRef = useRef({ hr, hyd });
  const onReadyRef = useRef(onReady);
  const onBlockedRef = useRef(onBlocked);
  useEffect(() => { onReadyRef.current = onReady; }, [onReady]);
  useEffect(() => { onBlockedRef.current = onBlocked; }, [onBlocked]);
  useEffect(() => {
    vitalsRef.current = { hr, hyd };
  }, [hr, hyd]);
  useEffect(() => {
    stateRef.current = alert ? "alert" : talking ? "talking" : listening ? "listening" : "idle";
  }, [alert, talking, listening]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let blocked = false;
    let raf = 0;
    let disposed = false;

    // ── renderer / scene / camera ──────────────────────────────────────────
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "pan-y";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a0f);

    const camera = new THREE.PerspectiveCamera(
      38,
      mount.clientWidth / mount.clientHeight,
      0.01,
      100,
    );
    camera.position.set(0, 0, 4);

    // ── photoreal lighting: key (warm) + rim (cool) + ambient + hemi ───────
    const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
    key.position.set(2.6, 1.9, 3.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbcd4ff, 1.1);
    rim.position.set(-3.0, 2.2, -2.6);
    scene.add(rim);
    scene.add(new THREE.AmbientLight(0x223344, 0.55));
    scene.add(new THREE.HemisphereLight(0x9fb4d0, 0x1a1208, 0.35));

    // ── pivot group: all head motion rotates around the neck ───────────────
    const pivot = new THREE.Group();
    pivot.position.y = -0.05; // sit the head slightly above the neck pivot
    scene.add(pivot);

    // ── head group (the loaded scan) — recentered to origin ────────────────
    const headGroup = new THREE.Group();
    pivot.add(headGroup);

    // ── eye rigs (PARAMETRIC_FIXTURE) ──────────────────────────────────────
    // Each eye = a group holding sclera + iris-group. The iris-group rotates
    // to track the gaze target (eye contact). Blink squashes the group on Y.
    interface EyeRig {
      group: THREE.Group;       // positioned in the socket
      iris: THREE.Group;        // rotates to look at gaze target
      pupil: THREE.Mesh;
    }
    function makeEye(x: number, y: number, z: number): EyeRig {
      const g = new THREE.Group();
      g.position.set(x, y, z);

      // sclera — warm white, low roughness so the catchlight reads. Mostly
      // hidden behind the lid surface (the eyeball center is recessed so only
      // the front cap / iris shows through the closed lid).
      const sclera = new THREE.Mesh(
        new THREE.SphereGeometry(SCLERA_R, 32, 32),
        new THREE.MeshStandardMaterial({
          color: 0xf2e6da,
          roughness: 0.22,
          metalness: 0.0,
        }),
      );
      g.add(sclera);

      // iris group — at the front pole of the sclera, proud of the lid.
      const irisGroup = new THREE.Group();
      irisGroup.position.z = SCLERA_R * 0.92;
      g.add(irisGroup);

      const iris = new THREE.Mesh(
        new THREE.CircleGeometry(IRIS_R, 48),
        new THREE.MeshStandardMaterial({
          color: 0x6b4423,            // warm brown iris
          roughness: 0.3,
          metalness: 0.0,
        }),
      );
      irisGroup.add(iris);

      // pupil
      const pupil = new THREE.Mesh(
        new THREE.CircleGeometry(PUPIL_R, 32),
        new THREE.MeshBasicMaterial({ color: 0x05070a }),
      );
      pupil.position.z = 0.0012; // avoid z-fight with iris
      irisGroup.add(pupil);

      // catchlight — a tiny bright speck that sells the "wet eye" look
      const catchlight = new THREE.Mesh(
        new THREE.CircleGeometry(PUPIL_R * 0.45, 16),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      catchlight.position.set(IRIS_R * 0.32, IRIS_R * 0.34, 0.002);
      irisGroup.add(catchlight);

      // eyeliner ring — a thin dark torus at the iris rim that defines the
      // eye opening against the skin. The scan's lid is closed and smooth,
      // so without this rim the iris disc would float on the skin. The ring
      // sits at the lid surface and frames the iris like an open eye.
      const liner = new THREE.Mesh(
        new THREE.TorusGeometry(IRIS_R * 1.04, IRIS_R * 0.16, 12, 48),
        new THREE.MeshBasicMaterial({ color: 0x140a06 }),
      );
      liner.position.z = SCLERA_R * 0.9;
      g.add(liner);

      return { group: g, iris: irisGroup, pupil };
    }

    // Eyes are created inside the GLB callback once the scan's bounding box
    // is known, so the irises land in the real sockets. Null until then; the
    // animation loop skips eye logic while null.
    let leftEye: EyeRig | null = null;
    let rightEye: EyeRig | null = null;

    // ── gaze target (eye contact) ──────────────────────────────────────────
    // Default target = camera (Perry looks at you). Pointer move shifts it.
    const gazeTarget = new THREE.Vector3(0, 0, 4);
    const gazeCurrent = new THREE.Vector3(0, 0, 4); // smoothed
    let saccadeTimer = 0;
    let saccadeOffset = new THREE.Vector2(0, 0);

    function onPointerMove(ev: PointerEvent) {
      if (!mount) return
      const rect = mount.getBoundingClientRect();
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;   // -1..1
      const ny = -((ev.clientY - rect.top) / rect.height) * 2 + 1;  // -1..1
      // project pointer into a point near the camera plane
      gazeTarget.set(nx * 1.2, ny * 0.9, 3.2);
    }
    mount.addEventListener("pointermove", onPointerMove);

    // ── loaders ────────────────────────────────────────────────────────────
    const loader = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();
    let skinMaterials: THREE.MeshPhysicalMaterial[] = [];

    // Load textures in parallel with the GLB.
    let colorMap: THREE.Texture | null = null;
    let normalMap: THREE.Texture | null = null;
    texLoader.load(
      MAP_URL,
      (t) => {
        if (disposed) return;
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        colorMap = t;
        bindSkin();
      },
      undefined,
      (err) => { if (!blocked) handleBlocked(`Map-COL.jpg: ${shortErr(err)}`); },
    );
    texLoader.load(
      NORMAL_URL,
      (t) => {
        if (disposed) return;
        t.colorSpace = THREE.NoColorSpace;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        normalMap = t;
        bindSkin();
      },
      undefined,
      (err) => { if (!blocked) handleBlocked(`Normal: ${shortErr(err)}`); },
    );

    function bindSkin() {
      for (const m of skinMaterials) {
        if (colorMap) m.map = colorMap;
        if (normalMap) m.normalMap = normalMap;
        m.needsUpdate = true;
      }
    }

    function handleBlocked(msg: string) {
      if (blocked || disposed) return;
      blocked = true;
      onBlockedRef.current?.(msg);
    }

    loader.load(
      GLB_URL,
      (gltf) => {
        if (disposed) return;
        const group = gltf.scene;
        const mats: THREE.MeshPhysicalMaterial[] = [];
        group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const m = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            map: colorMap || null,
            normalMap: normalMap || null,
            normalScale: new THREE.Vector2(1.0, 1.0),
            roughness: 0.52,
            metalness: 0.0,
            clearcoat: 0.12,
            clearcoatRoughness: 0.5,
            transmission: 0.08,
            thickness: 1.0,
            attenuationColor: new THREE.Color(0xff6a55),
            attenuationDistance: 0.9,
          });
          mesh.material = m;
          mats.push(m);
        });
        skinMaterials = mats;

        // recenter the scan to origin so the pivot rotates in place
        const box = new THREE.Box3().setFromObject(group);
        const center = box.getCenter(new THREE.Vector3());
        group.position.sub(center);

        // frame the camera to the head
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const fovRad = camera.fov * Math.PI / 180;
        const dist = (maxDim / 2) / Math.tan(fovRad / 2) * 1.35;
        camera.near = dist / 100;
        camera.far = dist * 100;
        camera.updateProjectionMatrix();
        camera.position.set(0, dist * 0.08, dist);
        camera.lookAt(0, 0, 0);

        headGroup.add(group);

        // ── place the procedural eyes in the real sockets ─────────────────
        // The scan is recentered, so headGroup space spans [-size/2, +size/2].
        // Eyes sit slightly above the midline, recessed from the nose tip; the
        // eyeball center z is set so the iris disc (front of the sclera) pokes
        // ~SCLERA_R*0.8 proud of the lid surface at the eye region, reading as
        // an open eye against the closed-lid scan.
        const eyeZ = (size.z / 2) * 0.74 - SCLERA_R * 0.12;
        const eyeX = size.x * 0.165;
        const eyeY = size.y * 0.06;
        leftEye = makeEye(+eyeX, eyeY, eyeZ);
        rightEye = makeEye(-eyeX, eyeY, eyeZ);
        headGroup.add(leftEye.group);
        headGroup.add(rightEye.group);

        onReadyRef.current?.();
      },
      undefined,
      (err) => { if (!blocked) handleBlocked(`LeePerrySmith.glb: ${shortErr(err)}`); },
    );

    // ── blink state ────────────────────────────────────────────────────────
    let blinkT = 0;        // 0..1 progress of current blink (0 = open)
    let blinkOpen = 1;     // current open amount (1 = open, 0 = closed)
    let nextBlinkAt = performance.now() + 3000 + Math.random() * 2500;

    // ── animation loop ─────────────────────────────────────────────────────
    const clock = new THREE.Clock();
    let lastMaterialKey = "";

    function frame() {
      if (disposed) return;
      const t = clock.getElapsedTime();
      const now = performance.now();
      const st = stateRef.current;
      const amp = ampRef?.current ?? 0;
      const { hr, hyd } = vitalsRef.current;

      // ── skin material binding (only on state change — cheap) ─────────────
      const hot = hr > 100;
      const dry = hyd < 0.5;
      const key = `${hot}|${dry}|${st}`;
      if (key !== lastMaterialKey) {
        lastMaterialKey = key;
        for (const m of skinMaterials) {
          if (!m.isMeshPhysicalMaterial) continue;
          if (st === "alert" || hot) {
            m.attenuationColor.setHex(0xff2222);
            m.attenuationDistance = 0.25;
          } else {
            m.attenuationColor.setHex(0xff6a55);
            m.attenuationDistance = 0.9;
          }
          if (dry) { m.clearcoat = 1.0; m.clearcoatRoughness = 0.05; }
          else { m.clearcoat = 0.12; m.clearcoatRoughness = 0.5; }
          m.needsUpdate = true;
        }
      }

      // ── head gesture (state-driven) ──────────────────────────────────────
      switch (st) {
        case "talking":
          pivot.rotation.y = Math.sin(t * 1.8) * (0.10 + amp * 0.16);
          pivot.rotation.x = amp * 0.14 + Math.sin(t * 3.2) * 0.015;
          pivot.rotation.z *= 0.9;
          break;
        case "listening":
          pivot.rotation.y = Math.sin(t * 0.5) * 0.06;
          pivot.rotation.x = Math.sin(t * 0.9) * 0.03; // slow nod
          pivot.rotation.z = 0.05; // curious tilt
          break;
        case "alert":
          pivot.rotation.y *= 0.85;
          pivot.rotation.x = 0.08; // snap forward
          pivot.rotation.z *= 0.85;
          break;
        case "idle":
        case "booting":
        default:
          pivot.rotation.y = Math.sin(t * 0.6) * 0.10;
          pivot.rotation.x = Math.sin(t * 0.4) * 0.012;
          pivot.rotation.z *= 0.92;
          break;
      }

      // ── saccades (random micro-gaze shifts every ~2s) ────────────────────
      saccadeTimer += clock.getDelta();
      if (now > nextBlinkAt) {
        blinkT = 0.0001; // start a blink
        nextBlinkAt = now + 3500 + Math.random() * 3000;
      }
      if (blinkT > 0) {
        blinkT += 0.16; // ~120ms blink
        // open-close-open curve: sin over 0..PI
        blinkOpen = blinkT >= 1 ? 1 : Math.abs(Math.cos(blinkT * Math.PI));
        if (blinkT >= 1) { blinkT = 0; blinkOpen = 1; }
      } else {
        blinkOpen = 1;
      }

      // periodic saccade offset
      const saccPhase = Math.floor(t / 2.0);
      if (saccPhase !== Math.floor((t - 0.016) / 2.0)) {
        saccadeOffset = new THREE.Vector2(
          (Math.random() - 0.5) * 0.08,
          (Math.random() - 0.5) * 0.05,
        );
      }

      // ── gaze smoothing + eye state ───────────────────────────────────────
      gazeCurrent.lerp(gazeTarget, 0.12);
      // eye-state pupil dilation / iris scale
      let irisScale = 1.0;
      let pupilScale = 1.0;
      if (st === "alert") { irisScale = 1.15; pupilScale = 1.25; }       // wide
      else if (st === "listening") { irisScale = 0.92; pupilScale = 0.95; } // squint
      else if (st === "talking") { irisScale = 1.05; pupilScale = 1.1; }  // engaged
      // darting micro-jitter when talking
      const dart = st === "talking"
        ? new THREE.Vector2(Math.sin(t * 7.1) * 0.02, Math.cos(t * 5.3) * 0.015)
        : new THREE.Vector2(0, 0);

      const eyes = [leftEye, rightEye].filter((e): e is EyeRig => e !== null);
      for (const eye of eyes) {
        // squash on Y for blink
        eye.group.scale.y = blinkOpen * 0.6 + 0.4; // never fully collapse
        eye.group.scale.x = 1;
        eye.group.scale.z = 1;

        // iris scale (expression)
        eye.iris.scale.setScalar(irisScale);
        eye.pupil.scale.setScalar(pupilScale);

        // gaze: rotate the iris group to look at gazeCurrent (+ saccade + dart)
        const worldTarget = new THREE.Vector3(
          gazeCurrent.x + saccadeOffset.x + dart.x,
          gazeCurrent.y + saccadeOffset.y + dart.y,
          gazeCurrent.z,
        );
        // convert target into eye-local space
        const localTarget = worldTarget.clone();
        eye.group.worldToLocal(localTarget);
        // face the iris group toward the local target
        const dir = localTarget.normalize();
        // yaw/pitch from direction
        const yaw = Math.atan2(dir.x, dir.z);
        const pitch = Math.atan2(dir.y, Math.sqrt(dir.x * dir.x + dir.z * dir.z));
        // clamp so the iris can't rotate past the sclera rim
        const cy = THREE.MathUtils.clamp(yaw, -0.5, 0.5);
        const cp = THREE.MathUtils.clamp(pitch, -0.4, 0.4);
        eye.iris.rotation.set(cp, cy, 0, "YXZ");
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    // ── resize ─────────────────────────────────────────────────────────────
    function onResize() {
      if (!mount) return;
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
    const ro = new ResizeObserver(onResize);
    ro.observe(mount);

    // ── cleanup ────────────────────────────────────────────────────────────
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      mount.removeEventListener("pointermove", onPointerMove);
      try { renderer.dispose(); } catch { /* noop */ }
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          const m = mesh.material;
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else m?.dispose();
        }
      });
      colorMap?.dispose();
      normalMap?.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [ampRef]);

  return <div ref={mountRef} className="h-full w-full" aria-label="perry photoreal face" />;
}

function shortErr(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 160);
  return String(err).slice(0, 160);
}
