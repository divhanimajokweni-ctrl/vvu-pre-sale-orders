"use client";

import type { ReactNode } from "react";

/**
 * Ground-theme section wrapper for the Evidence Ledger.
 * Numbered chip + mono title + optional right-aligned aside.
 */
export function SectionCard({
  num,
  title,
  aside,
  children,
}: {
  num: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="vvu-panel p-4 sm:p-5" aria-label={`${num} · ${title}`}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="vvu-chip vvu-chip-lime">{num}</span>
        <h2 className="mono text-[13px] font-semibold uppercase tracking-[0.16em] text-[var(--ground-text)]">
          {title}
        </h2>
        {aside ? (
          <div className="ml-auto flex flex-wrap items-center gap-2">{aside}</div>
        ) : null}
      </div>
      {children}
    </section>
  );
}
