'use client'

// ============================================================================
// KARIEGA · Resizable Grid Shell — a generic, reusable CSS-grid layout with
// one OUTER column divider (sidebar | main) and an INNER 2x2 grid (top-left /
// top-right panels split by an inner column divider; a bottom panel spanning
// full width split by an inner row divider). Ported from the
// spreadsheet_grid_control template.
//
//   - Pointer-drag dividers (mouse + touch via Pointer Events, setPointerCapture)
//   - Double-click the OUTER divider cycles hidden <-> maximize (remembers the
//     previous normal width so a future restore path has it on hand)
//   - Keyboard: each divider is role="separator" tabIndex=0; Arrow keys adjust
//     by 16px (Left/Up = -16, Right/Down = +16); Enter or Shift+Enter on the
//     outer divider cycles hidden <-> max (same as dblclick)
//   - Window-resize handling keeps hidden/max modes clamped to available space
//   - Mobile fallback: below md, render a simple stacked vertical flex with
//     normal scroll (the resizable grid is desktop-only)
// No app-specific data lives here — every panel is passed in as a child.
// ============================================================================

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

const HANDLE = 8
const MIN_TRACK = 0
const STEP = 16 // keyboard arrow step (px)

type SideMode = 'normal' | 'hidden' | 'max'
type Axis = 'x' | 'y'

export interface ResizableGridShellProps {
  sidebar: ReactNode
  sidebarTitle?: string
  top: ReactNode
  topTitle?: string
  topRight: ReactNode
  topRightTitle?: string
  bottom: ReactNode
  bottomTitle?: string
  initialSidebarWidth?: number
  className?: string
}

const px = (n: number) => `${Math.max(MIN_TRACK, n)}px`
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

// ── beginDrag — mirrors the template's beginResize exactly: pointerdown on the
// handle element, setPointerCapture, window pointermove/up/cancel listeners,
// clamp the delta to [min, max]. Returns an unsubscribe for the pointerdown
// listener so React can clean it up on unmount / desktop-mobile switch. ──────
function beginDrag(
  handle: HTMLElement,
  axis: Axis,
  getInitial: () => number,
  apply: (value: number) => void,
  limits: () => [number, number],
  onStart?: () => void,
  onEnd?: () => void,
): () => void {
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return
    ev.preventDefault()
    try { handle.setPointerCapture?.(ev.pointerId) } catch { /* pointer capture unavailable */ }
    onStart?.()
    const start = axis === 'x' ? ev.clientX : ev.clientY
    const initial = getInitial()
    const [min, max] = limits()
    const move = (e: PointerEvent) => {
      const current = axis === 'x' ? e.clientX : e.clientY
      apply(clamp(initial + current - start, min, max))
    }
    const finish = () => {
      onEnd?.()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }
  handle.addEventListener('pointerdown', onPointerDown)
  return () => handle.removeEventListener('pointerdown', onPointerDown)
}

// ── Divider — ARIA separator with keyboard + dblclick support ──────────────
interface DividerProps {
  orientation: 'vertical' | 'horizontal'
  label: string
  valueNow: number
  valueMin: number
  valueMax: number
  dragging: boolean
  title?: string
  onDoubleClick?: (e: ReactMouseEvent<HTMLDivElement>) => void
  onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void
  style?: CSSProperties
  handleRef?: (el: HTMLDivElement | null) => void
}

function Divider({
  orientation,
  label,
  valueNow,
  valueMin,
  valueMax,
  dragging,
  title,
  onDoubleClick,
  onKeyDown,
  style,
  handleRef,
}: DividerProps) {
  return (
    <div
      ref={handleRef}
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={valueNow}
      aria-valuemin={valueMin}
      aria-valuemax={valueMax}
      title={title}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      style={style}
      className={cn(
        'relative z-[5] touch-none select-none',
        orientation === 'vertical' ? 'cursor-col-resize' : 'cursor-row-resize',
        dragging ? 'bg-[var(--k-cyan)]/55' : 'bg-transparent hover:bg-[var(--k-cyan)]/55',
      )}
    />
  )
}

// ── Panel — bordered cyberpunk panel with an optional mono title bar ───────
interface PanelProps {
  title?: string
  children: ReactNode
  style?: CSSProperties
  className?: string
  contentClassName?: string
}

function Panel({ title, children, style, className, contentClassName }: PanelProps) {
  return (
    <div
      style={style}
      className={cn(
        'flex min-h-0 min-w-0 flex-col overflow-hidden border border-[var(--k-border)] bg-[var(--k-panel)]',
        className,
      )}
    >
      {title && (
        <div className="shrink-0 border-b border-[var(--k-border)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest text-[var(--k-faint)]">
          {title}
        </div>
      )}
      <div className={cn('min-h-0 min-w-0 flex-1 overflow-auto', contentClassName)}>{children}</div>
    </div>
  )
}

