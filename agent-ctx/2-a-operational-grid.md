# Task 2-a — Operational Data Grid (`operational-grid.tsx`)

## Deliverable

- **File created (the ONLY file created for this task):**
  `src/components/command-center/operational-grid.tsx` — 878 lines, TypeScript strict, `'use client'`.
- **Exported symbols:** `export interface OperationalGridProps` and `export function OperationalGrid(props: OperationalGridProps)` (exact parent import contract honored; no `GridKeyboardHints` export — the hints line is rendered inline under the toolbar).
- No commands were run that start servers, install packages, or build/lint. No other project file was created, modified, or deleted. (Note: `src/components/command-center/integration-hub.tsx` appeared in parallel from another task's agent — not mine.)

## Implemented behavior (all 13 spec items)

1. TanStack Table v8: `useReactTable` + `getCoreRowModel` + `getSortedRowModel` + `flexRender` (cells); state-driven `columnOrder` / `columnVisibility` / `rowSelection` / `sorting`.
2. Pinned RECORD column: first column, `sticky left-0`, opaque `bg-[var(--k-panel)]` / `group-hover/row:bg-[var(--k-panel-hi)]`, header hint `RECORD / WORM` with `title` = WORM head; cell shows `code` + `#{receiptSeq}` cyan WORM chip (or `NO RCPT` when null).
3. Column reorder: `DndContext` + `SortableContext` (horizontal strategy) over movable headers; `GripVertical` handle with `aria-label="reorder column"`; `Alt+ArrowLeft/Right` on the focused handle swaps with its neighbor (guarded while actively dragging); select + record columns are immovable fixed columns.
4. Row selection: checkbox column (TanStack selection model, `getRowId = code`), select-all with indeterminate state; bulk bar `sticky bottom-0 left-0 z-30` inside the scroll container with SEND PILOT EMAIL / RETIRE (ARCHIVE) / RESTORE / EXPORT CSV TO WORM + clear-selection; role-disabled via `disabled` + `title` reason; selection cleared after a successful bulk action.
5. Inline consent editing: dbl-click or Enter/Space on the focused cell opens a Radix Select (defaultOpen) with OPT_IN / EXISTING_CUSTOMER / NONE; commit fires `onConsentChange(code, basis)`; optimistic override shown immediately and cleared on next `nodes` prop refresh (5s cycle); Escape/blur cancels; focus returned to the cell via `onCloseAutoFocus`.
6. View presets persisted at `kariega-grid-preset` (localStorage, hydrated in an effect declared before the apply effect so stored values survive mount; `financial` ignored for non-founders). DEFAULT / SECURITY AUDIT / FINANCIAL MRR set both order and visibility; SECURITY AUDIT also visually emphasizes the thermal-drill action (amber chip).
7. Columns per spec: RECORD (pinned) · NODE/TARGET (stacked name+site) · FSM STATUS (mono chip, exact spec colors incl. RETIRED `var(--k-faint)`) · APU TEMP (mono + mini bar, `>85` red+bold, `—` when null) · STEADY SOAK (`h.toFixed(1)}h / {target}h`, amber below target) · CONSENT BASIS (editable) · MRR (founder only, `R {toLocaleString('en-ZA')}`) · ACTIONS (ThermometerSun drill gated to founder/operator + not retired; ArchiveRestore only when DEGRADED).
8. Toolbar: mono filter (`Filter nodes…`, matches code/name/site/status), preset dropdown at top-right, green `{visibleRows} ROWS · WORM SYNCED` with live dot, `SimBadge` from shared.
9. Day-0 empty state: grid container + Database icon + exact headline/copy + `PROVISION EDGE NODE (SIM)` calling `onProvision` (busy-gated) + WORM HEAD shortHash line.
10. Sorting asc/desc toggle (no third state — manual `toggleSorting(getIsSorted() === 'asc')`) on APU TEMP (null-tolerant custom sortingFn), STEADY SOAK, MRR only.
11. Styling strictly in the kariega idiom (`k-panel`, `k-label`, `k-value`, `k-dot-*`, `font-mono text-[9px] uppercase tracking-[0.12em]` headers, `px-3 py-1.5` cells, hairline `border-[var(--k-border)]/60` rows, no blue/indigo, no emojis, no `dark:` variants).
12. A11y: `role="grid"` on the table, `role="row"/"columnheader"/"gridcell"` with `aria-label`s (e.g. `consent basis OPT_IN`), `aria-sort` on sortable headers, keyboard hints line under the toolbar, `sr-only` live region summarizing gates/rows/selection.
13. House-style header comment block at top.

## Assumptions (documented in the file header)

- **RBAC matrix** (spec only fixed inject/restore/MRR gating; the rest assumed): provision → FOUNDER only · consent / pilot email / retire → FOUNDER + TRUST_CLASS_B · restore / inject → FOUNDER + OPERATOR · export CSV → all roles (evidence copy). Consent inline editing is therefore disabled for OPERATOR (read-only cell).
- `gates` prop is used in an `sr-only` aria-live summary (no visible chrome invented).
- Sticky stacking: `th { sticky top-0 z-20 }` (record th `left-0 top-0 z-30`, record td `left-0 z-10`, bulk bar `z-30`) instead of a sticky `thead` element — same visual result, cross-browser-safe with `border-separate` tables.
- The checkbox column renders after the pinned RECORD column (spec pins RECORD as the FIRST column; the checkbox scrolls horizontally beneath the pinned cell).
- Sorting is single-column, asc-first, pure asc/desc toggle.
- Optimistic consent reverts on any `nodes` prop identity change (parent refreshes every 5s).

## Verification done (read-only; no lint/build/dev run)

Read and cross-checked: `src/lib/business/types.ts` (all imported types exist; note: no `GridRow` type exists anywhere in the repo yet — the grid uses `BusinessNode` rows directly), `src/components/kariega/shared.tsx` (`SimBadge`, `shortHash` exported), `src/app/globals.css` tokens/utilities, `src/components/kariega/estate-view.tsx`, and every imported `src/components/ui/*` (button, checkbox, input, select, dropdown-menu, tooltip — exports and prop passthrough confirmed). Verified installed-package type declarations for `@dnd-kit/core`, `@dnd-kit/sortable` (`useSortable` returns `setNodeRef`/`setActivatorNodeRef`/`listeners`), `@dnd-kit/utilities` (`CSS`), `@tanstack/react-table`/`table-core` (`flexRender`, `useReactTable`, `Column`, `ColumnDef`, all state types, `getVisibleFlatColumns`, `toggleAllRowsSelected`, `toggleSelected`, `toggleSorting`, `getIsSomeRowsSelected`, `enableRowSelection`), and all 16 lucide icons via node require.
