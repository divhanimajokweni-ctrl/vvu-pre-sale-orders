'use client'

// ============================================================================
// VVU BOX v1 — Single Enclosure 3D Rotation Viewer.
//
// Every 3D rotation is three turns, one about each axis.
// The box turns by R = R_z(ψ) R_y(θ) R_x(φ): first φ about x, then θ about y,
// then ψ about z — each matrix filled with live cos and sin.
//
// The corner (1,1,1) never changes length, because RRᵀ = I and det R = 1.
// In R_y, +sin θ sits top right and −sin θ bottom left. That is not a typo:
// all three turn counter-clockwise looking down their axis.
//
// Enclosure: 100 × 100 × 40 mm IP67 PVC (1:1 drill template + SOP v2).
// Board 1 (Field Node) bottom, Board 2 (Voucher Host) on 12 mm standoffs.
// PRICES OF RECORD: VVU_RATE_CARD.md (VVU-AGMT-2026-V1) — Home rent R399/mo.
// ============================================================================

import { useEffect, useRef, useState } from 'react'
import { Layers, Pause, Play, RotateCcw } from 'lucide-react'
import { SectionTitle } from './shared'

// ── Euler rotation math — hand-built, nothing hidden ─────────────────────────
type Mat3 = readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]]
type Vec3 = readonly [number, number, number]

const DEG = Math.PI / 180

// first φ about x — counter-clockwise looking down the x axis
const rotX = (p: number): Mat3 => [
  [1, 0, 0],
  [0, Math.cos(p), -Math.sin(p)],
  [0, Math.sin(p), Math.cos(p)],
]
// then θ about y — NOTE: +sin θ top right, −sin θ bottom left (not a typo)
const rotY = (t: number): Mat3 => [
  [Math.cos(t), 0, Math.sin(t)],
  [0, 1, 0],
  [-Math.sin(t), 0, Math.cos(t)],
]
// then ψ about z — counter-clockwise looking down the z axis
const rotZ = (s: number): Mat3 => [
  [Math.cos(s), -Math.sin(s), 0],
  [Math.sin(s), Math.cos(s), 0],
  [0, 0, 1],
]

const mul3 = (A: Mat3, B: Mat3): Mat3 => {
  const C: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]
  return C as unknown as Mat3
}
const apply3 = (M: Mat3, v: Vec3): Vec3 => [
  M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
  M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
  M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
]
const det3 = (M: Mat3): number =>
  M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1])
  - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0])
  + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0])
// max |RRᵀ − I| — should stay at floating-point zero
const orthoErr = (M: Mat3): number => {
  let worst = 0
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const cell = M[i][0] * M[j][0] + M[i][1] * M[j][1] + M[i][2] * M[j][2] - (i === j ? 1 : 0)
      worst = Math.max(worst, Math.abs(cell))
    }
  return worst
}

const fmt = (v: number): string => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3)

// ── the enclosure, in millimetres (100 × 100 × 40, drill template of record) ─
const MM = { w: 100, h: 40, d: 100 }

// ── canvas constants ────────────────────────────────────────────────────────
const LOGICAL = 380
const SCALE = 1.5          // px per mm at the focal plane
const CAM_Z = 320          // camera distance along +z, mm·SCALE units
const F = 300              // focal length, px

interface P3 { x: number; y: number; z: number }
const v = (x: number, y: number, z: number): P3 => ({ x, y, z })

