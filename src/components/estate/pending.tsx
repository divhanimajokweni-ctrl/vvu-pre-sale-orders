"use client";

import { Loader2 } from "lucide-react";

export function PendingWorkspace({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-[40vh] flex-col items-center justify-center gap-3 text-[var(--ground-dim)]">
      <Loader2 className="h-5 w-5 animate-spin" />
      <div className="vvu-label">initializing {label} surface…</div>
    </div>
  );
}
