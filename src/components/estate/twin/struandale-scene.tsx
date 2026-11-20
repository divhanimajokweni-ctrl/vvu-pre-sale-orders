"use client";

/**
 * VVU ESTATE — Struandale Industrial Hall 3D scene.
 *
 * Client-only react-three-fiber scene: procedural warehouse hall (walls,
 * roof, racking rows, pallets, dock doors), perimeter fence, yard with
 * lane markings, two trucks looping a route, PTZ cameras with animated
 * FOV cones, optional coverage-union footprint, perimeter breach markers,
 * and GLB accent objects (small car-designer sprue preloaded; heavy
 * city_test.glb toggled by parent).
 *
 * All geometry is PARAMETRIC_FIXTURE — never sensor evidence.
 */

import { Component, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Edges, Grid, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

// ── theme config ────────────────────────────────────────────────────────────

export type ThemeId = "LIME" | "BLUE" | "REAL" | "CAD";

export interface ThemeConfig {
  id: ThemeId;
  sky: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  groundColor: string;
  floorColor: string;
  yardColor: string;
  yardLineColor: string;
  wallColor: string;
  wallOpacity: number;
  wallEdgeColor: string;
  roofColor: string;
  roofOpacity: number;
  rackingColor: string;
  rackingEdgeColor: string;
  palletColor: string;
  dockColor: string;
  truckColor: string;
  truckTrim: string;
  fenceColor: string;
  accentColor: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  dirColor: string;
  dirIntensity: number;
  dirPos: [number, number, number];
  wireframe: boolean;
}

export const THEMES: Record<ThemeId, ThemeConfig> = {
  LIME: {
    id: "LIME",
    sky: "#0b1114",
    fog: "#0d1417",
    fogNear: 60,
    fogFar: 180,
    groundColor: "#0b1114",
    floorColor: "#10160f",
    yardColor: "#0e140c",
    yardLineColor: "#1d2718",
    wallColor: "#1a2415",
    wallOpacity: 0.95,
    wallEdgeColor: "#c8ff00",
    roofColor: "#0e140c",
    roofOpacity: 0.15,
    rackingColor: "#1c2618",
    rackingEdgeColor: "#9dcf00",
    palletColor: "#2a3520",
    dockColor: "#202b18",
    truckColor: "#1d2718",
    truckTrim: "#c8ff00",
    fenceColor: "#3a4a2c",
    accentColor: "#c8ff00",
    hemiSky: "#daf0d5",
    hemiGround: "#0e140c",
    hemiIntensity: 0.9,
    dirColor: "#f6fbd0",
    dirIntensity: 1.0,
    dirPos: [40, 60, 30],
    wireframe: false,
  },
  BLUE: {
    id: "BLUE",
    sky: "#070b14",
    fog: "#0a1020",
    fogNear: 60,
    fogFar: 180,
    groundColor: "#070b14",
    floorColor: "#0c1320",
    yardColor: "#0a101c",
    yardLineColor: "#1a2a44",
    wallColor: "#101a30",
    wallOpacity: 0.95,
    wallEdgeColor: "#63c7d6",
    roofColor: "#0a1020",
    roofOpacity: 0.15,
    rackingColor: "#0f1a2c",
    rackingEdgeColor: "#63c7d6",
    palletColor: "#152030",
    dockColor: "#0e1a2c",
    truckColor: "#0c1a2c",
    truckTrim: "#63c7d6",
    fenceColor: "#2a3a55",
    accentColor: "#63c7d6",
    hemiSky: "#cfe0f5",
    hemiGround: "#0a101c",
    hemiIntensity: 0.9,
    dirColor: "#cfe0ff",
    dirIntensity: 1.0,
    dirPos: [40, 60, 30],
    wireframe: false,
  },
  REAL: {
    id: "REAL",
    sky: "#9aa6ad",
    fog: "#9aa6ad",
    fogNear: 80,
    fogFar: 240,
    groundColor: "#7a7666",
    floorColor: "#6b6960",
    yardColor: "#5c5a52",
    yardLineColor: "#cfc9b8",
    wallColor: "#9a9486",
    wallOpacity: 0.95,
    wallEdgeColor: "#5b554a",
    roofColor: "#7a766c",
    roofOpacity: 0.18,
    rackingColor: "#4a4a52",
    rackingEdgeColor: "#2a2a32",
    palletColor: "#7a5538",
    dockColor: "#3a3a40",
    truckColor: "#2a4a6a",
    truckTrim: "#c8b070",
    fenceColor: "#5a5a52",
    accentColor: "#c8b070",
    hemiSky: "#e8eef0",
    hemiGround: "#5c5a52",
    hemiIntensity: 1.05,
    dirColor: "#fff2d0",
    dirIntensity: 1.5,
    dirPos: [50, 70, 25],
    wireframe: false,
  },
  CAD: {
    id: "CAD",
    sky: "#fafafa",
    fog: "#fafafa",
    fogNear: 120,
    fogFar: 320,
    groundColor: "#fafafa",
    floorColor: "#fafafa",
    yardColor: "#fafafa",
    yardLineColor: "#c8c8c8",
    wallColor: "#fafafa",
    wallOpacity: 0,
    wallEdgeColor: "#0a0a0a",
    roofColor: "#fafafa",
    roofOpacity: 0,
    rackingColor: "#fafafa",
    rackingEdgeColor: "#0a0a0a",
    palletColor: "#fafafa",
    dockColor: "#fafafa",
    truckColor: "#fafafa",
    truckTrim: "#0a0a0a",
    fenceColor: "#666666",
    accentColor: "#0a0a0a",
    hemiSky: "#ffffff",
    hemiGround: "#fafafa",
    hemiIntensity: 0.8,
    dirColor: "#ffffff",
    dirIntensity: 0.8,
    dirPos: [40, 60, 30],
    wireframe: true,
  },
};

// ── site dimensions ────────────────────────────────────────────────────────

const HALL_W = 24; // x
const HALL_D = 16; // z
const HALL_H = 8; // y
const YARD_HALF = 26; // half-extent of paved yard / fence perimeter

// ── helpers ─────────────────────────────────────────────────────────────────

interface MaterialProps {
  color: string;
  wireframe: boolean;
  opacity?: number;
  transparent?: boolean;
}

function mat(t: ThemeConfig, base: { color: string; opacity?: number }): MaterialProps {
  const opacity = base.opacity ?? 1;
  if (t.wireframe) {
    return { color: "#fafafa", wireframe: true, opacity: 0, transparent: true };
  }
  return {
    color: base.color,
    wireframe: false,
    opacity,
    transparent: opacity < 1,
  };
}

// ── lighting & environment ──────────────────────────────────────────────────

function Lights({ t }: { t: ThemeConfig }) {
  return (
    <>
      <hemisphereLight
        args={[t.hemiSky, t.hemiGround, t.hemiIntensity]}
      />
      <directionalLight
        position={t.dirPos}
        intensity={t.dirIntensity}
        color={t.dirColor}
        castShadow
      />
      <ambientLight intensity={0.18} />
    </>
  );
}

// ── ground + yard + lane markings ────────────────────────────────────────────

function Ground({ t }: { t: ThemeConfig }) {
  return (
    <group>
      {/* outer ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color={t.groundColor} roughness={1} metalness={0} />
      </mesh>
      {/* yard pavement (in front of hall, z < 0) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -YARD_HALF / 2]} receiveShadow>
        <planeGeometry args={[YARD_HALF * 2, YARD_HALF]} />
        <meshStandardMaterial color={t.yardColor} roughness={0.95} metalness={0} />
      </mesh>
      {/* lane markings: two parallel lanes through the yard */}
      {[-4, 4].map((z) => (
        <mesh
          key={`lane-${z}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.01, z]}
        >
          <planeGeometry args={[YARD_HALF * 1.8, 0.25]} />
          <meshStandardMaterial
            color={t.yardLineColor}
            emissive={t.yardLineColor}
            emissiveIntensity={t.wireframe ? 0 : 0.25}
            transparent
            opacity={t.wireframe ? 0 : 0.55}
          />
        </mesh>
      ))}
      {/* dashed centerline */}
      {Array.from({ length: 18 }).map((_, i) => {
        const x = -YARD_HALF * 0.9 + i * (YARD_HALF * 1.8) / 17;
        return (
          <mesh
            key={`dash-${i}`}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[x, 0.01, 0]}
          >
            <planeGeometry args={[0.8, 0.18]} />
            <meshStandardMaterial
              color={t.yardLineColor}
              transparent
              opacity={t.wireframe ? 0 : 0.6}
            />
          </mesh>
        );
      })}
      {/* yard edge stripes */}
      {[-YARD_HALF / 2 + 0.4, YARD_HALF / 2 - 0.4].map((zOff) => (
        <mesh
          key={`edge-${zOff}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.011, -zOff]}
        >
          <planeGeometry args={[YARD_HALF * 1.95, 0.18]} />
          <meshStandardMaterial
            color={t.accentColor}
            transparent
            opacity={t.wireframe ? 0 : 0.4}
          />
        </mesh>
      ))}
    </group>
  );
}