// ── ResizableGridShell ──────────────────────────────────────────────────────
export function ResizableGridShell(props: ResizableGridShellProps) {
  const {
    sidebar,
    sidebarTitle,
    top,
    topTitle,
    topRight,
    topRightTitle,
    bottom,
    bottomTitle,
    initialSidebarWidth = 300,
    className,
  } = props

  const masterRef = useRef<HTMLDivElement | null>(null)
  const innerRef = useRef<HTMLDivElement | null>(null)
  const masterHandleRef = useRef<HTMLDivElement | null>(null)
  const colHandleRef = useRef<HTMLDivElement | null>(null)
  const rowHandleRef = useRef<HTMLDivElement | null>(null)

  const [sideWidth, setSideWidth] = useState(initialSidebarWidth)
  const [sideMode, setSideMode] = useState<SideMode>('normal')
  const [prevSideWidth, setPrevSideWidth] = useState(initialSidebarWidth)
  const [innerColLeft, setInnerColLeft] = useState<number | null>(null)
  const [innerRowTop, setInnerRowTop] = useState<number | null>(null)
  const [draggingHandle, setDraggingHandle] = useState<'master' | 'col' | 'row' | null>(null)
  const [isDesktop, setIsDesktop] = useState(true)
  const [dims, setDims] = useState({ masterW: 0, innerW: 0, innerH: 0 })
  // Tracks whether the outer divider has been dragged / dblclicked / arrowed.
  // The template renders the first master track as minmax(0, side) until first
  // interaction, then switches to a fixed px value (mirrors the source HTML).
  const [masterInteracted, setMasterInteracted] = useState(false)

  // Mobile/desktop breakpoint (md = 768px). Defaults to desktop on first paint
  // to match SSR; the effect corrects it on mount (brief, layout-only flash).
  useEffect(() => {
    const mql = window.matchMedia('(min-width: 768px)')
    const onChange = () => setIsDesktop(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  // Measure containers via ResizeObserver so dims stay in sync across master
  // drags and viewport changes (the inner grid's own clientWidth/clientHeight
  // do not change when only its internal tracks are dragged, only when the
  // master third column or viewport resizes). Re-observes on desktop/mobile.
  useEffect(() => {
    if (!isDesktop) return
    const measure = () => {
      setDims({
        masterW: masterRef.current?.clientWidth ?? 0,
        innerW: innerRef.current?.clientWidth ?? 0,
        innerH: innerRef.current?.clientHeight ?? 0,
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (masterRef.current) ro.observe(masterRef.current)
    if (innerRef.current) ro.observe(innerRef.current)
    return () => ro.disconnect()
  }, [isDesktop])

  const available = useCallback(() => Math.max(0, dims.masterW - HANDLE), [dims.masterW])
  const innerTotalW = useCallback(() => Math.max(0, dims.innerW - HANDLE - 20), [dims.innerW])
  const innerTotalH = useCallback(() => Math.max(0, dims.innerH - HANDLE - 20), [dims.innerH])

  // ── Track-string construction (mirrors the template exactly) ─────────────
  const sideTrack = sideMode === 'hidden' ? 0 : sideMode === 'max' ? available() : sideWidth
  const sideTrackStr = masterInteracted ? px(sideTrack) : `minmax(0, ${sideTrack}px)`
  const masterCols = `${sideTrackStr} ${HANDLE}px minmax(0, 1fr)`

  const innerCols = innerColLeft == null
    ? `minmax(0, 1fr) ${HANDLE}px minmax(0, 1fr)`
    : (() => {
        const total = innerTotalW()
        const left = clamp(innerColLeft, 0, total)
        const right = Math.max(0, total - left)
        return `${px(left)} ${HANDLE}px ${px(right)}`
      })()

  const innerRows = innerRowTop == null
    ? `minmax(0, 250px) ${HANDLE}px minmax(0, 1fr)`
    : (() => {
        const total = innerTotalH()
        const topV = clamp(innerRowTop, 0, total)
        const bottomV = Math.max(0, total - topV)
        return `${px(topV)} ${HANDLE}px ${px(bottomV)}`
      })()

  // ── DOM reads for drag getInitial (resolved track px from getComputedStyle) ─
  const readMasterSide = useCallback(() => {
    const el = masterRef.current
    if (!el) return 0
    return parseFloat(getComputedStyle(el).gridTemplateColumns.split(' ')[0]) || 0
  }, [])
  const readInnerColLeft = useCallback(() => {
    const el = innerRef.current
    if (!el) return 0
    return parseFloat(getComputedStyle(el).gridTemplateColumns.split(' ')[0]) || 0
  }, [])
  const readInnerRowTop = useCallback(() => {
    const el = innerRef.current
    if (!el) return 0
    return parseFloat(getComputedStyle(el).gridTemplateRows.split(' ')[0]) || 0
  }, [])

  // ── apply + limits (stable callbacks; read live DOM so closures never stale)
  const applyMaster = useCallback((w: number) => {
    setSideWidth(w)
    setSideMode(w === 0 ? 'hidden' : 'normal')
    setMasterInteracted(true)
    if (w > 0) setPrevSideWidth(w)
  }, [])
  const masterLimits = useCallback((): [number, number] => {
    const max = Math.max(0, (masterRef.current?.clientWidth ?? 0) - HANDLE)
    return [0, max]
  }, [])

  const applyInnerCol = useCallback((w: number) => setInnerColLeft(w), [])
  const innerColLimits = useCallback((): [number, number] => {
    const total = Math.max(0, (innerRef.current?.clientWidth ?? 0) - HANDLE - 20)
    return [0, total]
  }, [])

  const applyInnerRow = useCallback((h: number) => setInnerRowTop(h), [])
  const innerRowLimits = useCallback((): [number, number] => {
    const total = Math.max(0, (innerRef.current?.clientHeight ?? 0) - HANDLE - 20)
    return [0, total]
  }, [])

  // Stable ref setters so the callback-ref identity doesn't churn each render.
  const setMasterHandle = useCallback((el: HTMLDivElement | null) => { masterHandleRef.current = el }, [])
  const setColHandle = useCallback((el: HTMLDivElement | null) => { colHandleRef.current = el }, [])
  const setRowHandle = useCallback((el: HTMLDivElement | null) => { rowHandleRef.current = el }, [])

  // ── Attach pointer-drag listeners imperatively (mirrors the template) ─────
  useEffect(() => {
    if (!isDesktop) return
    const cleanups: Array<() => void> = []
    if (masterHandleRef.current) {
      cleanups.push(beginDrag(
        masterHandleRef.current, 'x', readMasterSide, applyMaster, masterLimits,
        () => setDraggingHandle('master'), () => setDraggingHandle(null),
      ))
    }
    if (colHandleRef.current) {
      cleanups.push(beginDrag(
        colHandleRef.current, 'x', readInnerColLeft, applyInnerCol, innerColLimits,
        () => setDraggingHandle('col'), () => setDraggingHandle(null),
      ))
    }
    if (rowHandleRef.current) {
      cleanups.push(beginDrag(
        rowHandleRef.current, 'y', readInnerRowTop, applyInnerRow, innerRowLimits,
        () => setDraggingHandle('row'), () => setDraggingHandle(null),
      ))
    }
    return () => cleanups.forEach((fn) => fn())
  }, [
    isDesktop, readMasterSide, applyMaster, masterLimits,
    readInnerColLeft, applyInnerCol, innerColLimits,
    readInnerRowTop, applyInnerRow, innerRowLimits,
  ])

  // ── Window resize: keep hidden/max modes clamped (mirrors template) ───────
  useEffect(() => {
    if (!isDesktop) return
    const onResize = () => {
      const maxW = Math.max(0, (masterRef.current?.clientWidth ?? 0) - HANDLE)
      if (sideMode === 'max') setSideWidth(maxW)
      else if (sideMode === 'hidden') setSideWidth(0)
      else setSideWidth((w) => clamp(w, 0, maxW))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [isDesktop, sideMode])

  // ── Double-click outer divider: cycle hidden <-> max, remember normal ─────
  const onMasterDoubleClick = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    setMasterInteracted(true)
    const maxW = Math.max(0, (masterRef.current?.clientWidth ?? 0) - HANDLE)
    const current = readMasterSide()
    if (current > 0 && current < maxW - 1) setPrevSideWidth(current)
    if (current > 0) {
      setSideWidth(0)
      setSideMode('hidden')
    } else {
      setSideWidth(maxW)
      setSideMode('max')
    }
  }, [readMasterSide])

  // ── Keyboard on dividers (MANDATORY a11y per project rules) ───────────────
  const onMasterKeyDown = useCallback((e: ReactKeyboardEvent<HTMLDivElement>) => {
    const maxW = Math.max(0, (masterRef.current?.clientWidth ?? 0) - HANDLE)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      setMasterInteracted(true)
      const current = readMasterSide()
      const delta = e.key === 'ArrowLeft' ? -STEP : STEP
      const next = clamp(current + delta, 0, maxW)
      setSideWidth(next)
      setSideMode(next === 0 ? 'hidden' : 'normal')
      if (next > 0 && next < maxW - 1) setPrevSideWidth(next)
    } else if (e.key === 'Enter') {
      // Enter or Shift+Enter cycles hidden <-> max (same as dblclick)
      e.preventDefault()
      setMasterInteracted(true)
      const current = readMasterSide()
      if (current > 0 && current < maxW - 1) setPrevSideWidth(current)
      if (current > 0) {
        setSideWidth(0)
        setSideMode('hidden')
      } else {
        setSideWidth(maxW)
        setSideMode('max')
      }
    }
  }, [readMasterSide])

  const onColKeyDown = useCallback((e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const total = Math.max(0, (innerRef.current?.clientWidth ?? 0) - HANDLE - 20)
    const current = readInnerColLeft()
    const delta = e.key === 'ArrowLeft' ? -STEP : STEP
    setInnerColLeft(clamp(current + delta, 0, total))
  }, [readInnerColLeft])

  const onRowKeyDown = useCallback((e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const total = Math.max(0, (innerRef.current?.clientHeight ?? 0) - HANDLE - 20)
    const current = readInnerRowTop()
    const delta = e.key === 'ArrowUp' ? -STEP : STEP
    setInnerRowTop(clamp(current + delta, 0, total))
  }, [readInnerRowTop])

  // ── Mobile fallback: stacked vertical flex with normal scroll ─────────────
  if (!isDesktop) {
    return (
      <div className={cn('flex flex-col gap-2 font-mono', className)}>
        <Panel title={sidebarTitle} className="bg-[var(--k-panel-hi)]">{sidebar}</Panel>
        <Panel title={topTitle} contentClassName="max-h-[60vh]">{top}</Panel>
        <Panel title={topRightTitle}>{topRight}</Panel>
        <Panel title={bottomTitle}>{bottom}</Panel>
      </div>
    )
  }

  // ── Desktop resizable grid ────────────────────────────────────────────────
  const masterStyle = {
    gridTemplateColumns: masterCols,
    gridTemplateRows: 'minmax(0, 1fr)',
    '--handle': `${HANDLE}px`,
  } as CSSProperties

  return (
    <div
      ref={masterRef}
      className={cn('grid h-full min-h-0 min-w-0 overflow-hidden font-mono', className)}
      style={masterStyle}
    >
      {/* Sidebar (col 1, spans the single master row) */}
      <Panel
        title={sidebarTitle}
        style={{ gridColumn: '1', gridRow: '1 / -1' }}
        className="bg-[var(--k-panel-hi)]"
      >
        {sidebar}
      </Panel>

      {/* Outer (sidebar) divider — dblclick / Enter cycles hidden <-> max */}
      <Divider
        handleRef={setMasterHandle}
        orientation="vertical"
        label="Resize side grid; double-click or press Enter to hide or maximize"
        valueNow={Math.round(sideTrack)}
        valueMin={0}
        valueMax={available()}
        dragging={draggingHandle === 'master'}
        title={sideMode !== 'normal' ? `Previous width ${prevSideWidth}px — drag to restore` : undefined}
        onDoubleClick={onMasterDoubleClick}
        onKeyDown={onMasterKeyDown}
        style={{ gridColumn: '2', gridRow: '1 / -1' }}
      />

      {/* Inner grid (col 3) — 2x2 with inner column + row dividers */}
      <div
        ref={innerRef}
        className="grid min-h-0 min-w-0 overflow-hidden p-2.5"
        style={{ gridColumn: '3', gridRow: '1 / -1', gridTemplateColumns: innerCols, gridTemplateRows: innerRows }}
      >
        {/* top-left (row 1, col 1) */}
        <Panel title={topTitle} style={{ gridArea: '1 / 1 / 2 / 2' }}>
          {top}
        </Panel>

        {/* inner column divider (row 1, col 2) */}
        <Divider
          handleRef={setColHandle}
          orientation="vertical"
          label="Resize inner columns"
          valueNow={Math.round(innerColLeft ?? innerTotalW() / 2)}
          valueMin={0}
          valueMax={innerTotalW()}
          dragging={draggingHandle === 'col'}
          onKeyDown={onColKeyDown}
          style={{ gridRow: '1' }}
        />

        {/* top-right (row 1, col 3) */}
        <Panel title={topRightTitle} style={{ gridArea: '1 / 3 / 2 / 4' }}>
          {topRight}
        </Panel>

        {/* inner row divider (row 2, spans all columns) */}
        <Divider
          handleRef={setRowHandle}
          orientation="horizontal"
          label="Resize inner rows"
          valueNow={Math.round(innerRowTop ?? 250)}
          valueMin={0}
          valueMax={innerTotalH()}
          dragging={draggingHandle === 'row'}
          onKeyDown={onRowKeyDown}
          style={{ gridColumn: '1 / -1' }}
        />

        {/* bottom (row 3, spans all columns) */}
        <Panel title={bottomTitle} style={{ gridArea: '3 / 1 / 4 / 4' }}>
          {bottom}
        </Panel>
      </div>
    </div>
  )
}
