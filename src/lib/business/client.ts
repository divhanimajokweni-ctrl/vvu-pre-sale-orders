'use client'

// ============================================================================
// KARIEGA · Command Center — client data layer. React Query for the business
// state (5s poll per the spec) + typed action bridge that invalidates on every
// WORM receipt. Sockets carry the sub-second wire (estate + business:tick).
// ============================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/lib/kariega/client'
import type { BusinessState, BootReport } from './types'

// ── Queries ─────────────────────────────────────────────────────────────────

export function useBootReport() {
  return useQuery<BootReport>({
    queryKey: ['boot-report'],
    queryFn: () => apiGet<BootReport>('/api/v1/boot'),
    staleTime: Infinity,
    retry: 1,
  })
}

export function useBusinessState() {
  return useQuery<BusinessState>({
    queryKey: ['business-state'],
    queryFn: () => apiGet<BusinessState>('/api/v1/business/state'),
    refetchInterval: 5000, // the spec: poll financials/GIS cadence; sockets carry telemetry
    placeholderData: (prev) => prev,
    retry: 1,
  })
}

// ── Action bridge (every mutation appends a WORM receipt, then invalidates) ──

export function useBusinessAction() {
  const qc = useQueryClient()
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['business-state'] })
    void qc.invalidateQueries({ queryKey: ['boot-report'] })
  }
  return {
    async run<T>(path: string, body?: unknown): Promise<T & { ok?: boolean; error?: string }> {
      try {
        const res = await apiPost<T & { ok?: boolean; error?: string }>(path, body)
        invalidate()
        return res
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) } as T & { ok?: boolean; error?: string }
      }
    },
    invalidate,
  }
}
