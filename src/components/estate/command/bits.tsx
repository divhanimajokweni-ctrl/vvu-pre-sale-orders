"use client";

import type { ReactNode } from "react";

/**
 * VVU ESTATE — COMMAND workspace shared UI primitives.
 * Ground-theme panels, stat tiles, sparklines, zone bars, empty/offline states.
 */

export function PulseDot({ color = "var(--ground-lime)" }: { color?: string }) {
  return (
    <span
      aria-hidden
      className="inline-block h-1.5 w-1.5 shrink-0 rounded-full vvu-pulse-dot"
      style={{ background: color }}
    />
  );
}

export function StatTile({
  label,
  value,
  sub,
  accent = "var(--ground-lime)",
  pulse = false,
  children,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: string;
  pulse?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="vvu-panel p-3" role="group" aria-label={label}>
      <div className="flex items-center gap-1.5">
        {pulse ? <PulseDot color={accent} /> : null}
        <div className="vvu-label">{label}</div>
      </div>
      <div className="mono mt-1.5 truncate text-[19px] font-semibold leading-none" style={{ color: accent }}>
        {value}
      </div>
      {sub !== undefined ? (
        <div className="mono mt-1.5 truncate text-[10px] text-[var(--ground-dim)]">{sub}</div>
      ) : null}
      {children}
    </div>
  );
}

export function SectionHead({
  label,
  title,
  chips,
}: {
  label: string;
  title: string;
  chips?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
        {label}
      </span>
      <span className="mono text-[15px] font-semibold tracking-[0.06em] text-[var(--ground-text)]">
        {title}
      </span>
      {chips ? <span className="ml-auto flex flex-wrap items-center gap-1.5">{chips}</span> : null}
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-[var(--ground-line2)] px-4 py-8 text-center"
      role="status"
    >
      <div className="mono text-[11px] uppercase tracking-[0.14em] text-[var(--ground-dim)]">{title}</div>
      {hint ? <div className="mono max-w-md text-[10px] leading-relaxed text-[var(--ground-dim)]">{hint}</div> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function OfflineState({ what, hint }: { what: string; hint?: string }) {
  return (
    <EmptyState
      title={`OFFLINE — ${what}`}
      hint={hint ?? "endpoint unreachable or still deploying — retrying automatically"}
    />
  );
}

/**
 * Inline SVG sparkline, values normalized to a 0-100 viewport.
 * Segments are colored per-point via colorFor (threshold zones).
 */
export function Sparkline({
  values,
  colorFor,
  height = 56,
  ariaLabel,
}: {
  values: number[];
  colorFor?: (v: number) => string;
  height?: number;
  ariaLabel?: string;
}) {
  const fallback = "var(--ground-dim)";
  if (values.length < 2) {
    return (
      <div
        className="mono flex items-center justify-center text-[10px] tracking-[0.12em] text-[var(--ground-dim)]"
        style={{ height }}
      >
        INSUFFICIENT SAMPLES
      </div>
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * 100,
    y: 100 - ((v - min) / span) * 100,
    v,
  }));
  const last = pts[pts.length - 1];
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={{ height }}
      className="w-full"
      role="img"
      aria-label={ariaLabel ?? "sparkline"}
    >
      {pts.slice(1).map((p, i) => {
        const prev = pts[i];
        return (
          <line
            key={i}
            x1={prev.x}
            y1={prev.y}
            x2={p.x}
            y2={p.y}
            stroke={colorFor ? colorFor(prev.v) : fallback}
            strokeWidth={1.6}
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
          />
        );
      })}
      <circle cx={last.x} cy={last.y} r={2.4} fill={colorFor ? colorFor(last.v) : fallback} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Horizontal threshold-zone bar with a live value marker.
 * zones: colored bands across [min,max]; marker positioned at value.
 */
export function ZoneBar({
  value,
  min,
  max,
  zones,
  markerColor,
}: {
  value: number;
  min: number;
  max: number;
  zones: { from: number; to: number; color: string }[];
  markerColor?: string;
}) {
  const clamped = Math.max(min, Math.min(max, value));
  const pct = ((clamped - min) / (max - min)) * 100;
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-sm border border-[var(--ground-line2)] bg-[var(--ground-panel2)]">
      {zones.map((z, i) => {
        const fromPct = ((Math.max(min, Math.min(max, z.from)) - min) / (max - min)) * 100;
        const toPct = ((Math.max(min, Math.min(max, z.to)) - min) / (max - min)) * 100;
        return (
          <div
            key={i}
            className="absolute top-0 h-full"
            style={{
              left: `${fromPct}%`,
              width: `${Math.max(0, toPct - fromPct)}%`,
              background: z.color,
              opacity: 0.16,
            }}
          />
        );
      })}
      <div
        className="absolute top-[-2px] h-[14px] w-[2px] rounded-full"
        style={{ left: `calc(${pct}% - 1px)`, background: markerColor ?? "var(--ground-text)" }}
      />
    </div>
  );
}

export function MonoStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="vvu-label">{label}</span>
      <span className="mono truncate text-[11px] text-[var(--ground-text2)]">{value}</span>
    </div>
  );
}
