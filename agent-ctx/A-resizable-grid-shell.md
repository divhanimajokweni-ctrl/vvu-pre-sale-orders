# Task A — Resizable Grid Shell integration

## Files created / modified (ONLY these two)

1. **CREATED** `src/components/command-center/resizable-grid-shell.tsx` — 506 lines, `'use client'`, generic reusable React component (no app-specific data).
2. **MODIFIED** `src/components/command-center/operational-grid.tsx` — wrapped the existing populated-grid return inside `ResizableGridShell`; Day-0 empty state left untouched; public `OperationalGridProps` contract preserved exactly.

No other file was created, modified, or deleted. The dev server was NOT restarted (auto-reload handled both edits). No browser automation used.

## resizable-grid-shell.tsx — what it implements

- **Props** match the spec exactly: `sidebar`, `sidebarTitle?`, `top`, `topTitle?`, `topRight`, `topRightTitle?`, `bottom`, `bottomTitle?`, `initialSidebarWidth?` (default 300), `className?`.
- **Layout**: a CSS-grid master shell (`gridTemplateColumns: <side> 8px minmax(0,1fr)`, `gridTemplateRows: minmax(0,1fr)`) with sidebar in col 1, the outer divider in col 2, and an inner 2x2 grid in col 3. The inner grid (`p-2.5` = 10px padding, matching the template's `- 20` accounting) holds top-left (row1/col1), inner col divider (row1/col2), top-right (row1/col3), inner row divider (row2 span-all), bottom (row3 span-all). Track strings are constructed via a small `style` object only for the dynamic `grid-template-columns`/`grid-template-rows` (+ a `--handle` custom property); everything else is Tailwind classes.
- **State**: `sideWidth`, `sideMode` ('normal'|'hidden'|'max'), `prevSideWidth`, `innerColLeft` (number|null — null means `minmax(0,1fr)` until first drag, then px), `innerRowTop` (number|null — null means `minmax(0,250px)`/`minmax(0,1fr)` until first drag, then px). Plus `masterInteracted` (mirrors the template: first master track renders as `minmax(0, side)` until first drag/dblclick/arrow, then switches to fixed `px(value)`), `draggingHandle`, `isDesktop`, `dims` (measured container sizes via ResizeObserver).
- **Drag**: `beginDrag(handle, axis, getInitial, apply, limits, onStart, onEnd)` mirrors the template's `beginResize` exactly — `pointerdown` (button 0 only), `setPointerCapture`, window `pointermove`/`pointerup`/`pointercancel`, clamp to `[min,max]`. `getInitial` reads the resolved track px via `getComputedStyle(el).gridTemplateColumns/Rows` (faithful to the template's DOM reads). Attached imperatively via `useEffect` + refs (so the `beginDrag(handleEl, ...)` signature is honored), cleaned up on unmount / desktop-mobile switch.
- **Double-click outer divider**: if current width > 0 → hidden (width 0); else → max (full available). Remembers the previous normal width (`prevSideWidth`) when going from normal. Mirrors the template's dblclick handler.
- **Keyboard (MANDATORY a11y)**: every divider is `<div role="separator" tabIndex={0} aria-orientation aria-label aria-valuenow aria-valuemin={0} aria-valuemax={max}>`. Arrow keys adjust by 16px (Left/Up = -16, Right/Down = +16); for the outer divider, Enter or Shift+Enter cycles hidden↔max (same as dblclick). `preventDefault` on handled keys.
- **Window resize**: keeps hidden/max modes clamped to available space (max → full available, hidden → 0, normal → clamped). Mirrors the template.
- **Theme**: dark cyberpunk via the project's CSS vars — `bg-[var(--k-panel)]` panels (sidebar `bg-[var(--k-panel-hi)]`), `border-[var(--k-border)]`, divider default transparent / `bg-[var(--k-cyan)]/55` while dragging or hovered, `font-mono` throughout. Title bars: `text-[var(--k-faint)] uppercase text-[10px] tracking-widest`. Reduced-motion respected (highlight is a bg-color change only; the project's `prefers-reduced-motion` override silences any transitions).
- **Mobile**: below `md` (768px, checked via `window.matchMedia('(min-width: 768px)')` in an effect), renders a stacked vertical flex — sidebar, then top, topRight, bottom — with normal page scroll; the top panel content gets `max-h-[60vh]` so the spreadsheet scrolls within its panel. The resizable grid is desktop-only.
- **Panels**: `min-w-0 min-h-0 overflow-auto` content area so inner content scrolls; title bar is a fixed `shrink-0` row.

