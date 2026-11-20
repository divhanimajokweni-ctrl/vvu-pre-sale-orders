'use client'

// ============================================================================
// KARIEGA · Command Center — Operational Data Grid (the spreadsheet surface)
// Task 2-a. The primary operator console for the Gqeberha edge estate:
//   · TanStack Table v8 grid with a pinned WORM record column (sticky left-0)
//   · dnd-kit column reorder (drag handle) + Alt+ArrowLeft/Right keyboard swap
//   · RBAC column visibility (MRR is Class A only) + inline POPIA consent
//     editing (optimistic until the next 5s prop refresh)
//   · bulk action bar (pilot email / retire / restore / export-to-WORM) with
//     per-role disabling, view presets persisted at 'kariega-grid-preset'
// No-Primitives Law: this layer renders only the estate data it receives —
// it never fabricates readings; every anomaly injection stays SIM-tagged.
//
// RBAC matrix (assumed, until the Constitution view lands):
//   provision / consent / pilot-email / retire → FOUNDER_CLASS_A (+TRUST_CLASS_B
//   for consent, pilot-email, retire) · restore / inject-anomaly → FOUNDER or
//   OPERATOR · export-to-WORM → all roles (evidence copy is fail-closed safe).
// ============================================================================

import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Database,
  FileDown,
  GripVertical,
  Mail,
  Plus,
  Search,
  ThermometerSun,
  X,
} from 'lucide-react'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table'
import type { Column, ColumnDef, ColumnOrderState, ColumnVisibilityState, RowSelectionState, SortingState } from '@tanstack/react-table'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ResizableGridShell } from '@/components/command-center/resizable-grid-shell'
import { SimBadge, Stat, shortHash } from '@/components/kariega/shared'
import type { BusinessNode, ConsentBasis, NodeStatus, TrustGateInfo, UserRole } from '@/lib/business/types'
import { cn } from '@/lib/utils'

// ── Public contract (the parent Command Center imports exactly this) ───────

export interface OperationalGridProps {
  nodes: BusinessNode[] // live rows (refreshed every 5s)
  chainHead: string // current WORM head (pinned-column context)
  role: UserRole // FOUNDER_CLASS_A | TRUST_CLASS_B | OPERATOR
  gates: TrustGateInfo[]
  onConsentChange: (code: string, basis: ConsentBasis) => Promise<void> | void
  onRetire: (codes: string[]) => Promise<void> | void
  onPilotEmail: (codes: string[]) => Promise<void> | void
  onExportCsv: (codes: string[]) => Promise<void> | void
  onInjectAnomaly: (code: string) => Promise<void> | void
  onRestore: (codes: string[]) => Promise<void> | void
  onProvision: () => Promise<void> | void
}

// ── RBAC (the Constitution: Class A / Class B / Operator) ────────────────────

type Capability = 'provision' | 'consent' | 'pilotEmail' | 'retire' | 'restore' | 'exportCsv' | 'injectAnomaly'

const ROLE_ABILITIES: Record<Capability, readonly UserRole[]> = {
  provision: ['FOUNDER_CLASS_A'],
  consent: ['FOUNDER_CLASS_A', 'TRUST_CLASS_B'],
  pilotEmail: ['FOUNDER_CLASS_A', 'TRUST_CLASS_B'],
  retire: ['FOUNDER_CLASS_A', 'TRUST_CLASS_B'],
  restore: ['FOUNDER_CLASS_A', 'OPERATOR'],
  exportCsv: ['FOUNDER_CLASS_A', 'TRUST_CLASS_B', 'OPERATOR'],
  injectAnomaly: ['FOUNDER_CLASS_A', 'OPERATOR'],
}

const canDo = (cap: Capability, role: UserRole) => ROLE_ABILITIES[cap].includes(role)

// ── View presets (persisted at 'kariega-grid-preset') ───────────────────────

type GridPreset = 'default' | 'security' | 'financial'
type ColumnId = 'select' | 'record' | 'node' | 'status' | 'temp' | 'soak' | 'consent' | 'mrr' | 'actions'

const PRESET_STORAGE_KEY = 'kariega-grid-preset'
const PRESET_LABEL: Record<GridPreset, string> = {
  default: 'DEFAULT VIEW',
  security: 'SECURITY AUDIT VIEW',
  financial: 'FINANCIAL MRR VIEW',
}
const COLUMN_LABEL: Record<ColumnId, string> = {
  select: '',
  record: 'RECORD / WORM',
  node: 'NODE / TARGET',
  status: 'FSM STATUS',
  temp: 'APU TEMP °C',
  soak: 'STEADY SOAK',
  consent: 'CONSENT BASIS',
  mrr: 'MRR (ZAR)',
  actions: 'ACTIONS',
}
const FIXED_COLUMNS: ColumnId[] = ['select', 'record']
const ALL_COLUMN_IDS: ColumnId[] = ['select', 'record', 'node', 'status', 'temp', 'soak', 'consent', 'mrr', 'actions']

// DEFAULT VIEW: every role-permitted column.
// SECURITY AUDIT VIEW: record/status/temp/consent/soak — financial hidden.
// FINANCIAL MRR VIEW: record/node/mrr/consent — Class A only.
const PRESET_ORDER: Record<GridPreset, ColumnId[]> = {
  default: ['select', 'record', 'node', 'status', 'temp', 'soak', 'consent', 'mrr', 'actions'],
  security: ['select', 'record', 'status', 'temp', 'soak', 'consent', 'actions'],
  financial: ['select', 'record', 'node', 'mrr', 'consent'],
}