function VvuBoxCanvas({ phi, theta, psi, xray }: { phi: number; theta: number; psi: number; xray: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = LOGICAL * dpr
    canvas.height = LOGICAL * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, LOGICAL, LOGICAL)

    // R = R_z(ψ) R_y(θ) R_x(φ) — first φ about x, then θ about y, then ψ about z
    const R = mul3(rotZ(psi * DEG), mul3(rotY(theta * DEG), rotX(phi * DEG)))
    const rot = (p: P3): P3 => {
      const r = apply3(R, [p.x, p.y, p.z])
      return { x: r[0], y: r[1], z: r[2] }
    }
    const project = (p: P3): { sx: number; sy: number; depth: number } => {
      const depth = CAM_Z - p.z * SCALE
      return {
        sx: LOGICAL / 2 + (F * p.x * SCALE) / depth,
        sy: LOGICAL / 2 - (F * p.y * SCALE) / depth,
        depth,
      }
    }

    const hw = MM.w / 2, hh = MM.h / 2, hd = MM.d / 2
    // the eight corners — corner (1,1,1) is the highlighted one
    const corners: P3[] = [
      v(-hw, -hh, -hd), v(hw, -hh, -hd), v(hw, hh, -hd), v(-hw, hh, -hd),
      v(-hw, -hh, hd), v(hw, -hh, hd), v(hw, hh, hd), v(-hw, hh, hd),
    ].map(rot)
    const pt = corners.map(project)

    const strokePoly = (pts: { sx: number; sy: number }[], close: boolean, style: string, width = 1) => {
      if (pts.length < 2) return
      ctx.beginPath()
      ctx.moveTo(pts[0].sx, pts[0].sy)
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy)
      if (close) ctx.closePath()
      ctx.strokeStyle = style
      ctx.lineWidth = width
      ctx.stroke()
    }
    // halo-backed canvas text — readable over wireframe lines
    const label = (str: string, x: number, y: number, color: string, align: CanvasTextAlign = 'center') => {
      ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.textAlign = align
      ctx.lineWidth = 2.5
      ctx.strokeStyle = 'rgba(8,12,10,0.85)'
      ctx.strokeText(str, x, y)
      ctx.fillStyle = color
      ctx.fillText(str, x, y)
    }

    // faces — painter's algorithm: farthest from the camera drawn first
    const FACES = [
      { idx: [4, 5, 6, 7], label: 'TOP · KEYPAD + OLED', normal: v(0, 1, 0), fill: 'rgba(16,185,129,0.16)', edge: 'rgba(16,185,129,0.55)' }, // y+ (lid)
      { idx: [5, 1, 2, 6], label: '', normal: v(1, 0, 0), fill: 'rgba(120,140,130,0.14)', edge: 'rgba(160,180,170,0.4)' }, // x+ (right)
      { idx: [0, 4, 7, 3], label: '', normal: v(-1, 0, 0), fill: 'rgba(120,140,130,0.10)', edge: 'rgba(160,180,170,0.4)' }, // x− (left)
      { idx: [1, 0, 3, 2], label: '', normal: v(0, 0, -1), fill: 'rgba(120,140,130,0.10)', edge: 'rgba(160,180,170,0.4)' }, // z− (back)
      { idx: [4, 0, 1, 5], label: '', normal: v(0, -1, 0), fill: 'rgba(120,140,130,0.12)', edge: 'rgba(160,180,170,0.4)' }, // y− (bottom)
      { idx: [7, 6, 2, 3], label: 'FRONT WALL · USB-C + ON/OFF', normal: v(0, 0, 1), fill: 'rgba(52,211,153,0.10)', edge: 'rgba(16,185,129,0.55)' }, // z+ (front)
    ].map((f) => ({ ...f, depth: f.idx.reduce((s, i) => s + pt[i].depth, 0) / 4, n: rot(f.normal) }))

    if (xray) {
      for (const f of FACES) {
        ctx.beginPath()
        ctx.moveTo(pt[f.idx[0]].sx, pt[f.idx[0]].sy)
        for (let i = 1; i < 4; i++) ctx.lineTo(pt[f.idx[i]].sx, pt[f.idx[i]].sy)
        ctx.closePath()
        ctx.fillStyle = 'rgba(16,185,129,0.05)'
        ctx.fill()
        strokePoly(f.idx.map((i) => pt[i]), true, 'rgba(160,180,170,0.35)', 0.75)
      }

      // internal stack — Board 1 (bottom) + Board 2 (12 mm standoffs above)
      const drawBoard = (yLocal: number, color: string, tag: string, side: 'left' | 'right') => {
        const bw = 35 / 2, bd = 45 / 2 // SYB-170 stripboard footprint
        const quad = [v(-bw, yLocal, -bd), v(bw, yLocal, -bd), v(bw, yLocal, bd), v(-bw, yLocal, bd)].map((p) => project(rot(p)))
        strokePoly(quad, true, color, 1.4)
        // MCU dot
        const mcu = project(rot(v(-bw + 8, yLocal, 0)))
        ctx.beginPath()
        ctx.arc(mcu.sx, mcu.sy, 2.2, 0, Math.PI * 2)
        ctx.fillStyle = color
        ctx.fill()
        // label pushed out to its own side so the two stacked boards never collide
        const lp = project(rot(v(side === 'left' ? -bw - 8 : bw + 8, yLocal, 0)))
        label(tag, lp.sx, lp.sy + 3, color, side === 'left' ? 'right' : 'left')
      }
      drawBoard(-hh + 7, '#22d3ee', 'BOARD 1 · FIELD NODE', 'left')
      drawBoard(-hh + 19, '#fbbf24', 'BOARD 2 · VOUCHER HOST', 'right') // 12 mm above Board 1
      // UART cross-link (20↔21) between the boards
      strokePoly([project(rot(v(-6, -hh + 7, -10))), project(rot(v(-6, -hh + 19, -10))), project(rot(v(2, -hh + 19, -10))), project(rot(v(2, -hh + 7, -10)))], false, 'rgba(34,211,238,0.7)', 1)
    } else {
      for (const f of [...FACES].sort((a, b) => b.depth - a.depth)) {
        ctx.beginPath()
        ctx.moveTo(pt[f.idx[0]].sx, pt[f.idx[0]].sy)
        for (let i = 1; i < 4; i++) ctx.lineTo(pt[f.idx[i]].sx, pt[f.idx[i]].sy)
        ctx.closePath()
        ctx.fillStyle = f.fill
        ctx.fill()
        strokePoly(f.idx.map((i) => pt[i]), true, f.edge, 1.2)
      }
    }

    // face features — drawn only when their face looks at the camera (n·view > 0)
    const camZaxis = (n: P3) => n.z > 0.02

    // TOP lid: 4×4 membrane keypad grid + 0.96" OLED window
    if (camZaxis(FACES[0].n)) {
      const toTop = (lx: number, lz: number) => project(rot(v(lx, hh + 0.5, lz)))
      const oled = [toTop(-40, -32), toTop(-16, -32), toTop(-16, -6), toTop(-40, -6)]
      strokePoly(oled, true, 'rgba(34,211,238,0.9)', 1.3)
      const mid = project(rot(v(-28, hh + 0.5, -19)))
      label('OLED', mid.sx, mid.sy + 2, 'rgba(34,211,238,0.95)')
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++) {
          const k = project(rot(v(6 + c * 9, hh + 0.5, -30 + r * 9)))
          ctx.beginPath()
          ctx.arc(k.sx, k.sy, 1.7, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(52,211,153,0.9)'
          ctx.fill()
        }
      const kp = project(rot(v(19, hh + 0.5, -16)))
      label('4×4 KEYPAD', kp.sx, kp.sy - 8, 'rgba(52,211,153,0.95)')
    }

    // FRONT wall: USB-C port + master switch (same-wall controls, SOP v2)
    if (camZaxis(FACES[5].n)) {
      const toFront = (lx: number, ly: number) => project(rot(v(lx, ly, hd + 0.5)))
      strokePoly([toFront(-24, -4), toFront(-8, -4), toFront(-8, 4), toFront(-24, 4)], true, 'rgba(34,211,238,0.9)', 1.3)
      const u = project(rot(v(-16, 0, hd + 0.5)))
      label('USB-C', u.sx, u.sy - 7, 'rgba(34,211,238,0.95)')
      strokePoly([toFront(10, -5), toFront(34, -5), toFront(34, 5), toFront(10, 5)], true, 'rgba(251,191,36,0.9)', 1.3)
      const s = project(rot(v(22, 0, hd + 0.5)))
      label('ON/OFF', s.sx, s.sy - 7, 'rgba(251,191,36,0.95)')
    }

    // BOTTOM: PG7 gland + anti-condensation breather — visible only when the bottom tilts toward the camera
    if (FACES[4].n.z > 0.05) {
      const toBottom = (lx: number, lz: number) => project(rot(v(lx, -hh - 0.5, lz)))
      strokePoly([toBottom(30, 26), toBottom(40, 26), toBottom(40, 36), toBottom(30, 36)], true, 'rgba(160,180,170,0.8)', 1)
      strokePoly([toBottom(-40, 26), toBottom(-30, 26), toBottom(-30, 36), toBottom(-40, 36)], true, 'rgba(160,180,170,0.8)', 1)
      const g = project(rot(v(35, -hh - 1, 31)))
      label('PG7 GLAND', g.sx, g.sy + 12, 'rgba(160,180,170,0.95)')
      const b = project(rot(v(-35, -hh - 1, 31)))
      label('BREATHER', b.sx, b.sy + 12, 'rgba(160,180,170,0.95)')
    }

    // axis triad — rotates with the box, all three counter-clockwise looking down their axis
    const axis = (end: P3, color: string, name: string) => {
      const a = project(rot(v(0, 0, 0)))
      const b = project(rot(end))
      ctx.beginPath()
      ctx.moveTo(a.sx, a.sy)
      ctx.lineTo(b.sx, b.sy)
      ctx.strokeStyle = color
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(b.sx, b.sy, 2, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      label(name, b.sx, b.sy - 5, color)
    }
    axis(v(34, 0, 0), '#fbbf24', 'x')
    axis(v(0, 34, 0), '#22d3ee', 'y')
    axis(v(0, 0, 34), '#34d399', 'z')

    // the corner (1,1,1) — its length never changes
    const c111 = pt[6]
    ctx.beginPath()
    ctx.arc(c111.sx, c111.sy, 4, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(34,211,238,0.95)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(c111.sx, c111.sy, 7, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(34,211,238,0.35)'
    ctx.lineWidth = 1
    ctx.stroke()
    label('(1,1,1)', c111.sx + 9, c111.sy + 3, 'rgba(34,211,238,0.95)', 'left')

    // dimension caption
    label('VVU BOX v1 · 100 × 100 × 40 mm · IP67', LOGICAL / 2, LOGICAL - 10, 'rgba(160,180,170,0.85)')
  }, [phi, theta, psi, xray])

  return (
    <canvas
      ref={ref}
      className="w-full max-w-[380px] rounded-md border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)]"
      style={{ aspectRatio: '1 / 1' }}
      role="img"
      aria-label="3D rotation of the VVU Box v1 enclosure, turned by Euler angles phi about x, theta about y and psi about z"
    />
  )
}

