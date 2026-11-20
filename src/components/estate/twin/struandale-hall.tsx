"use client";

/**
 * VVU ESTATE — Struandale Industrial Twin (parametric fixture).
 *
 * Interactive 3D model of the Struandale assembly hall. Zone dimensions
 * derive from the ~44,000 m² covered area and the nine sub-systems in the
 * 2025/26 upgrade announcement. This is PARAMETRIC_FIXTURE data — every
 * polygon carries source_type PARAMETRIC_FIXTURE and stands outside the
 * WORM ledger. Nothing rendered here may be cited as sensor evidence.
 *
 * Built on raw three.js (same engine as the Gqeberha twin) so it shares
 * the already-compiled three module — no extra dependency surface.
 *
 * Camera: drag = orbit, wheel = dolly, right-drag / shift-drag = pan.
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export interface Zone {
  id: string;
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: string;
  label: string;
}

export const ZONES: Zone[] = [
  { id: "Z1", name: "Chassis Line", x: 10, z: 10, w: 60, d: 40, h: 12, color: "#35c4d8", label: "EXTENDED 2025/26" },
  { id: "Z2", name: "Body & Paint", x: 80, z: 10, w: 55, d: 40, h: 14, color: "#e9a82d", label: "LINE 2 · OVENS" },
  { id: "Z3", name: "Cab Marriage", x: 145, z: 10, w: 35, d: 40, h: 16, color: "#b39af5", label: "NEW HOIST 2025" },
  { id: "Z4", name: "Engine Sub-Assembly", x: 190, z: 10, w: 25, d: 40, h: 10, color: "#31c48d", label: "UPDATED TOOLING" },
  { id: "Z5", name: "D-Max Line", x: 10, z: 60, w: 100, d: 50, h: 10, color: "#35c4d8", label: "111/SHIFT · 7TH GEN" },
  { id: "Z6", name: "Truck Line", x: 120, z: 60, w: 70, d: 50, h: 10, color: "#f4ad28", label: "17/SHIFT · N+F SERIES" },
  { id: "Z7", name: "Quality & Test", x: 200, z: 60, w: 15, d: 50, h: 8, color: "#f16b72", label: "DIGITAL TRACEABILITY" },
  { id: "Z8", name: "Utilities", x: 10, z: 120, w: 200, d: 30, h: 8, color: "#31c48d", label: "700kL · RO · COOLING" },
  { id: "Z9", name: "Logistics / Inbound", x: 10, z: 160, w: 200, d: 35, h: 12, color: "#929bad", label: "VSL PANELS · OUTBOUND" },
];

const VSL = { x: 230, z: 20, w: 40, d: 80, h: 10, color: "#31c48d" };
const HALL_W = 300;
const HALL_D = 220;
const SKY = 0x080b11;

interface StruandaleHallProps {
  onSelectZone?: (id: string | null) => void;
}

export function StruandaleHall({ onSelectZone }: StruandaleHallProps = {}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const hoverRef = useRef<{ mesh: THREE.Mesh; baseOpacity: number; zoneId: string } | null>(null);

  const covered = ZONES.reduce((sum, z) => sum + z.w * z.d, 0);
  const zone = ZONES.find((z) => z.id === selected) ?? null;

  function selectZone(id: string | null) {
    setSelected(id);
    selectedRef.current = id;
    onSelectZone?.(id);
  }

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const width = mount.clientWidth;
    const height = mount.clientHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY);
    scene.fog = new THREE.Fog(SKY, 400, 900);

    const camera = new THREE.PerspectiveCamera(45, width / height, 1, 2000);
    camera.position.set(110, 120, 200);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(110, 0, 100);
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.minDistance = 30;
    controls.maxDistance = 400;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    // lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.3));
    const dir = new THREE.DirectionalLight(0xe8f4f7, 0.8);
    dir.position.set(50, 80, 30);
    scene.add(dir);
    const pt = new THREE.PointLight(0x35c4d8, 0.4, 600);
    pt.position.set(110, 40, 100);
    scene.add(pt);

    // ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(HALL_W, HALL_D),
      new THREE.MeshStandardMaterial({ color: 0x0a1520, roughness: 0.9 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(HALL_W / 2, -0.1, HALL_D / 2);
    scene.add(ground);

    // grid
    const grid = new THREE.GridHelper(HALL_W, 30, 0x1a3a4a, 0x0f2530);
    grid.position.set(HALL_W / 2, 0, HALL_D / 2);
    scene.add(grid);

    // zone meshes
    const zoneMeshes: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; label: THREE.Mesh; zone: Zone }[] = [];
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    for (const z of ZONES) {
      const geo = new THREE.BoxGeometry(z.w, z.h, z.d);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(z.color),
        transparent: true,
        opacity: 0.3,
        emissive: new THREE.Color(z.color),
        emissiveIntensity: 0.05,
        roughness: 0.3,
        metalness: 0.1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(z.x + z.w / 2, z.h / 2, z.z + z.d / 2);
      mesh.userData.zoneId = z.id;
      scene.add(mesh);

      const labelGeo = new THREE.PlaneGeometry(z.w * 0.8, 4);
      const labelMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color("#5a6178"),
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
      });
      const label = new THREE.Mesh(labelGeo, labelMat);
      label.position.set(z.x + z.w / 2, z.h + 2, z.z + z.d / 2);
      label.rotation.x = -Math.PI / 2;
      scene.add(label);

      zoneMeshes.push({ mesh, mat, label, zone: z });
    }

    // VSL (wireframe, separate entity)
    const vslGeo = new THREE.BoxGeometry(VSL.w, VSL.h, VSL.d);
    const vslMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(VSL.color),
      transparent: true,
      opacity: 0.15,
      emissive: new THREE.Color(VSL.color),
      emissiveIntensity: 0.03,
      wireframe: true,
    });
    const vsl = new THREE.Mesh(vslGeo, vslMat);
    vsl.position.set(VSL.x + VSL.w / 2, VSL.h / 2, VSL.z + VSL.d / 2);
    scene.add(vsl);

    function setLabelColor(zm: (typeof zoneMeshes)[number], hex: string) {
      (zm.label.material as THREE.MeshBasicMaterial).color.set(hex);
    }

    function onPointerMove(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(zoneMeshes.map((z) => z.mesh));
      if (hits.length > 0) {
        const hit = hits[0].object as THREE.Mesh;
        const zm = zoneMeshes.find((z) => z.mesh === hit);
        if (zm) {
          if (!selectedRef.current || selectedRef.current !== zm.zone.id) {
            renderer.domElement.style.cursor = "pointer";
          }
          hoverRef.current = { mesh: hit, baseOpacity: 0.3, zoneId: zm.zone.id };
        }
      } else {
        renderer.domElement.style.cursor = "default";
        hoverRef.current = null;
      }
    }

    function onClick(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(zoneMeshes.map((z) => z.mesh));
      if (hits.length > 0) {
        const hit = hits[0].object as THREE.Mesh;
        const zm = zoneMeshes.find((z) => z.mesh === hit);
        if (zm) selectZone(zm.zone.id);
      }
    }

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerdown", onClick);

    let raf = 0;
    let alive = true;
    const clock = new THREE.Clock();

    function render() {
      if (!alive) return;
      raf = requestAnimationFrame(render);
      const t = clock.getElapsedTime();
      for (const zm of zoneMeshes) {
        const isSel = selectedRef.current === zm.zone.id;
        const isHov = hoverRef.current?.zoneId === zm.zone.id;
        if (isSel) {
          zm.mat.emissiveIntensity = 0.35 + Math.sin(t * 2) * 0.12;
          zm.mat.opacity = 0.72;
          setLabelColor(zm, zm.zone.color);
        } else if (isHov) {
          zm.mat.emissiveIntensity = 0.22;
          zm.mat.opacity = 0.5;
          setLabelColor(zm, "#5a6178");
        } else {
          zm.mat.emissiveIntensity = 0.05;
          zm.mat.opacity = 0.3;
          setLabelColor(zm, "#5a6178");
        }
      }
      controls.update();
      renderer.render(scene, camera);
    }
    render();

    function onResize() {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    const ro = new ResizeObserver(onResize);
    ro.observe(mount);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onClick);
      controls.dispose();
      renderer.dispose();
      zoneMeshes.forEach((zm) => {
        zm.mesh.geometry.dispose();
        (zm.mesh.material as THREE.Material).dispose();
        zm.label.geometry.dispose();
        (zm.label.material as THREE.Material).dispose();
      });
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      vsl.geometry.dispose();
      vslMat.dispose();
      grid.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="mono text-[18px] font-semibold tracking-[0.2em] text-[var(--ground-lime)]">
            STRUANDALE INDUSTRIAL TWIN
          </h2>
          <div className="vvu-label mt-1">
            assembly hall · 9 zones · ~{(covered / 1000).toFixed(1)}k m² covered · PARAMETRIC_FIXTURE
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="vvu-chip">2025/26 UPGRADE</span>
          <span className="vvu-chip vvu-chip-amber">PARAMETRIC</span>
        </div>
      </header>

      <div className="relative">
        <div
          ref={mountRef}
          className="vvu-panel h-[420px] w-full overflow-hidden p-0 md:h-[560px]"
        />

        {/* legend */}
        <div className="vvu-panel absolute right-3 top-3 max-h-[60%] w-[180px] overflow-y-auto p-2 vvu-scroll">
          <div className="vvu-label mb-1.5">ZONES</div>
          <div className="space-y-0.5">
            {ZONES.map((z) => (
              <button
                key={z.id}
                onClick={() => selectZone(z.id)}
                className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-[var(--ground-panel2)]"
              >
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-[2px]"
                  style={{ background: z.color }}
                />
                <span
                  className={`mono text-[10px] ${
                    selected === z.id ? "text-[var(--ground-text)]" : "text-[var(--ground-text2)]"
                  }`}
                >
                  {z.id} {z.name}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-1.5 border-t border-[var(--ground-line)] pt-1.5">
            <div className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-[2px] border"
                style={{ borderColor: VSL.color }}
              />
              <span className="mono text-[10px] text-[var(--ground-dim)]">VSL (separate)</span>
            </div>
          </div>
        </div>

        {/* selected zone detail */}
        {zone ? (
          <div
            className="vvu-panel absolute bottom-3 left-3 right-3 p-3"
            style={{ borderColor: zone.color }}
          >
            <div
              className="mono text-[12px] font-semibold"
              style={{ color: zone.color }}
            >
              {zone.id} · {zone.name}
            </div>
            <div className="mono mt-1 text-[10.5px] text-[var(--ground-text2)]">
              {zone.label} · {zone.w}×{zone.d}m · H{zone.h}m · {(zone.w * zone.d).toLocaleString()} m² · source_type PARAMETRIC_FIXTURE
            </div>
          </div>
        ) : (
          <div className="vvu-panel absolute bottom-3 left-3 p-2">
            <span className="mono text-[10px] text-[var(--ground-dim)]">
              drag orbits · wheel dollies · right-drag pans · click a zone
            </span>
          </div>
        )}

        {/* disclaimer */}
        <div className="pointer-events-none absolute bottom-3 right-3">
          <span className="mono text-[8px] text-[var(--ground-dim)]">
            PARAMETRIC REFERENCE · NOT SURVEY DATA
          </span>
        </div>
      </div>

      <section className="vvu-panel p-4">
        <div className="vvu-label mb-2">GROUND TRUTH BINDING</div>
        <p className="mono text-[11px] leading-relaxed text-[var(--ground-text2)]">
          This twin is a parametric reference model. Every zone carries
          source_type <span className="text-[var(--ground-amber)]">PARAMETRIC_FIXTURE</span> and
          stands outside the WORM ledger. Zone dimensions are derived from the
          announced ~44,000 m² covered area and the nine sub-systems in the
          2025/26 upgrade — not from a survey. The next epistemic step is to
          seal EdgeEvents whose payloads reference these zone ids, binding live
          hardware-attested telemetry to parametric geometry so massing claims
          graduate from COMPUTED to VERIFIED. Until that binding is sealed,
          nothing rendered here may be cited as sensor evidence.
        </p>
      </section>
    </div>
  );
}

export default StruandaleHall;