function orderForPreset(preset: GridPreset, role: UserRole): ColumnOrderState {
  const founder = role === 'FOUNDER_CLASS_A'
  return PRESET_ORDER[preset].filter((id) => id !== 'mrr' || founder)
}

function visibilityForPreset(preset: GridPreset, role: UserRole): ColumnVisibilityState {
  const founder = role === 'FOUNDER_CLASS_A'
  const order = orderForPreset(preset, role)
  const hidden = ALL_COLUMN_IDS.filter((id) => (id !== 'mrr' || founder) && !order.includes(id))
  return Object.fromEntries(hidden.map((id): [string, boolean] => [id, false]))
}

// ── FSM status chip (mono, per-state coloring) ──────────────────────────────

const FSM_STYLE: Record<NodeStatus, string> = {
  STEADY_STATE: 'border-[#10b981]/40 bg-[var(--k-green-t)] text-[#34d399]',
  DEGRADED: 'border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24]',
  PENDING: 'border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24]',
  RETIRED: 'border-[var(--k-border)] bg-[var(--k-panel-hi)] text-[var(--k-faint)]',
}
const FSM_DOT: Record<NodeStatus, string> = {
  STEADY_STATE: 'k-dot-live',
  DEGRADED: 'k-dot-warn',
  PENDING: 'k-dot-warn',
  RETIRED: 'k-dot-idle',
}

function FsmChip({ status }: { status: NodeStatus }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-[0.06em] whitespace-nowrap', FSM_STYLE[status])}
      aria-label={`fsm status ${status}`}
    >
      <span className={cn('k-dot', FSM_DOT[status])} aria-hidden />
      {status}
    </span>
  )
}

// ── Consent cell (inline-editable POPIA lawful basis) ───────────────────────

const CONSENT_BASES: ConsentBasis[] = ['OPT_IN', 'EXISTING_CUSTOMER', 'NONE']
const CONSENT_STYLE: Record<ConsentBasis, string> = {
  OPT_IN: 'text-[#34d399]',
  EXISTING_CUSTOMER: 'text-[var(--k-cyan)]',
  NONE: 'font-semibold text-[#f87171]',
}

function ConsentCell({ basis, editable, editing, onStart, onCommit, onCancel }: {
  basis: ConsentBasis
  editable: boolean
  editing: boolean
  onStart: () => void
  onCommit: (basis: ConsentBasis) => void
  onCancel: () => void
}) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  if (editing) {
    return (
      <Select
        defaultOpen
        value={basis}
        onValueChange={(v) => onCommit(v as ConsentBasis)}
        onOpenChange={(open) => { if (!open) onCancel() }}
      >
        <SelectTrigger
          aria-label="change lawful basis"
          className="h-6 w-full max-w-[128px] rounded-[6px] border-[#f59e0b]/50 bg-[var(--k-panel-hi)] font-mono text-[10px] tracking-wide text-[var(--k-text)] focus-visible:ring-0"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          className="border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] font-mono"
          onCloseAutoFocus={(e) => { e.preventDefault(); boxRef.current?.focus() }}
        >
          {CONSENT_BASES.map((b) => (
            <SelectItem key={b} value={b} className="text-[10px] font-mono tracking-wide focus:bg-[var(--k-panel-hi2)] focus:text-[var(--k-text)]">
              {b}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }
  return (
    <div
      ref={boxRef}
      tabIndex={0}
      aria-label={`consent basis ${basis}`}
      title={editable ? 'Double-click or press Enter to change the POPIA lawful basis' : undefined}
      onDoubleClick={editable ? onStart : undefined}
      onKeyDown={(e) => {
        if (!editable) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onStart()
        }
      }}
      className={cn(
        'k-value w-full rounded-[4px] px-1 py-0.5 text-[10px] tracking-wide',
        CONSENT_STYLE[basis],
        editable && 'cursor-text hover:bg-[var(--k-panel-hi)]/60 hover:underline hover:decoration-dotted hover:underline-offset-2',
      )}
    >
      {basis}
    </div>
  )
}

// ── Sortable header cell (dnd-kit drag handle + Alt+Arrow reorder) ─────────

function SortableHeaderCell({ column, onKeyboardReorder }: {
  column: Column<BusinessNode, unknown>
  onKeyboardReorder: (id: string, dir: -1 | 1) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: column.id })
  const dndKeyDown = listeners?.onKeyDown as ((event: ReactKeyboardEvent<HTMLButtonElement>) => void) | undefined
  const canSort = column.getCanSort()
  const sorted = column.getIsSorted()
  return (
    <th
      ref={setNodeRef}
      role="columnheader"
      aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'sticky top-0 z-20 select-none border-b border-[var(--k-border)] bg-[var(--k-panel)] px-3 py-2 font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--k-muted)] whitespace-nowrap',
        isDragging && 'z-40 opacity-75',
      )}
    >
      <span className="flex items-center gap-1">
        <button
          ref={setActivatorNodeRef}
          type="button"
          aria-label="reorder column"
          title="Drag to reorder — or Alt+ArrowLeft/ArrowRight while focused"
          {...attributes}
          {...listeners}
          onKeyDown={(e) => {
            if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
              e.preventDefault()
              e.stopPropagation()
              if (!isDragging) onKeyboardReorder(column.id, e.key === 'ArrowLeft' ? -1 : 1)
              return
            }
            dndKeyDown?.(e)
          }}
          className="-ml-1 flex h-5 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-[4px] text-[var(--k-faint)] transition-colors hover:bg-[var(--k-panel-hi2)] hover:text-[var(--k-muted)] active:cursor-grabbing"
        >
          <GripVertical className="h-3 w-3" aria-hidden />
        </button>
        <span
          className={cn('inline-flex select-none items-center gap-1', canSort && 'cursor-pointer hover:text-[var(--k-text)]')}
          onClick={() => { if (canSort) column.toggleSorting(column.getIsSorted() === 'asc') }}
          title={canSort ? 'Sort' : undefined}
        >
          {COLUMN_LABEL[column.id as ColumnId]}
          {canSort && (
            sorted === 'asc' ? <ArrowUp className="h-3 w-3 text-[#fbbf24]" aria-hidden />
              : sorted === 'desc' ? <ArrowDown className="h-3 w-3 text-[#fbbf24]" aria-hidden />
                : <ArrowUpDown className="h-3 w-3 text-[var(--k-faint)]" aria-hidden />
          )}
        </span>
      </span>
    </th>
  )
}