## operational-grid.tsx — what changed (LAYOUT only)

- All existing functionality preserved: TanStack Table v8 grid, pinned WORM record column, dnd-kit column reorder (drag + Alt+Arrow), RBAC column visibility (MRR Class A only), inline POPIA consent editing (optimistic), view presets persisted at `kariega-grid-preset`, SimBadge, bulk actions (pilot email / retire / restore / export-to-WORM), Day-0 empty state, sorting, keyboard hints, sr-only aria-live summary, FSM chips, role-gated action buttons.
- The populated-grid return was restructured into 4 panels fed to `ResizableGridShell`:
  - **sidebar** ("SIDE GRID · NODE FILTER"): node filter Input (moved from toolbar), view-preset buttons (relocated from the dropdown — same `setPreset` + `PRESET_LABEL` + founder-only gating, now as `aria-pressed` toggle buttons), and a column legend listing every column with FIXED / ON / OFF / CLASS A status derived from `columnVisibility` + `FIXED_COLUMNS` + role (display-only; no new configurator feature).
  - **top** ("OPERATIONAL GRID · WORM-PINNED"): compact toolbar (rows-synced count + SimBadge + the keyboard hints line) and the full TanStack table inside its `overflow-auto` scroll surface (thead/tbody byte-for-byte preserved; sticky record column + sticky headers intact).
  - **topRight** ("RECORD INSPECTOR / QUICK STATS"): when exactly one row is selected, a detail card (code, WORM receipt chip, name/site, FsmChip, APU temp, steady soak, consent basis, MRR for founders); otherwise a "SELECT A ROW TO INSPECT" / "N ROWS SELECTED" placeholder. Below it, a quick-stats grid (total/selected/steady/degraded/pending/retired/WORM-receipts/MRR-total) using the existing `Stat` component.
  - **bottom** ("BULK ACTIONS · WORM TAIL"): the bulk action bar (always visible; buttons disabled when `selectedCount === 0` — functionality preserved, just no longer conditionally hidden) + a compact WORM tail showing the chain head shortHash and the 6 most-recent provisioning receipts derived from `nodes[*].receiptSeq` (no fabricated events — the only WORM data available on this view is `chainHead` + per-node `receiptSeq`).
- Removed the now-unused `DropdownMenu*` import and `Check`/`ChevronDown`/`Columns3` lucide imports (the preset dropdown was replaced by sidebar buttons). Added `ResizableGridShell` and `Stat` imports. The Day-0 empty-state return path is unchanged.

## Verification

- `bun run lint` → **passes** (zero errors / warnings).
- `tail -50 /home/z/my-project/dev.log` → `✓ Compiled in 193ms` / `✓ Compiled in 182ms`, then `GET / 200`, `GET /api/v1/business/state 200`, `POST /api/internal/sync 200` repeating. No `error`/`failed`/`warn` lines in the recent tail.
- No browser automation was used (per instructions). The dev server auto-recompiled both files cleanly.

## Mobile fallback note

Below `md`, the shell swaps the resizable CSS grid for a plain `flex flex-col gap-2` stack (sidebar → top → topRight → bottom) with normal page scroll; the spreadsheet panel is capped at `max-h-[60vh]` so it scrolls internally while the rest of the panels flow naturally. Dividers and pointer-drag logic are desktop-only and are not mounted on mobile.