// ── warehouse hall: floor + walls + roof ─────────────────────────────────────

function HallShell({ t }: { t: ThemeConfig }) {
  const wallMat = mat(t, { color: t.wallColor, opacity: t.wallOpacity });
  const roofMat = mat(t, { color: t.roofColor, opacity: t.roofOpacity });
  const floorMat = mat(t, { color: t.floorColor });
  const sideThick = 0.25;
  return (
    <group>
      {/* floor slab */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} receiveShadow>
        <planeGeometry args={[HALL_W, HALL_D]} />
        <meshStandardMaterial color={floorMat.color} roughness={0.9} metalness={0} />
      </mesh>
      {/* floor outline for CAD/edge pop */}
      {!t.wireframe && (
        <lineSegments position={[0, 0.05, 0]}>
          <edgesGeometry args={[new THREE.PlaneGeometry(HALL_W, HALL_D).rotateX(-Math.PI / 2)]} />
          <lineBasicMaterial color={t.wallEdgeColor} transparent opacity={0.6} />
        </lineSegments>
      )}

      {/* back wall (opaque) at z = +HALL_D/2 */}
      <mesh position={[0, HALL_H / 2, HALL_D / 2]} castShadow receiveShadow>
        <boxGeometry args={[HALL_W, HALL_H, sideThick]} />
        <meshStandardMaterial
          color={wallMat.color}
          transparent={wallMat.transparent}
          opacity={wallMat.opacity}
          roughness={0.85}
          metalness={0.05}
        />
        {!t.wireframe && <Edges color={t.wallEdgeColor} threshold={15} />}
      </mesh>

      {/* left side wall at x = -HALL_W/2 */}
      <mesh position={[-HALL_W / 2, HALL_H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[sideThick, HALL_H, HALL_D]} />
        <meshStandardMaterial
          color={wallMat.color}
          transparent={wallMat.transparent}
          opacity={wallMat.opacity}
          roughness={0.85}
          metalness={0.05}
        />
        {!t.wireframe && <Edges color={t.wallEdgeColor} threshold={15} />}
      </mesh>

      {/* right side wall at x = +HALL_W/2 */}
      <mesh position={[HALL_W / 2, HALL_H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[sideThick, HALL_H, HALL_D]} />
        <meshStandardMaterial
          color={wallMat.color}
          transparent={wallMat.transparent}
          opacity={wallMat.opacity}
          roughness={0.85}
          metalness={0.05}
        />
        {!t.wireframe && <Edges color={t.wallEdgeColor} threshold={15} />}
      </mesh>

      {/* front wall — cutaway (transparent) at z = -HALL_D/2 */}
      <mesh position={[0, HALL_H / 2, -HALL_D / 2]}>
        <boxGeometry args={[HALL_W, HALL_H, sideThick]} />
        <meshStandardMaterial
          color={wallMat.color}
          transparent
          opacity={t.wireframe ? 0 : 0.1}
          roughness={0.85}
          metalness={0.05}
          depthWrite={false}
        />
        {!t.wireframe && <Edges color={t.wallEdgeColor} threshold={15} />}
      </mesh>

      {/* roof — transparent so you can see inside */}
      <group position={[0, HALL_H + 0.1, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[HALL_W, HALL_D]} />
          <meshStandardMaterial
            color={roofMat.color}
            transparent
            opacity={t.wireframe ? 0 : t.roofOpacity}
            roughness={0.9}
            metalness={0}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        {/* roof outline (always shown so cutaway reads) */}
        <lineSegments>
          <edgesGeometry args={[new THREE.PlaneGeometry(HALL_W, HALL_D).rotateX(Math.PI / 2)]} />
          <lineBasicMaterial color={t.wallEdgeColor} transparent opacity={0.5} />
        </lineSegments>
      </group>
    </group>
  );
}

// ── racking rows + pallets ──────────────────────────────────────────────────

interface RackingRow {
  z: number;
  bays: number;
}

const RACKING_ROWS: RackingRow[] = [
  { z: -5, bays: 4 },
  { z: -1.5, bays: 4 },
  { z: 2, bays: 3 },
  { z: 5.5, bays: 3 },
];

const RACK_W = 1.1; // rack frame depth (z)
const BAY_W = 2.4; // bay width (x)
const RACK_H = 6; // upright height
const BEAM_H = 0.18;
const LEVELS = [1.4, 3.0, 4.6]; // beam levels

function Racking({ t }: { t: ThemeConfig }) {
  const rackMat = mat(t, { color: t.rackingColor });
  return (
    <group>
      {RACKING_ROWS.map((row) => {
        const totalW = row.bays * BAY_W;
        const startX = -totalW / 2 + BAY_W / 2;
        return (
          <group key={`rack-${row.z}`} position={[0, 0, row.z]}>
            {/* uprights per bay */}
            {Array.from({ length: row.bays + 1 }).map((_, i) => {
              const x = -totalW / 2 + i * BAY_W;
              return (
                <group key={`up-${i}`} position={[x, RACK_H / 2, 0]}>
                  <mesh castShadow>
                    <boxGeometry args={[0.12, RACK_H, 0.12]} />
                    <meshStandardMaterial
                      color={rackMat.color}
                      roughness={0.6}
                      metalness={0.6}
                      transparent={rackMat.transparent}
                      opacity={rackMat.opacity}
                    />
                  </mesh>
                </group>
              );
            })}
            {/* horizontal beams per level (per bay) */}
            {LEVELS.map((y) =>
              Array.from({ length: row.bays }).map((_, b) => {
                const x = startX + b * BAY_W;
                return (
                  <group key={`beam-${y}-${b}`} position={[x, y, 0]}>
                    <mesh castShadow>
                      <boxGeometry args={[BAY_W, BEAM_H, 0.08]} />
                      <meshStandardMaterial
                        color={rackMat.color}
                        roughness={0.55}
                        metalness={0.7}
                        transparent={rackMat.transparent}
                        opacity={rackMat.opacity}
                      />
                    </mesh>
                    {/* back beam */}
                    <mesh position={[0, 0, RACK_W]} castShadow>
                      <boxGeometry args={[BAY_W, BEAM_H, 0.08]} />
                      <meshStandardMaterial
                        color={rackMat.color}
                        roughness={0.55}
                        metalness={0.7}
                        transparent={rackMat.transparent}
                        opacity={rackMat.opacity}
                      />
                    </mesh>
                  </group>
                );
              })
            )}
            {/* pallets on random bays (deterministic for stable visuals) */}
            {LEVELS.map((y, li) =>
              Array.from({ length: row.bays }).map((_, b) => {
                const seed = (row.z * 100 + b * 7 + li * 13) | 0;
                const rnd = ((Math.sin(seed) + 1) / 2);
                if (rnd < 0.45) return null;
                const stack = rnd > 0.78 ? 2 : 1;
                const x = startX + b * BAY_W;
                return (
                  <group key={`pal-${y}-${b}`} position={[x, y + BEAM_H / 2, 0]}>
                    {Array.from({ length: stack }).map((_, s) => (
                      <Pallet
                        key={s}
                        t={t}
                        position={[0, 0.12 + s * 0.22, 0]}
                      />
                    ))}
                  </group>
                );
              })
            )}
          </group>
        );
      })}
    </group>
  );
}

function Pallet({
  t,
  position,
}: {
  t: ThemeConfig;
  position: [number, number, number];
}) {
  const palletMat = mat(t, { color: t.palletColor });
  const plankMat = t.wireframe
    ? { color: "#fafafa", transparent: true, opacity: 0 }
    : { color: t.palletColor };
  return (
    <group position={position}>
      {/* base slab */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[BAY_W * 0.85, 0.12, RACK_W * 0.85]} />
        <meshStandardMaterial
          color={plankMat.color}
          roughness={0.85}
          metalness={0.05}
          transparent={palletMat.transparent}
          opacity={palletMat.opacity}
        />
      </mesh>
      {/* pallet top surface stripes */}
      {[0.25, 0, -0.25].map((zOff) => (
        <mesh key={zOff} position={[0, 0.07, zOff]}>
          <boxGeometry args={[BAY_W * 0.82, 0.05, 0.1]} />
          <meshStandardMaterial
            color={plankMat.color}
            roughness={0.85}
            transparent={palletMat.transparent}
            opacity={palletMat.opacity}
          />
        </mesh>
      ))}
    </group>
  );
}

// ── loading docks (back wall) ────────────────────────────────────────────────

const DOCK_W = 2.6;
const DOCK_H = 3.4;
const DOCKS = [-9, -3, 3, 9]; // x positions along back wall

function LoadingDocks({ t }: { t: ThemeConfig }) {
  const dockMat = mat(t, { color: t.dockColor });
  return (
    <group>
      {DOCKS.map((x) => (
        <group key={`dock-${x}`} position={[x, DOCK_H / 2, HALL_D / 2 - 0.18]}>
          {/* dock door frame */}
          <mesh>
            <boxGeometry args={[DOCK_W, DOCK_H, 0.1]} />
            <meshStandardMaterial
              color={dockMat.color}
              roughness={0.7}
              metalness={0.2}
              transparent={dockMat.transparent}
              opacity={dockMat.opacity}
            />
            {!t.wireframe && <Edges color={t.accentColor} threshold={15} />}
          </mesh>
          {/* dock leveler plate (in front of door, outside hall) */}
          <mesh position={[0, -DOCK_H / 2 + 0.05, 0.5]} rotation={[Math.PI / 8, 0, 0]}>
            <boxGeometry args={[DOCK_W * 0.9, 0.08, 1.2]} />
            <meshStandardMaterial
              color={dockMat.color}
              roughness={0.4}
              metalness={0.7}
              transparent={dockMat.transparent}
              opacity={dockMat.opacity}
            />
          </mesh>
          {/* amber dock status light */}
          {!t.wireframe && (
            <mesh position={[DOCK_W / 2 - 0.15, DOCK_H - 0.3, 0.15]}>
              <sphereGeometry args={[0.1, 12, 12]} />
              <meshStandardMaterial
                color={t.accentColor}
                emissive={t.accentColor}
                emissiveIntensity={1.4}
              />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

// ── perimeter fence (post + chain-link pattern) ──────────────────────────────

function Fence({ t }: { t: ThemeConfig }) {
  const posts: { pos: [number, number, number]; rotY: number; len: number }[] = [];
  const span = 2.5;
  const half = YARD_HALF;
  // north + south sides (along x)
  for (let x = -half; x <= half + 0.01; x += span) {
    posts.push({ pos: [x, 0.6, half], rotY: 0, len: 0.08 });
    posts.push({ pos: [x, 0.6, -half], rotY: 0, len: 0.08 });
  }
  // east + west sides (along z)
  for (let z = -half + span; z < half; z += span) {
    posts.push({ pos: [half, 0.6, z], rotY: Math.PI / 2, len: 0.08 });
    posts.push({ pos: [-half, 0.6, z], rotY: Math.PI / 2, len: 0.08 });
  }
  const fenceMat = mat(t, { color: t.fenceColor });
  return (
    <group>
      {posts.map((p, i) => (
        <mesh key={`post-${i}`} position={p.pos} castShadow>
          <boxGeometry args={[0.08, 1.4, 0.08]} />
          <meshStandardMaterial
            color={fenceMat.color}
            roughness={0.7}
            metalness={0.4}
            transparent={fenceMat.transparent}
            opacity={fenceMat.opacity}
          />
        </mesh>
      ))}
      {/* chain-link mesh segments — thin planes with grid texture (line mesh) */}
      <FenceMesh t={t} />
    </group>
  );
}

function FenceMesh({ t }: { t: ThemeConfig }) {
  const half = YARD_HALF;
  const segs: { pos: [number, number, number]; w: number; rotY: number }[] = [
    { pos: [0, 0.7, half], w: half * 2, rotY: 0 },
    { pos: [0, 0.7, -half], w: half * 2, rotY: 0 },
    { pos: [half, 0.7, 0], w: half * 2, rotY: Math.PI / 2 },
    { pos: [-half, 0.7, 0], w: half * 2, rotY: Math.PI / 2 },
  ];
  const color = t.wireframe ? "#666666" : t.fenceColor;
  return (
    <group>
      {segs.map((s, i) => (
        <mesh key={`fm-${i}`} position={s.pos} rotation={[0, s.rotY, 0]}>
          <planeGeometry args={[s.w, 1.2, 24, 4]} />
          <meshStandardMaterial
            color={color}
            wireframe
            transparent
            opacity={t.wireframe ? 0.25 : 0.55}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

// ── trucks looping a route in the yard ───────────────────────────────────────

interface TruckProps {
  t: ThemeConfig;
  phase: number;
}

function Truck({ t, phase }: TruckProps) {
  const groupRef = useRef<THREE.Group>(null);
  const bodyMat = mat(t, { color: t.truckColor });
  const trimMat = t.wireframe
    ? { color: "#fafafa", transparent: true, opacity: 0 }
    : { color: t.truckTrim };

  useFrame(({ clock }) => {
    const g = groupRef.current;
    if (!g) return;
    // loop: parameterize a rectangle path in the yard
    const a = (clock.elapsedTime * 0.18 + phase) % 1;
    // path: rectangle around the yard perimeter (inside fence)
    const hw = YARD_HALF - 4;
    const hd = YARD_HALF - 4;
    let x = 0;
    let z = 0;
    let rotY = 0;
    const seg = a * 4;
    if (seg < 1) {
      const f = seg;
      x = -hw + f * 2 * hw;
      z = -hd;
      rotY = Math.PI / 2;
    } else if (seg < 2) {
      const f = seg - 1;
      x = hw;
      z = -hd + f * 2 * hd;
      rotY = 0;
    } else if (seg < 3) {
      const f = seg - 2;
      x = hw - f * 2 * hw;
      z = hd;
      rotY = -Math.PI / 2;
    } else {
      const f = seg - 3;
      x = -hw;
      z = hd - f * 2 * hd;
      rotY = Math.PI;
    }
    g.position.set(x, 0.55, z);
    g.rotation.y = rotY;
  });

  return (
    <group ref={groupRef}>
      {/* cab */}
      <mesh position={[0.9, 0.45, 0]} castShadow>
        <boxGeometry args={[1.4, 1.2, 1.8]} />
        <meshStandardMaterial
          color={bodyMat.color}
          roughness={0.6}
          metalness={0.3}
          transparent={bodyMat.transparent}
          opacity={bodyMat.opacity}
        />
      </mesh>
      {/* trailer */}
      <mesh position={[-1.4, 0.7, 0]} castShadow>
        <boxGeometry args={[3.4, 1.8, 1.9]} />
        <meshStandardMaterial
          color={bodyMat.color}
          roughness={0.6}
          metalness={0.25}
          transparent={bodyMat.transparent}
          opacity={bodyMat.opacity}
        />
      </mesh>
      {!t.wireframe && (
        <>
          <mesh position={[0.9, 0.45, 0]}>
            <Edges color={trimMat.color} />
          </mesh>
          <mesh position={[-1.4, 0.7, 0]}>
            <Edges color={trimMat.color} />
          </mesh>
        </>
      )}
      {/* wheels */}
      {[
        [0.9, 0.25, 0.95],
        [0.9, 0.25, -0.95],
        [-0.4, 0.25, 0.95],
        [-0.4, 0.25, -0.95],
        [-2.0, 0.25, 0.95],
        [-2.0, 0.25, -0.95],
      ].map((p, i) => (
        <mesh key={`wheel-${i}`} position={p as [number, number, number]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.35, 0.35, 0.3, 12]} />
          <meshStandardMaterial
            color="#0a0a0a"
            roughness={0.85}
            transparent={t.wireframe}
            opacity={t.wireframe ? 0 : 1}
          />
        </mesh>
      ))}
    </group>
  );
}

function Trucks({ t }: { t: ThemeConfig }) {
  return (
    <group>
      <Truck t={t} phase={0} />
      <Truck t={t} phase={0.5} />
    </group>
  );
}

// ── PTZ cameras with sweeping FOV cones ──────────────────────────────────────

interface PTZDef {
  pos: [number, number, number];
  baseRotY: number;
  phase: number;
  color: string;
}

const PTZ_CAMERAS: PTZDef[] = [
  // mounted on yard-side columns, pointing into the yard
  { pos: [-HALL_W / 2, 6.5, -HALL_D / 2 - 1.5], baseRotY: -Math.PI / 4, phase: 0.0, color: "#c8ff00" },
  { pos: [HALL_W / 2, 6.5, -HALL_D / 2 - 1.5], baseRotY: Math.PI / 4, phase: 1.1, color: "#c8ff00" },
  { pos: [-HALL_W / 2, 6.5, HALL_D / 2 - 1], baseRotY: -Math.PI * 0.75, phase: 2.2, color: "#63c7d6" },
  { pos: [HALL_W / 2, 6.5, HALL_D / 2 - 1], baseRotY: Math.PI * 0.75, phase: 3.3, color: "#63c7d6" },
  // yard gate corners
  { pos: [-YARD_HALF + 2, 5.5, -YARD_HALF + 2], baseRotY: Math.PI * 0.25, phase: 4.4, color: "#fbbf24" },
  { pos: [YARD_HALF - 2, 5.5, -YARD_HALF + 2], baseRotY: Math.PI * 0.75, phase: 5.5, color: "#fbbf24" },
];

const SWEEP_AMP = Math.PI / 6; // ±30°
const CAM_RANGE = 16;
const CAM_HALF_FOV = Math.PI / 7;

interface CameraConeProps {
  def: PTZDef;
  t: ThemeConfig;
  showCoverage: boolean;
}

function CameraCone({ def, t, showCoverage }: CameraConeProps) {
  const sweepRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = sweepRef.current;
    if (!g) return;
    const tt = clock.elapsedTime * 0.55 + def.phase;
    g.rotation.y = def.baseRotY + Math.sin(tt) * SWEEP_AMP;
  });

  const coneRadius = CAM_RANGE * Math.tan(CAM_HALF_FOV);
  const coneColor = t.wireframe ? "#0a0a0a" : def.color;
  const columnColor = t.wireframe ? "#fafafa" : "#1d2718";

  // coverage sector on floor (only when toggled on)
  const sectorThetaStart = -Math.PI / 2 + def.baseRotY - SWEEP_AMP;

  return (
    <group position={def.pos}>
      {/* column */}
      <mesh position={[0, -3, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.12, 6, 8]} />
        <meshStandardMaterial color={columnColor} roughness={0.7} metalness={0.5} />
      </mesh>
      {/* camera body */}
      <mesh castShadow>
        <boxGeometry args={[0.3, 0.3, 0.55]} />
        <meshStandardMaterial color={columnColor} roughness={0.6} metalness={0.6} />
      </mesh>
      {/* FOV cone — sweeps */}
      <group ref={sweepRef}>
        <mesh position={[0, 0, CAM_RANGE / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[coneRadius, CAM_RANGE, 18, 1, true]} />
          <meshStandardMaterial
            color={coneColor}
            transparent
            opacity={t.wireframe ? 0.05 : 0.18}
            side={THREE.DoubleSide}
            depthWrite={false}
            emissive={coneColor}
            emissiveIntensity={t.wireframe ? 0 : 0.25}
          />
        </mesh>
      </group>
      {/* coverage sector on floor */}
      {showCoverage && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -def.pos[1] + 0.03, 0]}>
          <ringGeometry args={[0, CAM_RANGE, 32, 1, sectorThetaStart, SWEEP_AMP * 2]} />
          <meshBasicMaterial
            color={coneColor}
            transparent
            opacity={0.18}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

function CameraRig({
  t,
  showCoverage,
}: {
  t: ThemeConfig;
  showCoverage: boolean;
}) {
  return (
    <group>
      {PTZ_CAMERAS.map((def, i) => (
        <CameraCone key={`cam-${i}`} def={def} t={t} showCoverage={showCoverage} />
      ))}
    </group>
  );
}

// ── perimeter breach markers ─────────────────────────────────────────────────

export interface BreachMarker {
  id: string;
  pos: [number, number, number];
  startedAt: number;
}

function BreachMarkerView({
  marker,
  t,
  now,
}: {
  marker: BreachMarker;
  t: ThemeConfig;
  now: number;
}) {
  const age = now - marker.startedAt;
  const FADE = 6000;
  const opacity = Math.max(0, 1 - age / FADE);
  if (opacity <= 0) return null;
  const ringColor = "#fbbf24";
  return (
    <group position={marker.pos}>
      {/* amber ring on fence */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 1.2, 0]}>
        <ringGeometry args={[0.9, 1.15, 32]} />
        <meshBasicMaterial
          color={ringColor}
          transparent
          opacity={opacity * 0.85}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {/* inner pulse ring */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 1.2, 0]}>
        <ringGeometry args={[0.55, 0.7, 24]} />
        <meshBasicMaterial
          color={ringColor}
          transparent
          opacity={opacity * 0.6}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {/* vertical amber beam */}
      <mesh position={[0, 4, 0]}>
        <cylinderGeometry args={[0.08, 0.08, 8, 8]} />
        <meshBasicMaterial
          color={ringColor}
          transparent
          opacity={opacity * 0.7}
          depthWrite={false}
        />
      </mesh>
      {/* beam glow halo */}
      <mesh position={[0, 4, 0]}>
        <cylinderGeometry args={[0.35, 0.35, 8, 12, 1, true]} />
        <meshBasicMaterial
          color={ringColor}
          transparent
          opacity={opacity * 0.18}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

function BreachMarkers({
  markers,
  t,
}: {
  markers: BreachMarker[];
  t: ThemeConfig;
}) {
  const [now, setNow] = useState(() => Date.now());
  useFrame(() => {
    const tNow = Date.now();
    if (Math.abs(tNow - now) > 80) setNow(tNow);
  });
  return (
    <group>
      {markers.map((m) => (
        <BreachMarkerView key={m.id} marker={m} t={t} now={now} />
      ))}
    </group>
  );
}

// ── GLB accent objects ───────────────────────────────────────────────────────

const SMALL_GLB = "/models/robert_n_car_designer_sprue_objects.glb";
const CITY_GLB = "/models/city_test.glb";

useGLTF.preload(SMALL_GLB);

function SmallGlbAccent({
  position,
  scale = 1,
  rotationY = 0,
}: {
  position: [number, number, number];
  scale?: number;
  rotationY?: number;
}) {
  const gltf = useGLTF(SMALL_GLB);
  return (
    <primitive
      object={gltf.scene}
      position={position}
      scale={scale}
      rotation={[0, rotationY, 0]}
    />
  );
}

function CityContext() {
  const gltf = useGLTF(CITY_GLB);
  return (
    <primitive
      object={gltf.scene}
      position={[0, -0.05, 0]}
      scale={1}
    />
  );
}

// ── error boundary for GLB loading ───────────────────────────────────────────

interface EBProps {
  children: ReactNode;
  fallback: ReactNode;
}
class GltfErrorBoundary extends Component<EBProps, { hasError: boolean }> {
  state: { hasError: boolean } = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err: unknown) {
    console.error("GLB load failed:", err);
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

// ── camera reset helper ──────────────────────────────────────────────────────

interface SceneHandle {
  resetCamera: () => void;
}

const DEFAULT_CAM_POS: [number, number, number] = [34, 26, 34];
const DEFAULT_CAM_TARGET: [number, number, number] = [0, 3, 0];

function CameraResetter({
  controlsRef,
  resetSignal,
}: {
  controlsRef: React.MutableRefObject<OrbitControlsImpl | null>;
  resetSignal: number;
}) {
  const { camera } = useThree();
  useEffect(() => {
    if (resetSignal === 0) return;
    camera.position.set(...DEFAULT_CAM_POS);
    const c = controlsRef.current;
    if (c) {
      c.target.set(...DEFAULT_CAM_TARGET);
      c.update();
    }
  }, [resetSignal, camera, controlsRef]);
  return null;
}

// ── scene composition ────────────────────────────────────────────────────────

export interface StruandaleSceneProps {
  theme: ThemeConfig;
  showCoverage: boolean;
  showCity: boolean;
  breaches: BreachMarker[];
  resetSignal: number;
  onWebglFail?: () => void;
}

function SceneContents({
  theme,
  showCoverage,
  showCity,
  breaches,
  resetSignal,
}: Omit<StruandaleSceneProps, "onWebglFail">) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  return (
    <>
      <CameraResetter controlsRef={controlsRef} resetSignal={resetSignal} />
      <color attach="background" args={[theme.sky]} />
      <fog attach="fog" args={[theme.fog, theme.fogNear, theme.fogFar]} />
      <Lights t={theme} />
      <Ground t={theme} />
      <HallShell t={theme} />
      <Racking t={theme} />
      <LoadingDocks t={theme} />
      <Fence t={theme} />
      <Trucks t={theme} />
      <CameraRig t={theme} showCoverage={showCoverage} />
      <BreachMarkers markers={breaches} t={theme} />

      {/* small GLB accents in the yard */}
      <Suspense fallback={null}>
        <SmallGlbAccent position={[14, 0, -16]} scale={1.4} rotationY={0.6} />
        <SmallGlbAccent position={[-15, 0, -20]} scale={1.1} rotationY={-0.4} />
      </Suspense>

      {/* heavy city context — gated by toggle */}
      {showCity && (
        <Suspense
          fallback={
            <mesh position={[0, 4, -40]}>
              <boxGeometry args={[4, 0.5, 4]} />
              <meshBasicMaterial color="#fbbf24" wireframe />
            </mesh>
          }
        >
          <GltfErrorBoundary
            fallback={
              <mesh position={[0, 0, -40]}>
                <boxGeometry args={[20, 1, 20]} />
                <meshStandardMaterial color="#3a2a18" />
              </mesh>
            }
          >
            <CityContext />
          </GltfErrorBoundary>
        </Suspense>
      )}

      {!theme.wireframe && (
        <Grid
          args={[200, 200]}
          position={[0, 0.005, 0]}
          cellSize={4}
          cellThickness={0.5}
          cellColor={theme.yardLineColor}
          sectionSize={20}
          sectionThickness={1}
          sectionColor={theme.accentColor}
          fadeDistance={140}
          fadeStrength={1}
          infiniteGrid
        />
      )}

      <OrbitControls
        ref={controlsRef}
        target={DEFAULT_CAM_TARGET}
        enableDamping
        dampingFactor={0.08}
        minDistance={12}
        maxDistance={90}
        maxPolarAngle={Math.PI / 2.05}
        enablePan
        screenSpacePanning={false}
      />
    </>
  );
}

export default function StruandaleScene(props: StruandaleSceneProps) {
  // probe webgl once via lazy initializer (this file is dynamic ssr:false
  // so document is always available when this runs)
  const [webglFailed] = useState<boolean>(() => {
    try {
      const c = document.createElement("canvas");
      return !Boolean(
        c.getContext("webgl2", { antialias: true }) ??
          c.getContext("webgl", { antialias: true }),
      );
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (webglFailed) props.onWebglFail?.();
  }, [webglFailed, props]);

  if (webglFailed) {
    return (
      <div className="vvu-panel flex h-full items-center justify-center p-6">
        <div className="space-y-2 text-center">
          <div className="mono text-[13px] tracking-[0.2em] text-[var(--ground-amber)]">
            WEBGL UNAVAILABLE
          </div>
          <p className="mono text-[11px] leading-relaxed text-[var(--ground-text2)]">
            The Struandale Industrial Hall requires a WebGL-capable browser.
            Switch to a device with hardware-accelerated graphics to view the
            3D twin.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: DEFAULT_CAM_POS, fov: 45, near: 0.1, far: 600 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      style={{ width: "100%", height: "100%" }}
    >
      <SceneContents
        theme={props.theme}
        showCoverage={props.showCoverage}
        showCity={props.showCity}
        breaches={props.breaches}
        resetSignal={props.resetSignal}
      />
    </Canvas>
  );
}