// ── Operational Data Grid ────────────────────────────────────────────────────

export function OperationalGrid(props: OperationalGridProps) {
  const { nodes, chainHead, role, gates, onConsentChange, onRetire, onPilotEmail, onExportCsv, onInjectAnomaly, onRestore, onProvision } = props

  const isFounder = role === 'FOUNDER_CLASS_A'
  const canProvision = canDo('provision', role)
  const canConsent = canDo('consent', role)
  const canPilotEmail = canDo('pilotEmail', role)
  const canRetire = canDo('retire', role)
  const canRestore = canDo('restore', role)
  const canExport = canDo('exportCsv', role)
  const canInject = canDo('injectAnomaly', role)

  // ── Grid state (order, visibility, selection, sorting, filter, editing) ──
  const [preset, setPreset] = useState<GridPreset>('default')
  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>(() => orderForPreset('default', role))
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>(() => visibilityForPreset('default', role))
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})
  const [sorting, setSorting] = useState<SortingState>([])
  const [query, setQuery] = useState('')
  const [editingCode, setEditingCode] = useState<string | null>(null)
  const [optimisticConsent, setOptimisticConsent] = useState<Partial<Record<string, ConsentBasis>>>({})
  const [bulkBusy, setBulkBusy] = useState<string | null>(null)
  const [provisioning, setProvisioning] = useState(false)

  // Hydrate the persisted preset (declared BEFORE the apply effect so a stored
  // preset survives the mount write). Financial view is Class A only.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PRESET_STORAGE_KEY)
      if (stored === 'default' || stored === 'security' || stored === 'financial') {
        if (stored === 'financial' && role !== 'FOUNDER_CLASS_A') return
        setPreset(stored)
      }
    } catch { /* storage unavailable (private mode) — keep DEFAULT VIEW */ }
  }, [role])

  // Apply + persist the active preset.
  useEffect(() => {
    setColumnOrder(orderForPreset(preset, role))
    setColumnVisibility(visibilityForPreset(preset, role))
    try { window.localStorage.setItem(PRESET_STORAGE_KEY, preset) } catch { /* ignore */ }
  }, [preset, role])

  // Optimistic consent overrides live only until the next prop refresh.
  useEffect(() => { setOptimisticConsent({}) }, [nodes])

  const data = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return nodes
    return nodes.filter((n) =>
      n.code.toLowerCase().includes(q)
      || n.name.toLowerCase().includes(q)
      || n.site.toLowerCase().includes(q)
      || n.status.toLowerCase().includes(q))
  }, [nodes, query])

  const securityPreset = preset === 'security'

  const columns = useMemo<ColumnDef<BusinessNode, unknown>[]>(() => {
    const cols: ColumnDef<BusinessNode, unknown>[] = [
      { id: 'select', enableSorting: false },
      { id: 'record', enableSorting: false },
      {
        id: 'node',
        header: COLUMN_LABEL.node,
        enableSorting: false,
        cell: ({ row }) => {
          const n = row.original
          return (
            <div className="min-w-0 max-w-[168px]">
              <div className="truncate text-[11px] leading-tight text-[var(--k-text)]">{n.name}</div>
              <div className="truncate font-mono text-[8.5px] uppercase leading-tight tracking-[0.1em] text-[var(--k-faint)]">{n.site}</div>
            </div>
          )
        },
      },
      {
        id: 'status',
        header: COLUMN_LABEL.status,
        enableSorting: false,
        cell: ({ row }) => <FsmChip status={row.original.status} />,
      },
      {
        id: 'temp',
        header: COLUMN_LABEL.temp,
        enableSorting: true,
        accessorFn: (n) => n.tempC,
        sortingFn: (a, b) => (a.original.tempC ?? -1e9) - (b.original.tempC ?? -1e9),
        cell: ({ row }) => {
          const t = row.original.tempC
          if (t == null) return <span className="k-value text-[11px] text-[var(--k-faint)]">—</span>
          const hot = t > 85
          const warm = t > 75
          return (
            <span className="flex items-center gap-2">
              <span className={cn('k-value text-[11px]', hot ? 'font-bold text-[#f87171]' : 'text-[var(--k-text)]')}>
                {t.toFixed(1)}
                <span className="ml-0.5 text-[9px] text-[var(--k-faint)]">°C</span>
              </span>
              <span className="h-1 w-9 overflow-hidden rounded-full bg-[var(--k-panel-hi2)]" aria-hidden>
                <span
                  className={cn('block h-full rounded-full', hot ? 'bg-[#f87171]' : warm ? 'bg-[#f59e0b]' : 'bg-[#34d399]')}
                  style={{ width: `${Math.min(100, Math.max(0, t))}%` }}
                />
              </span>
            </span>
          )
        },
      },
      {
        id: 'soak',
        header: COLUMN_LABEL.soak,
        enableSorting: true,
        accessorFn: (n) => n.steadyHours,
        cell: ({ row }) => {
          const n = row.original
          const short = n.steadyHours < n.steadyTarget
          return (
            <span className={cn('k-value text-[11px]', short ? 'text-[#fbbf24]' : 'text-[#34d399]')}>
              {n.steadyHours.toFixed(1)}h / {n.steadyTarget.toFixed(1)}h
            </span>
          )
        },
      },
      {
        id: 'consent',
        header: COLUMN_LABEL.consent,
        enableSorting: false,
        cell: ({ row }) => {
          const n = row.original
          const basis = optimisticConsent[n.code] ?? n.consentBasis
          return (
            <ConsentCell
              basis={basis}
              editable={canConsent}
              editing={editingCode === n.code}
              onStart={() => setEditingCode(n.code)}
              onCommit={(b) => {
                setOptimisticConsent((m) => ({ ...m, [n.code]: b }))
                setEditingCode(null)
                void Promise.resolve(onConsentChange(n.code, b)).catch(() => undefined)
              }}
              onCancel={() => setEditingCode((c) => (c === n.code ? null : c))}
            />
          )
        },
      },
    ]
    if (isFounder) {
      cols.push({
        id: 'mrr',
        header: COLUMN_LABEL.mrr,
        enableSorting: true,
        accessorFn: (n) => n.mrr,
        cell: ({ row }) => (
          <span className="k-value text-[11px] text-[var(--k-text)]">{`R ${row.original.mrr.toLocaleString('en-ZA')}`}</span>
        ),
      })
    }
    cols.push({
      id: 'actions',
      header: COLUMN_LABEL.actions,
      enableSorting: false,
      cell: ({ row }) => {
        const n = row.original
        const injectable = canInject && !n.retired
        const restorable = canRestore && n.status === 'DEGRADED'
        if (!injectable && !restorable) return <span className="font-mono text-[10px] text-[var(--k-faint)]">—</span>
        return (
          <div className="flex items-center gap-1">
            {injectable && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`inject thermal drill on ${n.code}`}
                    onClick={() => { void Promise.resolve(onInjectAnomaly(n.code)).catch(() => undefined) }}
                    className={cn(
                      'h-6 w-6 rounded-[6px] p-0',
                      securityPreset
                        ? 'border border-[#f59e0b]/40 bg-[var(--k-amber-t)] text-[#fbbf24] hover:bg-[#f59e0b]/25 hover:text-[#fbbf24]'
                        : 'text-[var(--k-muted)] hover:bg-[var(--k-amber-t)] hover:text-[#fbbf24]',
                    )}
                  >
                    <ThermometerSun className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" className="border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] font-mono text-[9px] tracking-[0.08em] text-[var(--k-text)]">
                  INJECT THERMAL DRILL (SIM)
                </TooltipContent>
              </Tooltip>
            )}
            {restorable && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`restore node ${n.code}`}
                    onClick={() => { void Promise.resolve(onRestore([n.code])).catch(() => undefined) }}
                    className="h-6 w-6 rounded-[6px] p-0 text-[var(--k-muted)] hover:bg-[var(--k-green-t)] hover:text-[#34d399]"
                  >
                    <ArchiveRestore className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" className="border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] font-mono text-[9px] tracking-[0.08em] text-[var(--k-text)]">
                  RESTORE
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        )
      },
    })
    return cols
  }, [canConsent, canInject, canRestore, editingCode, isFounder, onConsentChange, onInjectAnomaly, onRestore, optimisticConsent, preset])

  const table = useReactTable<BusinessNode>({
    data,
    columns,
    state: { columnOrder, columnVisibility, rowSelection, sorting },
    onRowSelectionChange: setRowSelection,
    onSortingChange: setSorting,
    onColumnOrderChange: setColumnOrder,
    getRowId: (row) => row.code,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    enableRowSelection: true,
  })

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const movableIds = useMemo(
    () => columnOrder.filter((id) => !FIXED_COLUMNS.includes(id as ColumnId) && (columnVisibility[id] ?? true)),
    [columnOrder, columnVisibility],
  )

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const fromId = String(active.id)
    const toId = String(over.id)
    if (FIXED_COLUMNS.includes(fromId as ColumnId) || FIXED_COLUMNS.includes(toId as ColumnId)) return
    setColumnOrder((order) => {
      const from = order.indexOf(fromId)
      const to = order.indexOf(toId)
      if (from < 0 || to < 0) return order
      return arrayMove(order, from, to)
    })
  }

  const keyboardReorder = (colId: string, dir: -1 | 1) => {
    setColumnOrder((order) => {
      const movable = order.filter((id) => !FIXED_COLUMNS.includes(id as ColumnId))
      const i = movable.indexOf(colId)
      const j = i + dir
      if (i < 0 || j < 0 || j >= movable.length) return order
      const next = [...movable]
      ;[next[i], next[j]] = [next[j], next[i]]
      return [...FIXED_COLUMNS, ...next]
    })
  }

  const selectedCodes = table.getSelectedRowModel().flatRows.map((r) => r.original.code)
  const selectedCount = selectedCodes.length

  const runBulk = async (key: string, codes: string[], fn: (c: string[]) => Promise<void> | void) => {
    if (codes.length === 0) return
    setBulkBusy(key)
    try {
      await fn(codes)
      setRowSelection({})
    } finally {
      setBulkBusy(null)
    }
  }

  const handleProvision = async () => {
    setProvisioning(true)
    try { await onProvision() } finally { setProvisioning(false) }
  }

  // ── Day 0: no edge nodes provisioned yet ─────────────────────────────────
  if (nodes.length === 0) {
    return (
      <div className="k-panel k-fade-in flex h-full min-h-[420px] flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--k-border)] px-4 py-2.5">
          <span className="k-label !text-[11px] !tracking-[0.12em]">OPERATIONAL GRID</span>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em] text-[#34d399]">
              <span className="k-dot k-dot-live" aria-hidden />
              0 ROWS · WORM SYNCED
            </span>
            <SimBadge />
          </div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <Database className="h-8 w-8 text-[var(--k-amber)]" aria-hidden />
          <p className="font-mono text-[13px] font-bold uppercase tracking-[0.14em] text-[var(--k-text)]">DAY 0 — NO EDGE NODES PROVISIONED</p>
          <p className="max-w-md text-[11px] leading-relaxed text-[var(--k-muted)]">
            Provision a Gqeberha edge node to populate the operational grid. Every row will carry its WORM provisioning receipt.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={!canProvision || provisioning}
            onClick={() => { void handleProvision() }}
            title={canProvision ? undefined : 'Class A founder action'}
            className="h-9 gap-1.5 rounded-[6px] border-[#f59e0b]/40 bg-[var(--k-amber-t)] font-mono text-[10px] tracking-[0.1em] text-[#fbbf24] hover:bg-[#f59e0b]/25 hover:text-[#fbbf24] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            PROVISION EDGE NODE (SIM)
          </Button>
          <span className="font-mono text-[8.5px] tracking-[0.1em] text-[var(--k-faint)]">WORM HEAD {shortHash(chainHead, 12)}</span>
        </div>
        <div className="sr-only" aria-live="polite">
          {`Trust gates: ${gates.map((g) => `${g.id} ${g.state}`).join(', ') || 'none'}. Day 0, no edge nodes provisioned.`}
        </div>
      </div>
    )
  }

  // ── The grid ──────────────────────────────────────────────────────────────
  const headerGroup = table.getHeaderGroups()[0]
  const rows = table.getRowModel().rows
  const allSelected = table.getIsAllRowsSelected()
  const someSelected = table.getIsSomeRowsSelected()

  // ── Resizable shell panel contents (derived from existing state; no new data) ─
  const legendColumns: ColumnId[] = ALL_COLUMN_IDS
  const isColumnVisible = (id: ColumnId) => id === 'select' || id === 'record' || (columnVisibility[id] ?? true)
  const selectedNodes = table.getSelectedRowModel().flatRows.map((r) => r.original)
  const singleSelected = selectedNodes.length === 1 ? selectedNodes[0] : null
  const statsByStatus: Record<NodeStatus, number> = { STEADY_STATE: 0, DEGRADED: 0, PENDING: 0, RETIRED: 0 }
  for (const n of nodes) statsByStatus[n.status]++
  const mrrTotal = isFounder ? nodes.reduce((s, n) => s + n.mrr, 0) : null
  const withReceipt = nodes.filter((n) => n.receiptSeq != null).length
  const wormTail = nodes
    .filter((n): n is BusinessNode & { receiptSeq: number } => n.receiptSeq != null)
    .sort((a, b) => b.receiptSeq - a.receiptSeq)
    .slice(0, 6)

  return (
    <div className="k-fade-in flex h-full min-h-[420px] flex-col">
      <ResizableGridShell
        sidebarTitle="SIDE GRID · NODE FILTER"
        topTitle="OPERATIONAL GRID · WORM-PINNED"
        topRightTitle="RECORD INSPECTOR / QUICK STATS"
        bottomTitle="BULK ACTIONS · WORM TAIL"
        sidebar={
          <div className="flex flex-col gap-4 p-3">
            {/* Node filter */}
            <div>
              <div className="k-label mb-1.5">FILTER</div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--k-faint)]" aria-hidden />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter nodes…"
                  aria-label="Filter nodes by code, name, site or status"
                  className="h-8 rounded-[6px] border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] pl-8 font-mono text-[11px] text-[var(--k-text)] placeholder:font-mono placeholder:text-[var(--k-faint)] focus-visible:border-[#f59e0b]/60 focus-visible:ring-0"
                />
              </div>
            </div>
            {/* View preset */}
            <div>
              <div className="k-label mb-1.5">VIEW PRESET</div>
              <div className="flex flex-col gap-1">
                {(Object.keys(PRESET_LABEL) as GridPreset[]).map((p) => {
                  const founderOnly = p === 'financial' && role !== 'FOUNDER_CLASS_A'
                  return (
                    <button
                      key={p}
                      type="button"
                      disabled={founderOnly}
                      aria-pressed={preset === p}
                      title={founderOnly ? 'Class A only' : undefined}
                      onClick={() => setPreset(p)}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-[6px] border px-2.5 py-1.5 text-left font-mono text-[10px] tracking-[0.08em] transition-colors',
                        preset === p
                          ? 'border-[#f59e0b]/50 bg-[var(--k-amber-t)] text-[#fbbf24]'
                          : 'border-[var(--k-border)] bg-[var(--k-panel-hi)] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] hover:text-[var(--k-text)]',
                        founderOnly && 'opacity-40',
                      )}
                    >
                      <span>{PRESET_LABEL[p]}</span>
                      {founderOnly && <span className="text-[8px] text-[var(--k-faint)]">CLASS A</span>}
                    </button>
                  )
                })}
              </div>
            </div>
            {/* Column legend */}
            <div>
              <div className="k-label mb-1.5">COLUMNS</div>
              <ul className="flex flex-col gap-1">
                {legendColumns.map((id) => {
                  const fixed = FIXED_COLUMNS.includes(id)
                  const founderOnly = id === 'mrr' && role !== 'FOUNDER_CLASS_A'
                  const visible = isColumnVisible(id)
                  return (
                    <li
                      key={id}
                      className="flex items-center justify-between gap-2 rounded-[4px] px-1.5 py-1 font-mono text-[9px] tracking-[0.06em]"
                    >
                      <span className={cn('truncate', visible ? 'text-[var(--k-text)]' : 'text-[var(--k-faint)] line-through')}>
                        {COLUMN_LABEL[id] || id}
                      </span>
                      <span
                        className={cn(
                          'shrink-0 rounded px-1 py-px text-[8px] tracking-wide',
                          fixed
                            ? 'border border-[var(--k-border)] text-[var(--k-faint)]'
                            : founderOnly
                              ? 'border border-[var(--k-border)] text-[var(--k-faint)]'
                              : visible
                                ? 'border border-[#22d3ee]/30 bg-[var(--k-cyan-t)] text-[var(--k-cyan)]'
                                : 'border border-[var(--k-border)] text-[var(--k-faint)]',
                        )}
                      >
                        {fixed ? 'FIXED' : founderOnly ? 'CLASS A' : visible ? 'ON' : 'OFF'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          </div>
        }
        top={
          <div className="flex h-full min-h-0 flex-col">
            {/* Compact toolbar */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-b border-[var(--k-border)] px-3 py-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em] text-[#34d399] whitespace-nowrap">
                <span className="k-dot k-dot-live" aria-hidden />
                {data.length} ROWS · WORM SYNCED
              </span>
              <SimBadge />
            </div>
            <p className="select-none border-b border-[var(--k-border)]/60 px-3 py-1 font-mono text-[8.5px] tracking-[0.06em] text-[var(--k-faint)]">
              TAB navigate · ENTER edit consent · ALT+←/→ reorder column
            </p>
            {/* Table scroll surface */}
            <div className="flex-1 overflow-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <table role="grid" aria-label="Operational grid — Gqeberha edge nodes" className="w-full min-w-[920px] border-separate border-spacing-0">
            <thead>
              <tr role="row">
                <SortableContext items={movableIds} strategy={horizontalListSortingStrategy}>
                  {headerGroup.headers.map((header) => {
                    if (header.column.id === 'select') {
                      return (
                        <th
                          key={header.id}
                          role="columnheader"
                          className="sticky top-0 z-20 w-[34px] min-w-[34px] border-b border-[var(--k-border)] bg-[var(--k-panel)] px-2 py-2 text-center"
                        >
                          <Checkbox
                            checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                            onCheckedChange={(v) => table.toggleAllRowsSelected(v === true)}
                            aria-label="select all rows"
                            className="size-3.5 border-[var(--k-border-hi)] data-[state=checked]:border-[#f59e0b] data-[state=checked]:bg-[#f59e0b] data-[state=checked]:text-[#0a0b0f]"
                          />
                        </th>
                      )
                    }
                    if (header.column.id === 'record') {
                      return (
                        <th
                          key={header.id}
                          role="columnheader"
                          title={`WORM head ${shortHash(chainHead, 12)}`}
                          className="sticky left-0 top-0 z-30 w-[150px] min-w-[150px] border-b border-r border-[var(--k-border)] bg-[var(--k-panel)] px-3 py-2 text-left font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--k-muted)]"
                        >
                          RECORD / WORM
                        </th>
                      )
                    }
                    return (
                      <SortableHeaderCell
                        key={header.id}
                        column={header.column}
                        onKeyboardReorder={keyboardReorder}
                      />
                    )
                  })}
                </SortableContext>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr role="row">
                  <td role="gridcell" colSpan={table.getVisibleFlatColumns().length} className="border-b border-[var(--k-border)]/60 px-3 py-10 text-center font-mono text-[10px] tracking-[0.1em] text-[var(--k-faint)]">
                    NO NODES MATCH THE ACTIVE FILTER
                  </td>
                </tr>
              )}
              {rows.map((row) => {
                const selected = row.getIsSelected()
                const n = row.original
                return (
                  <tr
                    key={row.id}
                    role="row"
                    className={cn('group/row border-b border-[var(--k-border)]/60 transition-colors', selected ? 'bg-[var(--k-cyan-t)]' : 'hover:bg-[var(--k-panel-hi)]/60')}
                  >
                    {row.getVisibleCells().map((cell) => {
                      if (cell.column.id === 'record') {
                        return (
                          <td
                            key={cell.id}
                            role="gridcell"
                            aria-label={`record ${n.code} WORM receipt ${n.receiptSeq ?? 'none'}`}
                            className={cn(
                              'sticky left-0 z-10 w-[150px] min-w-[150px] border-r border-b border-[var(--k-border)]/60 px-3 py-1.5 align-middle',
                              selected
                                ? 'bg-[var(--k-panel-hi)] shadow-[inset_2px_0_0_0_var(--k-cyan)]'
                                : 'bg-[var(--k-panel)] group-hover/row:bg-[var(--k-panel-hi)]',
                            )}
                          >
                            <span className="flex items-center gap-2">
                              <span className="k-value text-[11px] font-semibold text-[var(--k-text)]">{n.code}</span>
                              {n.receiptSeq != null ? (
                                <span
                                  className="inline-flex items-center rounded border border-[#22d3ee]/30 bg-[var(--k-cyan-t)] px-1 py-px font-mono text-[8.5px] font-semibold tracking-wide text-[var(--k-cyan)]"
                                  title={`WORM receipt #${n.receiptSeq} · head ${shortHash(chainHead, 12)}`}
                                >
                                  #{n.receiptSeq}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded border border-[var(--k-border)] bg-[var(--k-panel-hi)] px-1 py-px font-mono text-[8.5px] tracking-wide text-[var(--k-faint)]">
                                  NO RCPT
                                </span>
                              )}
                            </span>
                          </td>
                        )
                      }
                      if (cell.column.id === 'select') {
                        return (
                          <td key={cell.id} className="w-[34px] min-w-[34px] px-2 py-1.5 text-center align-middle">
                            <Checkbox
                              checked={selected}
                              onCheckedChange={(v) => row.toggleSelected(v === true)}
                              aria-label={`select row ${n.code}`}
                              className="size-3.5 border-[var(--k-border-hi)] data-[state=checked]:border-[#f59e0b] data-[state=checked]:bg-[#f59e0b] data-[state=checked]:text-[#0a0b0f]"
                            />
                          </td>
                        )
                      }
                      const aria =
                        cell.column.id === 'consent' ? `consent basis ${optimisticConsent[n.code] ?? n.consentBasis}`
                          : cell.column.id === 'temp' ? `APU temperature ${n.tempC == null ? 'absent' : `${n.tempC.toFixed(1)} degrees Celsius`}`
                            : cell.column.id === 'mrr' ? `MRR R ${n.mrr.toLocaleString('en-ZA')}`
                              : cell.column.id === 'soak' ? `steady soak ${n.steadyHours.toFixed(1)}h of ${n.steadyTarget.toFixed(1)}h`
                                : undefined
                      return (
                        <td key={cell.id} role="gridcell" aria-label={aria} className="px-3 py-1.5 align-middle">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </DndContext>
            </div>
          </div>
        }
        topRight={
          <div className="flex flex-col gap-3 p-3">
            {singleSelected ? (
              <div>
                <div className="k-label mb-1.5">SELECTED RECORD</div>
                <div className="rounded-[6px] border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="k-value text-[12px] font-semibold text-[var(--k-text)]">{singleSelected.code}</span>
                    {singleSelected.receiptSeq != null ? (
                      <span className="inline-flex items-center rounded border border-[#22d3ee]/30 bg-[var(--k-cyan-t)] px-1 py-px font-mono text-[8.5px] font-semibold tracking-wide text-[var(--k-cyan)]">
                        #{singleSelected.receiptSeq}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded border border-[var(--k-border)] bg-[var(--k-panel-hi)] px-1 py-px font-mono text-[8.5px] tracking-wide text-[var(--k-faint)]">
                        NO RCPT
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[var(--k-text)]">{singleSelected.name}</div>
                  <div className="truncate font-mono text-[8.5px] uppercase tracking-[0.1em] text-[var(--k-faint)]">{singleSelected.site}</div>
                  <div className="mt-2">
                    <FsmChip status={singleSelected.status} />
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[9px] tracking-wide">
                    <div>
                      <dt className="text-[var(--k-faint)]">APU TEMP</dt>
                      <dd className={cn('k-value text-[11px]', singleSelected.tempC == null ? 'text-[var(--k-faint)]' : singleSelected.tempC > 85 ? 'font-bold text-[#f87171]' : 'text-[var(--k-text)]')}>
                        {singleSelected.tempC == null ? '—' : `${singleSelected.tempC.toFixed(1)}°C`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--k-faint)]">STEADY SOAK</dt>
                      <dd className="k-value text-[11px] text-[var(--k-text)]">{singleSelected.steadyHours.toFixed(1)}h / {singleSelected.steadyTarget.toFixed(1)}h</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--k-faint)]">CONSENT</dt>
                      <dd className={cn('k-value text-[11px]', CONSENT_STYLE[singleSelected.consentBasis])}>{singleSelected.consentBasis}</dd>
                    </div>
                    {isFounder && (
                      <div>
                        <dt className="text-[var(--k-faint)]">MRR</dt>
                        <dd className="k-value text-[11px] text-[var(--k-text)]">R {singleSelected.mrr.toLocaleString('en-ZA')}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              </div>
            ) : (
              <div>
                <div className="k-label mb-1.5">SELECTED RECORD</div>
                <div className="rounded-[6px] border border-dashed border-[var(--k-border)] px-2.5 py-3 text-center font-mono text-[9px] tracking-[0.08em] text-[var(--k-faint)]">
                  {selectedCount === 0 ? 'SELECT A ROW TO INSPECT' : `${selectedCount} ROWS SELECTED`}
                </div>
              </div>
            )}
            <div>
              <div className="k-label mb-1.5">QUICK STATS</div>
              <div className="grid grid-cols-2 gap-2">
                <Stat label="TOTAL NODES" value={nodes.length} />
                <Stat label="SELECTED" value={selectedCount} tone="cyan" />
                <Stat label="STEADY" value={statsByStatus.STEADY_STATE} tone="good" />
                <Stat label="DEGRADED" value={statsByStatus.DEGRADED} tone="warn" />
                <Stat label="PENDING" value={statsByStatus.PENDING} tone="warn" />
                <Stat label="RETIRED" value={statsByStatus.RETIRED} />
                <Stat label="WORM RCPTS" value={withReceipt} tone="cyan" />
                {isFounder && mrrTotal != null && (
                  <Stat label="MRR TOTAL" value={`R ${mrrTotal.toLocaleString('en-ZA')}`} />
                )}
              </div>
            </div>
          </div>
        }
        bottom={
          <div className="flex flex-col gap-2 p-2.5">
            {/* Bulk action bar (always visible; disabled until rows are selected) */}
            <div className="flex flex-wrap items-center gap-2 rounded-[6px] border border-[var(--k-border)] bg-[var(--k-panel-hi)] px-2.5 py-2">
              <span className={cn('k-label whitespace-nowrap', selectedCount > 0 ? '!text-[var(--k-cyan)]' : '!text-[var(--k-faint)]')}>
                {selectedCount} SELECTED
              </span>
              <div className="h-5 w-px bg-[var(--k-border)]" aria-hidden />
              <Button
                variant="outline"
                size="sm"
                disabled={!canPilotEmail || selectedCount === 0 || bulkBusy !== null}
                title={canPilotEmail ? undefined : 'Requires Class A / Class B'}
                onClick={() => { void runBulk('pilot', selectedCodes, onPilotEmail) }}
                className="h-7 gap-1.5 rounded-[6px] border-[#22d3ee]/40 bg-[var(--k-cyan-t)] font-mono text-[9px] tracking-[0.08em] text-[var(--k-cyan)] hover:bg-[#22d3ee]/20 hover:text-[var(--k-cyan)] disabled:opacity-40"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden />
                SEND PILOT EMAIL
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canRetire || selectedCount === 0 || bulkBusy !== null}
                title={canRetire ? undefined : 'Requires Class A / Class B'}
                onClick={() => { void runBulk('retire', selectedCodes, onRetire) }}
                className="h-7 gap-1.5 rounded-[6px] border-[#ef4444]/40 bg-[var(--k-red-t)] font-mono text-[9px] tracking-[0.08em] text-[#f87171] hover:bg-[#ef4444]/20 hover:text-[#f87171] disabled:opacity-40"
              >
                <Archive className="h-3.5 w-3.5" aria-hidden />
                RETIRE (ARCHIVE)
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canRestore || selectedCount === 0 || bulkBusy !== null}
                title={canRestore ? undefined : 'Requires Class A / Operator'}
                onClick={() => { void runBulk('restore', selectedCodes, onRestore) }}
                className="h-7 gap-1.5 rounded-[6px] border-[#10b981]/40 bg-[var(--k-green-t)] font-mono text-[9px] tracking-[0.08em] text-[#34d399] hover:bg-[#10b981]/20 hover:text-[#34d399] disabled:opacity-40"
              >
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden />
                RESTORE
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canExport || selectedCount === 0 || bulkBusy !== null}
                onClick={() => { void runBulk('export', selectedCodes, onExportCsv) }}
                className="h-7 gap-1.5 rounded-[6px] border-[var(--k-border-hi)] bg-[var(--k-panel-hi2)] font-mono text-[9px] tracking-[0.08em] text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] hover:text-[var(--k-text)] disabled:opacity-40"
              >
                <FileDown className="h-3.5 w-3.5" aria-hidden />
                EXPORT CSV TO WORM
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label="clear selection"
                disabled={selectedCount === 0}
                onClick={() => setRowSelection({})}
                className="ml-auto h-7 w-7 rounded-[6px] p-0 text-[var(--k-muted)] hover:bg-[var(--k-panel-hi2)] hover:text-[var(--k-text)] disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
            {/* WORM tail (derived from node provisioning receipts; no fabricated events) */}
            <div className="rounded-[6px] border border-[var(--k-border)] bg-[var(--k-panel-hi)] px-2.5 py-2">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="k-label">WORM TAIL</span>
                <span className="font-mono text-[8.5px] tracking-[0.1em] text-[var(--k-faint)]" title={`WORM head ${chainHead}`}>
                  HEAD {shortHash(chainHead, 12)}
                </span>
              </div>
              {wormTail.length === 0 ? (
                <p className="font-mono text-[9px] tracking-[0.08em] text-[var(--k-faint)]">NO RECEIPTS</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {wormTail.map((n) => (
                    <li key={n.code} className="flex items-center gap-2 font-mono text-[9px] tracking-[0.06em]">
                      <span className="inline-flex items-center rounded border border-[#22d3ee]/30 bg-[var(--k-cyan-t)] px-1 py-px text-[8px] font-semibold tracking-wide text-[var(--k-cyan)]">
                        #{n.receiptSeq}
                      </span>
                      <span className="text-[var(--k-text)]">{n.code}</span>
                      <span className="truncate text-[var(--k-faint)]">{n.site}</span>
                      <span className="ml-auto">
                        <FsmChip status={n.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        }
      />
      <div className="sr-only" aria-live="polite">
        {`Trust gates: ${gates.map((g) => `${g.id} ${g.state}`).join(', ') || 'none'}. ${data.length} of ${nodes.length} edge nodes shown, ${selectedCount} selected.`}
      </div>
    </div>
  )
}