// ── a live 3×3 matrix with cells filled with cos and sin ──────────────────────
function Matrix3({ title, M, tone }: { title: string; M: Mat3; tone: 'x' | 'y' | 'z' | 'r' }) {
  const color = tone === 'x' ? 'text-[#fbbf24]' : tone === 'y' ? 'text-[#22d3ee]' : tone === 'z' ? 'text-[#34d399]' : 'text-[var(--k-text)]'
  return (
    <div className="k-panel border-[var(--k-border-hi)] p-2.5">
      <p className={`mb-2 text-center font-mono text-[10px] font-bold tracking-wide ${color}`}>{title}</p>
      <div className="grid grid-cols-3 gap-px">
        {M.flatMap((row, i) =>
          row.map((cell, j) => (
            <span
              key={`${i}-${j}`}
              className={`py-1 text-center font-mono text-[10px] tabular-nums ${Math.abs(Math.abs(cell) - 1) < 5e-4 || cell === 0 ? 'text-[var(--k-muted)]' : 'text-[var(--k-text)] font-bold'}`}
            >
              {fmt(cell)}
            </span>
          )),
        )}
      </div>
    </div>
  )
}

function Slider({ label, symbol, value, onChange, color }: { label: string; symbol: string; value: number; onChange: (n: number) => void; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-20 shrink-0 font-mono text-[10px] font-bold ${color}`}>{label}</span>
      <input
        type="range"
        min={-180}
        max={180}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 min-w-0 flex-1 accent-[var(--k-cyan)]"
        aria-label={`${label} angle in degrees`}
      />
      <span className="w-14 shrink-0 text-right font-mono text-[10px] tabular-nums text-[var(--k-text)]">{symbol} = {value}°</span>
    </div>
  )
}

export function VvuBox3D() {
  const [phi, setPhi] = useState(24)
  const [theta, setTheta] = useState(28)
  const [psi, setPsi] = useState(-16)
  const [auto, setAuto] = useState(true)
  const [xray, setXray] = useState(false)

  // auto-rotate: all three turns advance, each at its own rate
  useEffect(() => {
    if (!auto) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const wrap = (a: number) => {
        const n = ((a + 180) % 360 + 360) % 360 - 180
        return Math.round(n) || 0 // || 0 kills -0
      }
      setPhi((p) => wrap(p + 9 * dt))
      setTheta((t) => wrap(t + 6 * dt))
      setPsi((s) => wrap(s + 4 * dt))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [auto])

  // R = R_z(ψ) R_y(θ) R_x(φ) — first φ about x, then θ about y, then ψ about z
  const Rx = rotX(phi * DEG)
  const Ry = rotY(theta * DEG)
  const Rz = rotZ(psi * DEG)
  const R = mul3(Rz, mul3(Ry, Rx))

  const unitCorner = apply3(R, [1, 1, 1])
  const unitLen = Math.hypot(unitCorner[0], unitCorner[1], unitCorner[2])
  const det = det3(R)
  const err = orthoErr(R)

  return (
    <section className="k-panel p-5 sm:p-6">
      <SectionTitle>VVU Box v1 — One Box, Both Boards</SectionTitle>
      <p className="mt-2 text-[13px] leading-relaxed text-[var(--k-muted)]">
        Both boards live in <span className="text-[var(--k-text)]">one 100 × 100 × 40 mm IP67 box</span>: Board 1 (Field Node) on the floor,
        Board 2 (Voucher Host) 12 mm above it. 10-minute single-visit install · one USB-C power cable · hardwired inter-board bus (no
        open-air RF to jam) · security-sealed lid. Rents for <span className="font-bold text-[var(--k-cyan)]">R399 / month all-in</span> —
        14-day free take-back pilot, hardware stays VVU fleet property.
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {/* the turning box + axis controls */}
        <div>
          <VvuBoxCanvas phi={phi} theta={theta} psi={psi} xray={xray} />
          <div className="mt-3 space-y-1.5">
            <Slider label="φ about x" symbol="φ" value={phi} onChange={setPhi} color="text-[#fbbf24]" />
            <Slider label="θ about y" symbol="θ" value={theta} onChange={setTheta} color="text-[#22d3ee]" />
            <Slider label="ψ about z" symbol="ψ" value={psi} onChange={setPsi} color="text-[#34d399]" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => setAuto((a) => !a)}
              className="k-panel inline-flex items-center gap-1.5 border-[var(--k-border-hi)] px-3 py-2 font-mono text-[10px] font-bold tracking-wide text-[var(--k-text)] transition-colors hover:border-[var(--k-cyan)] hover:text-[var(--k-cyan)]"
              aria-pressed={auto}
            >
              {auto ? <Pause className="h-3 w-3" aria-hidden /> : <Play className="h-3 w-3" aria-hidden />}
              {auto ? 'PAUSE' : 'AUTO-ROTATE'}
            </button>
            <button
              onClick={() => setXray((x) => !x)}
              className="k-panel inline-flex items-center gap-1.5 border-[var(--k-border-hi)] px-3 py-2 font-mono text-[10px] font-bold tracking-wide text-[var(--k-text)] transition-colors hover:border-[var(--k-cyan)] hover:text-[var(--k-cyan)]"
              aria-pressed={xray}
            >
              <Layers className="h-3 w-3" aria-hidden />
              {xray ? 'HIDE INTERNALS' : 'X-RAY · BOARD STACK'}
            </button>
            <button
              onClick={() => { setPhi(0); setTheta(0); setPsi(0); setAuto(false) }}
              className="k-panel inline-flex items-center gap-1.5 border-[var(--k-border-hi)] px-3 py-2 font-mono text-[10px] font-bold tracking-wide text-[var(--k-text)] transition-colors hover:border-[var(--k-cyan)] hover:text-[var(--k-cyan)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden /> RESET · R = I
            </button>
          </div>
        </div>

        {/* the live matrices + the invariants */}
        <div>
          <p className="text-[12px] leading-relaxed text-[var(--k-muted)]">
            Every 3D rotation is three turns, one about each axis. The box turns by{' '}
            <span className="font-mono text-[var(--k-text)]">R = R<sub>z</sub>(ψ) R<sub>y</sub>(θ) R<sub>x</sub>(φ)</span> — first φ
            about x, then θ about y, then ψ about z, each matrix filled with live cos and sin.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <Matrix3 title={`Rx(φ = ${phi}°)`} M={Rx} tone="x" />
            <Matrix3 title={`Ry(θ = ${theta}°)`} M={Ry} tone="y" />
            <Matrix3 title={`Rz(ψ = ${psi}°)`} M={Rz} tone="z" />
            <Matrix3 title="R = Rz·Ry·Rx" M={R} tone="r" />
          </div>

          <div className="k-panel mt-3 border-[#10b981]/40 bg-[var(--k-green-t)] p-3">
            <p className="text-[12px] leading-relaxed text-[var(--k-text)]">
              <span className="font-mono font-bold text-[#34d399]">The corner (1,1,1) never changes length.</span>{' '}
              Live: <span className="font-mono tabular-nums">R·(1,1,1) = ({fmt(unitCorner[0])}, {fmt(unitCorner[1])}, {fmt(unitCorner[2])})</span>{' '}
              → <span className="font-mono font-bold tabular-nums text-[var(--k-cyan)]">‖R·(1,1,1)‖ = {unitLen.toFixed(4)} = √3</span>, because
              RRᵀ = I and det R = 1.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[10px] tabular-nums sm:grid-cols-4">
              <span className="rounded border border-[#10b981]/40 bg-[var(--k-panel-hi)] px-2 py-1.5 text-center text-[#34d399]">det R = {det >= 0 ? '+' : ''}{det.toFixed(4)}</span>
              <span className="rounded border border-[#10b981]/40 bg-[var(--k-panel-hi)] px-2 py-1.5 text-center text-[#34d399]">max |RRᵀ−I| = {err.toExponential(1)}</span>
              <span className="rounded border border-[#10b981]/40 bg-[var(--k-panel-hi)] px-2 py-1.5 text-center text-[#34d399]">‖corner‖ = √3 ✓</span>
              <span className="rounded border border-[#10b981]/40 bg-[var(--k-panel-hi)] px-2 py-1.5 text-center text-[#34d399]">rigid ✓</span>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--k-muted)]">
              In R<sub>y</sub>, +sin θ sits top right and −sin θ bottom left. That is not a typo: all three turn counter-clockwise
              looking down their axis.
            </p>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-[var(--k-muted)]">
            Enclosure of record: 1:1 edge drill template + Technician Work-Order SOP v2 (dual SYB-170 stack, USB-C + ON/OFF on the same
            front wall, UART 20↔21 crossed link). Single-enclosure spec: ~R285 hardware BOM, fleet-owned under the R399/mo Home lease
            (VVU-AGMT-2026-V1).
          </p>
        </div>
      </div>
    </section>
  )
}
