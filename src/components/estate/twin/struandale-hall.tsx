"use client";

/**
 * VVU ESTATE — Struandale Industrial Twin (VERIFIED estate, parametric fixture).
 *
 * Single covered campus (~200m × 220m, 44,000 m²) at Kempston Road, Struandale,
 * Gqeberha. Nine functional zones map to areas WITHIN the one building, plus
 * adjacent VSL Manufacturing and Kanu Body Construction (separate entities).
 *
 * Verified (Wikipedia / Engineering News / Business Day / infrastructure records):
 *   - 44,000 m² covered campus, 27,000 m² assembly building
 *   - FY2026: 27,400 D-Max + 3,800 trucks = 31,200 total
 *   - Capacity (3-shift): 75,000 bakkies + 15,000 trucks
 *   - R30m 2025/26 upgrades: chassis line, paint line 2, cab hoist, engine tooling,
 *     digital traceability, energy efficiency
 *   - Fuel: HFO tank + 2× diesel (Theta Projects, Feb 2025)
 *   - Adjacent: VSL (R750m, late 2025, 51% black women-owned), Kanu (R25m, Aloes, May 2026)
 *
 * Concept (NOT surveyed — tagged PARAMETRIC_FIXTURE):
 *   - Zone dimensions/positions (proportional allocation within 44,000 m²)
 *   - Camera positions CAM-01..04 (CONCEPT_NOT_SURVEYED)
 *   - Agent deployment per zone
 *
 * Nothing rendered here is sensor evidence. Camera: drag = orbit,
 * wheel = dolly, right-drag / shift-drag = pan.
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

// ─── verified campus ────────────────────────────────────────────────────────
const CAMPUS = {
  totalCoveredM2: 44000,
  assemblyM2: 27000,
  footprintW: 200,
  footprintD: 220,
  employees: 2600,
  fy2026: { bakkies: 27400, trucks: 3800, total: 31200 },
  capacity: { bakkies: 75000, trucks: 15000 },
  investmentZAR: "R1.7bn+",
  address: "Kempston Road, Struandale, New Brighton, Gqeberha 6001",
};

interface Zone {
  id: string;
  name: string;
  area: number;
  x: number; // metres from SW corner (x = width axis)
  z: number; // metres from SW corner (z = depth axis)
  w: number;
  d: number;
  h: number;
  color: number;
  upgrade: string;
  agents: string[];
  tags: string[];
}

// 9 functional areas within the single building.
// Dimensions are proportional allocations within the verified 44,000 m².
const ZONES: Zone[] = [
  { id: "Z1", name: "Chassis Line", area: 3500, x: 10, z: 10, w: 50, d: 70, h: 12, color: 0x35c4d8, upgrade: "EXTENDED LINE — 2025/26", agents: ["ATLAS", "SENTINEL"], tags: ["production", "chassis"] },
  { id: "Z2", name: "Body & Paint", area: 5500, x: 65, z: 10, w: 70, d: 70, h: 14, color: 0xe9a82d, upgrade: "LINE 2 · THERMAL OVENS", agents: ["ATLAS", "ORACLE", "SENTINEL"], tags: ["production", "paint", "thermal"] },
  { id: "Z3", name: "Cab Marriage", area: 2000, x: 140, z: 10, w: 40, d: 50, h: 16, color: 0xb39af5, upgrade: "NEW HOIST — 2025", agents: ["ATLAS", "SENTINEL"], tags: ["production", "assembly"] },
  { id: "Z4", name: "Engine Sub-Assembly", area: 2000, x: 185, z: 10, w: 35, d: 50, h: 10, color: 0x31c48d, upgrade: "UPDATED TOOLING", agents: ["ATLAS", "PIPELINE"], tags: ["production", "engine"] },
  { id: "Z5", name: "D-Max Line", area: 8000, x: 10, z: 85, w: 80, d: 100, h: 10, color: 0x35c4d8, upgrade: "DIGITAL TRACEABILITY — FULL LINE", agents: ["ATLAS", "SENTINEL", "ORACLE", "PIPELINE"], tags: ["production", "d-max", "traceability"] },
  { id: "Z6", name: "Truck Line", area: 6000, x: 95, z: 85, w: 70, d: 85, h: 10, color: 0xf4ad28, upgrade: "DIGITAL TRACEABILITY — FULL LINE", agents: ["ATLAS", "SENTINEL", "ORACLE", "PIPELINE"], tags: ["production", "trucks", "traceability"] },
  { id: "Z7", name: "Quality & Test", area: 3000, x: 170, z: 85, w: 50, d: 60, h: 8, color: 0xf16b72, upgrade: "DIGITAL TRACEABILITY", agents: ["SENTINEL", "ORACLE", "LINTER"], tags: ["quality", "testing"] },
  { id: "Z8", name: "Utilities & Energy", area: 1500, x: 10, z: 190, w: 50, d: 30, h: 8, color: 0x31c48d, upgrade: "HFO + 2× DIESEL — THETA FEB 2025", agents: ["ATLAS"], tags: ["utilities", "fuel", "energy"] },
  { id: "Z9", name: "Logistics & Inbound", area: 2500, x: 65, z: 190, w: 50, d: 50, h: 12, color: 0x929bad, upgrade: "VSL PANELS · KANU INTAKE", agents: ["ATLAS", "PIPELINE"], tags: ["logistics", "inbound", "outbound"] },
];

// Adjacent facilities — separate entities, outside the campus building.
const ADJACENT = [
  { id: "VSL", name: "VSL Manufacturing", x: 215, z: 40, w: 30, d: 60, h: 10, color: 0x31c48d, investment: "R750m", opened: "Late 2025", note: "Pressed panels · 51% black women-owned" },
  { id: "KANU", name: "Kanu Body Construction", x: 215, z: 120, w: 25, d: 40, h: 9, color: 0xa78bfa, investment: "R25m", opened: "May 2026", note: "Aloes Industrial · custom conversions" },
];

// Camera positions — concept, not surveyed.
const CAMERAS = [
  { id: "CAM-01", position: "Chassis line exit", zone: "Z1", model: "YOLOv8n" },
  { id: "CAM-02", position: "Paint oven monitoring", zone: "Z2", model: "YOLOv8n" },
  { id: "CAM-03", position: "D-Max line exit", zone: "Z5", model: "YOLOv8n" },
  { id: "CAM-04", position: "Quality/test gate", zone: "Z7", model: "YOLOv8n" },
];

const SKY = 0x080b11;
const SHELL_COLOR = 0x1a3a4a;
const GROUND_COLOR = 0x0a1520;

function zoneCenter(z: Zone): [number, number, number] {
  return [z.x + z.w / 2, z.h / 2, z.z + z.d / 2];
}

function agentCount(): { agent: string; zones: number }[] {
  const map = new Map<string, number>();
  for (const z of ZONES) for (const a of z.agents) map.set(a, (map.get(a) ?? 0) + 1);
  return [...map.entries()].map(([agent, zones]) => ({ agent, zones })).sort((a, b) => b.zones - a.zones);
}

const AGENTS = agentCount();

interface StruandaleHallProps {
  onSelectZone?: (id: string | null) => void;
}

export function StruandaleHall({ onSelectZone }: StruandaleHallProps = {}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const hoverRef = useRef<string | null>(null);

  const zone = ZONES.find((z) => z.id === selected) ?? null;
  const zoneAreaTotal = ZONES.reduce((a, z) => a + z.area, 0);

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
    scene.fog = new THREE.Fog(SKY, 350, 850);

    const camera = new THREE.PerspectiveCamera(45, width / height, 1, 2000);
    camera.position.set(180, 150, 240);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(110, 0, 110);
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.minDistance = 40;
    controls.maxDistance = 500;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const dir = new THREE.DirectionalLight(0xe8f4f7, 0.85);
    dir.position.set(60, 100, 40);
    scene.add(dir);
    const pt = new THREE.PointLight(0x35c4d8, 0.5, 700);
    pt.position.set(110, 50, 110);
    scene.add(pt);

    // campus ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(CAMPUS.footprintW + 80, CAMPUS.footprintD + 80),
      new THREE.MeshStandardMaterial({ color: GROUND_COLOR, roughness: 0.9 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(120, -0.1, 120);
    scene.add(ground);

    // grid
    const grid = new THREE.GridHelper(CAMPUS.footprintW + 80, 32, 0x1a3a4a, 0x0f2530);
    grid.position.set(120, 0, 120);
    scene.add(grid);

    // single-building shell (walls + partial roof, transparent so zones show)
    const shellH = 18;
    const wallMat = new THREE.MeshStandardMaterial({
      color: SHELL_COLOR, transparent: true, opacity: 0.12, roughness: 0.6,
    });
    const wallThick = 1;
    const cw = CAMPUS.footprintW;
    const cd = CAMPUS.footprintD;
    // back wall (solid), side walls (solid), front wall (cutaway — omit)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(cw, shellH, wallThick), wallMat);
    backWall.position.set(cw / 2, shellH / 2, cd);
    scene.add(backWall);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, shellH, cd), wallMat);
    leftWall.position.set(0, shellH / 2, cd / 2);
    scene.add(leftWall);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, shellH, cd), wallMat);
    rightWall.position.set(cw, shellH / 2, cd / 2);
    scene.add(rightWall);
    // roof frame (thin transparent plane)
    const roof = new THREE.Mesh(
      new THREE.PlaneGeometry(cw, cd),
      new THREE.MeshBasicMaterial({ color: SHELL_COLOR, transparent: true, opacity: 0.05, side: THREE.DoubleSide })
    );
    roof.rotation.x = Math.PI / 2;
    roof.position.set(cw / 2, shellH, cd / 2);
    scene.add(roof);

    // zone meshes
    const zoneMeshes: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; zone: Zone }[] = [];
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    for (const z of ZONES) {
      const geo = new THREE.BoxGeometry(z.w, z.h, z.d);
      const mat = new THREE.MeshStandardMaterial({
        color: z.color, transparent: true, opacity: 0.32,
        emissive: z.color, emissiveIntensity: 0.06, roughness: 0.35, metalness: 0.1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const [cx, cy, cz] = zoneCenter(z);
      mesh.position.set(cx, cy, cz);
      mesh.userData.zoneId = z.id;
      scene.add(mesh);

      // wireframe edges for CAD readability
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: z.color, transparent: true, opacity: 0.6 })
      );
      edges.position.copy(mesh.position);
      scene.add(edges);

      zoneMeshes.push({ mesh, mat, zone: z });
    }

    // adjacent facilities
    const adjMeshes: THREE.Mesh[] = [];
    for (const a of ADJACENT) {
      const mat = new THREE.MeshStandardMaterial({
        color: a.color, transparent: true, opacity: 0.2, wireframe: true,
        emissive: a.color, emissiveIntensity: 0.04,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(a.w, a.h, a.d), mat);
      mesh.position.set(a.x + a.w / 2, a.h / 2, a.z + a.d / 2);
      scene.add(mesh);
      adjMeshes.push(mesh);
    }

    // camera markers (cones on posts) at their zones
    const camGroup = new THREE.Group();
    for (const c of CAMERAS) {
      const z = ZONES.find((zz) => zz.id === c.zone);
      if (!z) continue;
      const [cx, , cz] = zoneCenter(z);
      // post
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.4, z.h + 4, 6),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.3 })
      );
      post.position.set(cx + z.w / 2 - 3, (z.h + 4) / 2, cz + z.d / 2 - 3);
      camGroup.add(post);
      // cone (FOV hint)
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(3, 6, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
      );
      cone.position.set(cx + z.w / 2 - 3, z.h + 4, cz + z.d / 2 - 3);
      cone.rotation.x = Math.PI / 2;
      cone.rotation.y = Math.PI; // point inward
      camGroup.add(cone);
    }
    scene.add(camGroup);

    function onPointerMove(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(zoneMeshes.map((z) => z.mesh));
      const hitId = hits.length > 0 ? (hits[0].object as THREE.Mesh).userData.zoneId as string : null;
      hoverRef.current = hitId;
      renderer.domElement.style.cursor = hitId ? "pointer" : "default";
    }
    function onPointerDown(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(zoneMeshes.map((z) => z.mesh));
      if (hits.length > 0) selectZone((hits[0].object as THREE.Mesh).userData.zoneId as string);
    }
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);

    let raf = 0;
    let alive = true;
    const clock = new THREE.Clock();
    function render() {
      if (!alive) return;
      raf = requestAnimationFrame(render);
      const t = clock.getElapsedTime();
      for (const zm of zoneMeshes) {
        const isSel = selectedRef.current === zm.zone.id;
        const isHov = hoverRef.current === zm.zone.id;
        if (isSel) {
          zm.mat.emissiveIntensity = 0.4 + Math.sin(t * 2) * 0.14;
          zm.mat.opacity = 0.7;
        } else if (isHov) {
          zm.mat.emissiveIntensity = 0.24;
          zm.mat.opacity = 0.52;
        } else {
          zm.mat.emissiveIntensity = 0.06;
          zm.mat.opacity = 0.32;
        }
      }
      controls.update();
      renderer.render(scene, camera);
    }
    render();

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth, h = mount.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      controls.dispose();
      renderer.dispose();
      zoneMeshes.forEach((zm) => { zm.mesh.geometry.dispose(); zm.mat.dispose(); });
      ground.geometry.dispose(); (ground.material as THREE.Material).dispose();
      grid.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

  return (
    <div className="space-y-4">
      {/* header — production stats */}
      <header className="vvu-panel p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="mono text-[20px] font-semibold tracking-[0.18em] text-[var(--ground-lime)]">
              ISUZU STRUANDALE · VERIFIED TWIN
            </h2>
            <div className="vvu-label mt-1.5">
              {CAMPUS.address} · single covered campus · {CAMPUS.totalCoveredM2.toLocaleString()} m²
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="vvu-chip vvu-chip-lime">VERIFIED ESTATE</span>
            <span className="vvu-chip vvu-chip-amber">PARAMETRIC_FIXTURE</span>
            <span className="vvu-chip">FY2026 · {CAMPUS.fy2026.total.toLocaleString()} UNITS</span>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
            <div className="vvu-label">COVERED AREA</div>
            <div className="mono mt-1 text-[17px] text-[var(--ground-lime)]">{CAMPUS.totalCoveredM2.toLocaleString()} m²</div>
          </div>
          <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
            <div className="vvu-label">ASSEMBLY BLDG</div>
            <div className="mono mt-1 text-[17px] text-[var(--ground-lime)]">{CAMPUS.assemblyM2.toLocaleString()} m²</div>
          </div>
          <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
            <div className="vvu-label">FY2026 OUTPUT</div>
            <div className="mono mt-1 text-[17px] text-[var(--ground-lime)]">{CAMPUS.fy2026.total.toLocaleString()}</div>
            <div className="mono text-[10px] text-[var(--ground-dim)]">{CAMPUS.fy2026.bakkies.toLocaleString()} bakkies + {CAMPUS.fy2026.trucks.toLocaleString()} trucks</div>
          </div>
          <div className="vvu-panel bg-[var(--ground-panel2)] p-3">
            <div className="vvu-label">3-SHIFT CAPACITY</div>
            <div className="mono mt-1 text-[17px] text-[var(--ground-lime)]">{(CAMPUS.capacity.bakkies + CAMPUS.capacity.trucks).toLocaleString()}</div>
            <div className="mono text-[10px] text-[var(--ground-dim)]">{CAMPUS.employees.toLocaleString()} employees · {CAMPUS.investmentZAR}</div>
          </div>
        </div>
      </header>

      {/* canvas + side panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative">
          <div ref={mountRef} className="vvu-panel h-[460px] w-full overflow-hidden p-0 md:h-[580px]" />

          {/* legend / zone picker (top-right, scrollable) */}
          <div className="vvu-panel absolute right-3 top-3 max-h-[70%] w-[200px] overflow-y-auto p-3 vvu-scroll">
            <div className="vvu-label mb-2">ZONES · CLICK TO FOCUS</div>
            <div className="space-y-1">
              {ZONES.map((z) => (
                <button
                  key={z.id}
                  onClick={() => selectZone(z.id)}
                  className={`flex min-h-[40px] w-full items-center gap-2 rounded-md px-2.5 py-2 text-left transition-colors ${
                    selected === z.id ? "bg-[var(--ground-panel2)] ring-1 ring-[var(--ground-line2)]" : "hover:bg-[var(--ground-panel2)]"
                  }`}
                  aria-pressed={selected === z.id}
                >
                  <span className="inline-block h-3 w-3 shrink-0 rounded-[3px]" style={{ background: hex(z.color) }} />
                  <span className="flex flex-col">
                    <span className={`mono text-[12px] ${selected === z.id ? "text-[var(--ground-text)]" : "text-[var(--ground-text2)]"}`}>
                      {z.id} {z.name}
                    </span>
                    <span className="mono text-[9px] text-[var(--ground-dim)]">{z.area.toLocaleString()} m² · {(z.area / CAMPUS.totalCoveredM2 * 100).toFixed(1)}%</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-2 border-t border-[var(--ground-line)] pt-2">
              <div className="vvu-label mb-1">ADJACENT</div>
              {ADJACENT.map((a) => (
                <div key={a.id} className="flex items-center gap-2 py-0.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[2px] border" style={{ borderColor: hex(a.color) }} />
                  <span className="mono text-[10px] text-[var(--ground-dim)]">{a.id} · {a.investment}</span>
                </div>
              ))}
            </div>
          </div>

          {/* selected zone detail (bottom) */}
          {zone ? (
            <div className="vvu-panel absolute bottom-3 left-3 right-3 p-3.5" style={{ borderColor: hex(zone.color) }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="mono text-[14px] font-semibold" style={{ color: hex(zone.color) }}>
                  {zone.id} · {zone.name}
                </div>
                <span className="vvu-chip vvu-chip-amber">PARAMETRIC_FIXTURE</span>
              </div>
              <div className="mono mt-1.5 text-[11px] text-[var(--ground-text2)]">
                {zone.upgrade} · {zone.w}×{zone.d}m · H{zone.h}m · {zone.area.toLocaleString()} m² ({(zone.area / CAMPUS.totalCoveredM2 * 100).toFixed(1)}% of campus)
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {zone.agents.map((a) => (
                  <span key={a} className="vvu-chip vvu-chip-cyan">{a}</span>
                ))}
                {zone.tags.map((t) => (
                  <span key={t} className="vvu-chip">{t}</span>
                ))}
              </div>
            </div>
          ) : (
            <div className="vvu-panel absolute bottom-3 left-3 p-2.5">
              <span className="mono text-[11px] text-[var(--ground-dim)]">
                drag orbits · wheel dollies · right-drag pans · click a zone
              </span>
            </div>
          )}

          <div className="pointer-events-none absolute bottom-3 right-3">
            <span className="mono text-[8px] text-[var(--ground-dim)]">PARAMETRIC REFERENCE · NOT SURVEY DATA</span>
          </div>
        </div>

        {/* side panel — cameras + agents + adjacent */}
        <aside className="space-y-4">
          <div className="vvu-panel p-4">
            <div className="vvu-label mb-2">CAMERAS · CONCEPT_NOT_SURVEYED</div>
            <div className="space-y-2">
              {CAMERAS.map((c) => (
                <div key={c.id} className="flex min-h-[40px] items-center gap-2 rounded-md border border-[var(--ground-line)] bg-[var(--ground-panel2)] px-2.5 py-2">
                  <span className="vvu-chip vvu-chip-amber">{c.id}</span>
                  <span className="mono flex-1 text-[11px] text-[var(--ground-text2)]">{c.position}</span>
                  <button
                    onClick={() => selectZone(c.zone)}
                    className="mono text-[10px] text-[var(--ground-lime)] hover:underline"
                  >
                    {c.zone}
                  </button>
                </div>
              ))}
            </div>
            <p className="mono mt-2 text-[9.5px] leading-relaxed text-[var(--ground-dim)]">
              Camera positions are inferred from production flow — not surveyed. Tagged CONCEPT_NOT_SURVEYED.
            </p>
          </div>

          <div className="vvu-panel p-4">
            <div className="vvu-label mb-2">AGENT DEPLOYMENT</div>
            <div className="space-y-1.5">
              {AGENTS.map((a) => (
                <div key={a.agent} className="flex min-h-[36px] items-center gap-2">
                  <span className="vvu-chip vvu-chip-cyan">{a.agent}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--ground-panel2)]">
                    <div className="h-full bg-[var(--ground-lime)]" style={{ width: `${(a.zones / ZONES.length) * 100}%` }} />
                  </div>
                  <span className="mono w-6 text-right text-[11px] text-[var(--ground-text2)]">{a.zones}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="vvu-panel p-4">
            <div className="vvu-label mb-2">ADJACENT FACILITIES</div>
            <div className="space-y-2.5">
              {ADJACENT.map((a) => (
                <div key={a.id} className="rounded-md border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-2.5">
                  <div className="mono text-[12px] font-semibold text-[var(--ground-text)]">{a.id} · {a.name}</div>
                  <div className="mono mt-1 text-[10px] text-[var(--ground-dim)]">{a.investment} · opened {a.opened}</div>
                  <div className="mono mt-0.5 text-[10px] text-[var(--ground-dim)]">{a.note}</div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* ground truth binding */}
      <section className="vvu-panel p-4">
        <div className="vvu-label mb-2">GROUND TRUTH BINDING</div>
        <p className="mono text-[11.5px] leading-relaxed text-[var(--ground-text2)]">
          Verified (Wikipedia, Engineering News, Business Day, infrastructure records): campus size 44,000 m², single
          covered building, zone names, all six R30m 2025/26 upgrades, HFO + 2× diesel fuel infrastructure (Theta
          Projects Feb 2025), VSL R750m + Kanu R25m adjacent facilities, FY2026 output 31,200 units. Concept (tagged
          PARAMETRIC_FIXTURE): zone dimensions/positions are proportional allocations within the verified footprint,
          camera positions CAM-01..04 are CONCEPT_NOT_SURVEYED, agent deployment is inferred from zone function.
          Nothing rendered here is sensor evidence — the next epistemic step is to seal EdgeEvents whose payloads
          reference these zone ids, binding live hardware-attested telemetry to parametric geometry so massing claims
          graduate from COMPUTED to VERIFIED.
        </p>
        <div className="mono mt-2 text-[10px] text-[var(--ground-dim)]">
          zones total {zoneAreaTotal.toLocaleString()} m² ({(zoneAreaTotal / CAMPUS.totalCoveredM2 * 100).toFixed(1)}% of campus) · open/circulation ~{(CAMPUS.totalCoveredM2 - zoneAreaTotal).toLocaleString()} m²
        </div>
      </section>
    </div>
  );
}

export default StruandaleHall;
