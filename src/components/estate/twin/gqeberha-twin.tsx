"use client";

/**
 * VVU ESTATE - Gqeberha parametric twin engine.
 *
 * Client-only Three.js extrusion viewer over the PARAMETRIC_FIXTURE
 * precinct datasets (never sensor evidence). Hand-rolled smooth orbit
 * controls (drag = rotate, wheel = dolly, right-drag / shift-drag = pan),
 * raycast picking, layer toggles and a fail-closed WebGL fallback panel.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  PRECINCTS,
  polygonAreaM2,
  precinctStats,
  type Precinct,
  type TwinFeature,
} from "@/lib/estate/gqeberha";

export type TwinPrecinctId = "gqeberha" | "struandale" | "capetown" | "johannesburg" | "durban";

export interface TwinPick {
  properties: TwinFeature["properties"];
  footprintM2: number;
  volumeM3: number;
}

export interface GqeberhaTwinProps {
  precinctId: TwinPrecinctId;
  heightM?: number;
  showRunoff?: boolean;
  showCadastre?: boolean;
  onSelect?: (pick: TwinPick | null) => void;
}

interface LayerState {
  buildings: boolean;
  edges: boolean;
  terrain: boolean;
  grid: boolean;
  geofence: boolean;
}

interface TwinEngine {
  zoomIn(): void;
  zoomOut(): void;
  reset(): void;
  setAutoRotate(on: boolean): void;
  applyLayers(v: LayerState): void;
}

// ── palette ─────────────────────────────────────────────────────────────
const SKY = 0x0b1114;
const FOG = 0x0d1417;
const TERRAIN_LOW = 0x122126;
const TERRAIN_MID = 0x1a3136;
const TERRAIN_HIGH = 0x274445;
const GRID_COLOR = 0x273d45;
const EDGE_COLOR = 0x7ad8e6;
const GEOFENCE_COLOR = 0x63c7d6;
const COLOR_HOVER = 0xe8b954;
const COLOR_SELECTED = 0x87d69b;

const CATEGORY_COLORS: Record<string, number> = {
  Academic: 0x87d69b,
  Cultural: 0x63c7d6,
  Heritage: 0xe8b954,
  Civic: 0xc7f0f7,
  Commercial: 0x94a8b0,
  Residential: 0x7f9e8e,
  "Mixed-Use": 0xa8c5b8,
  Industrial: 0xf08c70,
  Logistics: 0xd4a373,
  Infrastructure: 0xc586c0,
  Civil: 0x4ec9b0,
};
const DEFAULT_CATEGORY_COLOR = 0x94a8b0;

const TERRAIN_SPAN = 1400;
const TERRAIN_SEGS = 110;
const HEIGHT_EXAGGERATION = 1.2;
const MIN_R = 60;
const MAX_R = 1400;
const MIN_PHI = 0.15;
const MAX_PHI = 1.35;

function projector(p: Precinct): (lon: number, lat: number) => [number, number] {
  const mPerDegLon = 111412.84 * Math.cos((p.center[1] * Math.PI) / 180);
  const mPerDegLat = 111132.92;
  return (lon: number, lat: number) => [
    (lon - p.center[0]) * mPerDegLon,
    (lat - p.center[1]) * mPerDegLat,
  ];
}

const LAYER_DEFS: { key: keyof LayerState; label: string }[] = [
  { key: "buildings", label: "BUILDINGS" },
  { key: "edges", label: "EDGES" },
  { key: "terrain", label: "TERRAIN" },
  { key: "grid", label: "GRID" },
  { key: "geofence", label: "GEOFENCE" },
];

/** One-time cached WebGL capability probe (fail-closed fallback gate). */
let glProbe: boolean | null = null;
function probeWebgl(): boolean {
  if (glProbe !== null) return glProbe;
  try {
    const c = document.createElement("canvas");
    glProbe = Boolean(
      c.getContext("webgl2", { antialias: true }) ?? c.getContext("webgl", { antialias: true }),
    );
  } catch {
    glProbe = false;
  }
  return glProbe;
}

interface PickState {
  id: TwinPrecinctId | null;
  pick: TwinPick | null;
}

export default function GqeberhaTwin({
  precinctId,
  heightM = 520,
  showRunoff = false,
  showCadastre = true,
  onSelect,
}: GqeberhaTwinProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TwinEngine | null>(null);
  const onSelectRef = useRef<GqeberhaTwinProps["onSelect"]>(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Picks are keyed by precinct so a precinct switch invalidates them
  // during render - no reset effect needed.
  const [hoverState, setHoverState] = useState<PickState>({ id: null, pick: null });
  const [selState, setSelState] = useState<PickState>({ id: null, pick: null });
  const hovered = hoverState.id === precinctId ? hoverState.pick : null;
  const selected = selState.id === precinctId ? selState.pick : null;
  const [webglFailed, setWebglFailed] = useState(() => !probeWebgl());
  const [orbiting, setOrbiting] = useState(false);
  const [layers, setLayers] = useState<LayerState>({
    buildings: true,
    edges: true,
    terrain: true,
    grid: true,
    geofence: true,
  });

  const precinct = useMemo(
    () => PRECINCTS.find((p) => p.id === precinctId) ?? PRECINCTS[0],
    [precinctId],
  );
  const stats = useMemo(() => precinctStats(precinct), [precinct]);

  // ── engine lifecycle (rebuilt per precinct) ───────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      // Belt-and-braces beyond probeWebgl(): flip to the fail-closed panel
      // on the next tick so the fallback renders without a crash.
      window.setTimeout(() => setWebglFailed(true), 0);
      return;
    }

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(SKY, 1);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.style.cursor = "grab";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY);
    scene.fog = new THREE.FogExp2(FOG, 0.00028);

    const camera = new THREE.PerspectiveCamera(45, width / height, 2, 12000);

    const hemi = new THREE.HemisphereLight(0xdaf0f5, 0x162429, 1.05);
    const key = new THREE.DirectionalLight(0xf6fbfd, 1.35);
    key.position.set(200, 300, 150);
    const fill = new THREE.DirectionalLight(0x63c7d6, 0.45);
    fill.position.set(-150, 120, -200);
    scene.add(hemi, key, fill);

    const terrainGroup = new THREE.Group();
    const gridGroup = new THREE.Group();
    const buildingsGroup = new THREE.Group();
    const edgesGroup = new THREE.Group();
    const geofenceGroup = new THREE.Group();
    scene.add(terrainGroup, gridGroup, buildingsGroup, edgesGroup, geofenceGroup);

    const toLocal = projector(precinct);

    // ── terrain: vertex-height DTM patch with low/mid/high gradient ────
    const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SPAN, TERRAIN_SPAN, TERRAIN_SEGS, TERRAIN_SEGS);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    let hMin = Infinity;
    let hMax = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const north = -pos.getZ(i);
      const h = precinct.terrainHeight(x, north) * HEIGHT_EXAGGERATION;
      pos.setY(i, h);
      if (h < hMin) hMin = h;
      if (h > hMax) hMax = h;
    }
    const colors = new Float32Array(pos.count * 3);
    const cLow = new THREE.Color(TERRAIN_LOW);
    const cMid = new THREE.Color(TERRAIN_MID);
    const cHigh = new THREE.Color(TERRAIN_HIGH);
    const cTmp = new THREE.Color();
    const hSpan = Math.max(hMax - hMin, 1);
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) - hMin) / hSpan;
      if (t < 0.5) cTmp.copy(cLow).lerp(cMid, t * 2);
      else cTmp.copy(cMid).lerp(cHigh, (t - 0.5) * 2);
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    terrainGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
      metalness: 0,
    });
    terrainGroup.add(new THREE.Mesh(terrainGeo, terrainMat));

    const wireGeo = new THREE.WireframeGeometry(terrainGeo);
    wireGeo.translate(0, 0.6, 0);
    gridGroup.add(
      new THREE.LineSegments(
        wireGeo,
        new THREE.LineBasicMaterial({ color: GRID_COLOR, transparent: true, opacity: 0.26 }),
      ),
    );
    const gridHelper = new THREE.GridHelper(TERRAIN_SPAN, 22, GRID_COLOR, GRID_COLOR);
    gridHelper.position.y = 0.5;
    const ghMat = gridHelper.material as THREE.Material;
    ghMat.transparent = true;
    ghMat.opacity = 0.45;
    gridGroup.add(gridHelper);

    // ── buildings: extruded rings on the DTM ───────────────────────────
    const pickMeshes: THREE.Mesh[] = [];
    const edgeMat = new THREE.LineBasicMaterial({ color: EDGE_COLOR, transparent: true, opacity: 0.35 });
    for (const f of precinct.features) {
      const ring = f.geometry.coordinates[0];
      const pts = ring.map(([lon, lat]) => {
        const [x, n] = toLocal(lon, lat);
        return new THREE.Vector2(x, n);
      });
      const shape = new THREE.Shape(pts);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(f.properties.height, 2),
        bevelEnabled: false,
      });
      geo.rotateX(-Math.PI / 2);

      let minX = Infinity;
      let maxX = -Infinity;
      let minN = Infinity;
      let maxN = -Infinity;
      for (const p of pts) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minN = Math.min(minN, p.y);
        maxN = Math.max(maxN, p.y);
      }
      const footprint = polygonAreaM2(ring);
      const baseY =
        precinct.terrainHeight((minX + maxX) / 2, (minN + maxN) / 2) * HEIGHT_EXAGGERATION +
        f.properties.min_height;

      const catColor = CATEGORY_COLORS[f.properties.category] ?? DEFAULT_CATEGORY_COLOR;
      const mat = new THREE.MeshStandardMaterial({
        color: catColor,
        roughness: 0.85,
        metalness: 0.05,
        flatShading: true,
        emissive: f.properties.landmark ? new THREE.Color(catColor) : new THREE.Color(0x000000),
        emissiveIntensity: f.properties.landmark ? 0.18 : 0,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = baseY;
      mesh.userData = {
        pick: {
          properties: f.properties,
          footprintM2: Math.round(footprint),
          volumeM3: Math.round(footprint * f.properties.height),
        } satisfies TwinPick,
        baseColor: catColor,
      };
      buildingsGroup.add(mesh);
      pickMeshes.push(mesh);

      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
      edges.position.y = baseY;
      edgesGroup.add(edges);
    }

    // ── geofence cadastre rectangle ────────────────────────────────────
    const gf = precinct.geofence;
    const gfCorners: THREE.Vector3[] = (
      [
        [gf.minLon, gf.minLat],
        [gf.maxLon, gf.minLat],
        [gf.maxLon, gf.maxLat],
        [gf.minLon, gf.maxLat],
      ] as [number, number][]
    ).map(([lon, lat]) => {
      const [x, n] = toLocal(lon, lat);
      return new THREE.Vector3(x, 2, -n);
    });
    geofenceGroup.add(
      new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(gfCorners),
        new THREE.LineBasicMaterial({ color: GEOFENCE_COLOR, transparent: true, opacity: 0.6 }),
      ),
    );

    // ── hand-rolled smooth orbit controls ──────────────────────────────
    let maxDist = 120;
    for (const f of precinct.features) {
      for (const [lon, lat] of f.geometry.coordinates[0]) {
        const [x, n] = toLocal(lon, lat);
        maxDist = Math.max(maxDist, Math.hypot(x, n));
      }
    }
    const radius0 = THREE.MathUtils.clamp(maxDist * 1.5, 300, MAX_R);
    const target0 = new THREE.Vector3(0, 40, 0);
    const theta0 = 0.45;
    const phi0 = 1.02;

    const ctrl = {
      target: target0.clone(),
      curR: radius0,
      curTheta: theta0,
      curPhi: phi0,
      desR: radius0,
      desTheta: theta0,
      desPhi: phi0,
      rotating: false,
      panning: false,
      lastX: 0,
      lastY: 0,
      autoRotate: false,
    };

    let hoverMesh: THREE.Mesh | null = null;
    let selectedMesh: THREE.Mesh | null = null;
    const applyMeshColors = () => {
      for (const m of pickMeshes) {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (m === selectedMesh) mat.color.setHex(COLOR_SELECTED);
        else if (m === hoverMesh) mat.color.setHex(COLOR_HOVER);
        else mat.color.setHex(m.userData.baseColor as number);
      }
    };

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const canvas = renderer.domElement;

    const pickAt = (clientX: number, clientY: number): TwinPick | null => {
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      ndc.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(pickMeshes, false);
      return hits.length > 0 ? ((hits[0].object.userData.pick as TwinPick) ?? null) : null;
    };

    const applyLayerState = (v: LayerState) => {
      buildingsGroup.visible = v.buildings;
      edgesGroup.visible = v.edges;
      terrainGroup.visible = v.terrain;
      gridGroup.visible = v.grid;
      geofenceGroup.visible = v.geofence && showCadastre;
    };
    applyLayerState({
      buildings: true,
      edges: true,
      terrain: true,
      grid: true,
      geofence: true,
    });

    engineRef.current = {
      zoomIn: () => {
        ctrl.desR = THREE.MathUtils.clamp(ctrl.desR * 0.8, MIN_R, MAX_R);
      },
      zoomOut: () => {
        ctrl.desR = THREE.MathUtils.clamp(ctrl.desR / 0.8, MIN_R, MAX_R);
      },
      reset: () => {
        ctrl.desR = radius0;
        ctrl.desTheta = theta0;
        ctrl.desPhi = phi0;
        ctrl.target.copy(target0);
        ctrl.autoRotate = false;
        setOrbiting(false);
      },
      setAutoRotate: (on: boolean) => {
        ctrl.autoRotate = on;
      },
      applyLayers: applyLayerState,
    };

    // ── listeners ──────────────────────────────────────────────────────
    const onPointerDown = (e: PointerEvent) => {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // capture unavailable for this pointer id - interaction continues without it
      }
      ctrl.lastX = e.clientX;
      ctrl.lastY = e.clientY;
      if (e.button === 2 || e.shiftKey) {
        ctrl.panning = true;
        canvas.style.cursor = "move";
        return;
      }
      ctrl.rotating = true;
      canvas.style.cursor = "grabbing";
      if (e.button === 0) {
        const p = pickAt(e.clientX, e.clientY);
        selectedMesh = p
          ? (pickMeshes.find((m) => (m.userData.pick as TwinPick) === p) ?? null)
          : null;
        applyMeshColors();
        setSelState({ id: precinctId, pick: p });
        onSelectRef.current?.(p);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (ctrl.rotating || ctrl.panning) {
        const dx = e.clientX - ctrl.lastX;
        const dy = e.clientY - ctrl.lastY;
        ctrl.lastX = e.clientX;
        ctrl.lastY = e.clientY;
        if (ctrl.rotating) {
          ctrl.desTheta -= dx * 0.005;
          ctrl.desPhi = THREE.MathUtils.clamp(ctrl.desPhi - dy * 0.005, MIN_PHI, MAX_PHI);
        } else {
          const panScale = ctrl.curR * 0.0011;
          const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
          const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
          ctrl.target.addScaledVector(right, -dx * panScale);
          ctrl.target.addScaledVector(up, dy * panScale);
        }
        return;
      }
      const p = pickAt(e.clientX, e.clientY);
      const nextMesh = p
        ? (pickMeshes.find((m) => (m.userData.pick as TwinPick) === p) ?? null)
        : null;
      if (nextMesh !== hoverMesh) {
        hoverMesh = nextMesh;
        applyMeshColors();
        canvas.style.cursor = nextMesh ? "pointer" : "grab";
      }
      setHoverState((prev) =>
        prev.id === precinctId && prev.pick?.properties.osm_id === p?.properties.osm_id
          ? prev
          : { id: precinctId, pick: p },
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // pointer already released
      }
      ctrl.rotating = false;
      ctrl.panning = false;
      canvas.style.cursor = hoverMesh ? "pointer" : "grab";
    };

    const onPointerLeave = () => {
      if (!ctrl.rotating && !ctrl.panning) {
        hoverMesh = null;
        applyMeshColors();
        setHoverState({ id: precinctId, pick: null });
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      ctrl.desR = THREE.MathUtils.clamp(ctrl.desR * Math.exp(e.deltaY * 0.0012), MIN_R, MAX_R);
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContextMenu);

    const resize = () => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // ── frame loop ─────────────────────────────────────────────────────
    const clock = new THREE.Clock();
    let raf = 0;
    const offset = new THREE.Vector3();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.1);
      if (ctrl.autoRotate && !ctrl.rotating && !ctrl.panning) {
        ctrl.desTheta += 0.15 * dt;
      }
      const damp = 1 - Math.exp(-dt * 7);
      ctrl.curR += (ctrl.desR - ctrl.curR) * damp;
      ctrl.curTheta += (ctrl.desTheta - ctrl.curTheta) * damp;
      ctrl.curPhi += (ctrl.desPhi - ctrl.curPhi) * damp;
      offset.set(
        ctrl.curR * Math.sin(ctrl.curPhi) * Math.sin(ctrl.curTheta),
        ctrl.curR * Math.cos(ctrl.curPhi),
        ctrl.curR * Math.sin(ctrl.curPhi) * Math.cos(ctrl.curTheta),
      );
      camera.position.copy(ctrl.target).add(offset);
      camera.lookAt(ctrl.target);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    };
    tick();

    // ── teardown ───────────────────────────────────────────────────────
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      const seen = new Set<THREE.Material>();
      scene.traverse((obj) => {
        const o = obj as THREE.Mesh;
        if (o.geometry) o.geometry.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((mm) => seen.add(mm));
        else if (m) seen.add(m);
      });
      seen.forEach((mm) => mm.dispose());
      scene.clear();
      renderer.dispose();
      if (canvas.parentElement === container) container.removeChild(canvas);
      engineRef.current = null;
    };
  }, [precinctId]);

  // layer + orbit side effects
  useEffect(() => {
    engineRef.current?.applyLayers(layers);
  }, [layers, precinctId]);

  useEffect(() => {
    engineRef.current?.setAutoRotate(orbiting);
  }, [orbiting, precinctId]);

  const hudPick = hovered ?? selected;
  const toggleLayer = (k: keyof LayerState) =>
    setLayers((prev) => ({ ...prev, [k]: !prev[k] }));

  if (webglFailed) {
    const rows = PRECINCTS.map((p) => ({ p, s: precinctStats(p) }));
    return (
      <div
        className="vvu-panel flex flex-col justify-center gap-4 p-6"
        style={{ height: heightM }}
        role="status"
      >
        <div className="vvu-chip-amber vvu-chip">WEBGL UNAVAILABLE - FAIL-CLOSED PANEL</div>
        <p className="mono text-[11px] leading-relaxed text-[var(--ground-text2)]">
          The 3D extrusion engine could not acquire a WebGL context. No synthetic
          geometry is substituted. Reference massing statistics remain available below.
        </p>
        <div className="vvu-scroll max-h-[320px] overflow-y-auto">
          <table className="mono w-full text-[11px] text-[var(--ground-text2)]">
            <thead>
              <tr className="vvu-label border-b border-[var(--ground-line)] text-left">
                <th className="py-1.5 pr-3">precinct</th>
                <th className="py-1.5 pr-3 text-right">blds</th>
                <th className="py-1.5 pr-3 text-right">footprint m2</th>
                <th className="py-1.5 pr-3 text-right">volume m3</th>
                <th className="py-1.5 pr-3 text-right">lmk</th>
                <th className="py-1.5 pr-3 text-right">max lvls</th>
                <th className="py-1.5 text-right">max h m</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, s }) => (
                <tr key={p.id} className="border-b border-[var(--ground-line)]/60">
                  <td className="py-1.5 pr-3 text-[var(--ground-text)]">{p.precinct}</td>
                  <td className="py-1.5 pr-3 text-right">{s.buildings}</td>
                  <td className="py-1.5 pr-3 text-right">{s.footprintM2.toLocaleString()}</td>
                  <td className="py-1.5 pr-3 text-right">{s.enclosedVolumeM3.toLocaleString()}</td>
                  <td className="py-1.5 pr-3 text-right">{s.landmarks}</td>
                  <td className="py-1.5 pr-3 text-right">{s.maxLevels}</td>
                  <td className="py-1.5 text-right">{s.maxHeightM}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div
      className="vvu-panel relative overflow-hidden"
      style={{ height: heightM }}
      data-testid="twin-canvas"
    >
      <div ref={containerRef} className="absolute inset-0" />

      {/* hover / selected HUD - top-left */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[70%]">
        {hudPick && (
          <div className="vvu-panel pointer-events-auto px-3 py-2">
            <div className="mono text-[12px] font-semibold text-[var(--ground-text)]">
              {hudPick.properties.name}
              {hudPick.properties.landmark ? (
                <span className="vvu-chip vvu-chip-lime ml-2">LANDMARK</span>
              ) : null}
            </div>
            <div className="vvu-label mt-1">
              {hudPick.properties.category} · h {hudPick.properties.height}m · lvls{" "}
              {hudPick.properties["building:levels"]} · {hudPick.footprintM2.toLocaleString()} m2
              {selected && hudPick === selected ? " · SEALED SELECTION" : ""}
            </div>
          </div>
        )}
        {showRunoff && (
          <div className="mt-2">
            <span className="vvu-chip vvu-chip-cyan">
              RUNOFF C 0.82-0.88 · RATIONAL Q50 · REFERENCE CIVIL AUDIT
            </span>
          </div>
        )}
      </div>

      {/* controls - top-right */}
      <div className="absolute right-3 top-3 z-10 flex max-w-[55%] flex-col items-end gap-2">
        <div className="pointer-events-auto flex gap-1.5">
          <button className="vvu-btn h-8 min-h-8 px-2.5" onClick={() => engineRef.current?.zoomIn()} aria-label="Zoom in">
            +ZOOM
          </button>
          <button className="vvu-btn h-8 min-h-8 px-2.5" onClick={() => engineRef.current?.zoomOut()} aria-label="Zoom out">
            -ZOOM
          </button>
          <button className="vvu-btn h-8 min-h-8 px-2.5" onClick={() => engineRef.current?.reset()} aria-label="Reset view">
            RESET
          </button>
          <button
            className={`vvu-btn h-8 min-h-8 px-2.5 ${orbiting ? "vvu-btn-primary" : ""}`}
            onClick={() => setOrbiting((o) => !o)}
            aria-pressed={orbiting}
            aria-label="Toggle auto orbit"
          >
            ORBIT
          </button>
        </div>
        <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
          {LAYER_DEFS.map((l) => (
            <button
              key={l.key}
              onClick={() => toggleLayer(l.key)}
              aria-pressed={layers[l.key]}
              className={`vvu-chip ${layers[l.key] ? "vvu-chip-cyan" : "opacity-50"}`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {/* epistemic disclaimer - bottom-left */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-[70%]">
        <span className="vvu-chip vvu-chip-amber">
          PARAMETRIC REFERENCE MODEL - source_type PARAMETRIC_FIXTURE · NOT sensor evidence
        </span>
      </div>

      {/* massing stats - bottom-right */}
      <div className="pointer-events-none absolute bottom-3 right-3 z-10 hidden sm:block">
        <span className="vvu-chip">
          {stats.buildings} BLDS · {stats.footprintM2.toLocaleString()} M2 FOOTPRINT ·{" "}
          {stats.enclosedVolumeM3.toLocaleString()} M3 · {stats.landmarks} LNDMRK
        </span>
      </div>
    </div>
  );
}
