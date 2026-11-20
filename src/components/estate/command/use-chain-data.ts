"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getJson } from "@/components/estate/command/api";
import type {
  ChainStats,
  EvidenceReview,
  EventsResponse,
  LedgerEvent,
  ReviewsResponse,
  WorkflowItem,
  WorkflowResponse,
} from "@/components/estate/command/types";

export interface UseChainDataResult {
  /** null = stats endpoint unreachable (OFFLINE state). */
  stats: ChainStats | null;
  /** null = events endpoint unreachable (OFFLINE). [] = ledger empty. */
  events: LedgerEvent[] | null;
  eventsTotal: number | null;
  /** null = review endpoint unreachable (OFFLINE). */
  reviews: EvidenceReview[] | null;
  /** null = workflow endpoint unreachable (OFFLINE). */
  workflow: WorkflowItem[] | null;
  /** True until the first fetch cycle completes (initial skeleton state). */
  loading: boolean;
  /** True while a manual/periodic refresh is in flight after first load. */
  refreshing: boolean;
  /** ISO timestamp of the last completed fetch cycle. */
  lastSweepAt: string | null;
  /** Re-fetch every slice immediately (call after PATCH mutations). */
  refresh: () => Promise<void>;
}

/**
 * Shared polling data hook for COMMAND workspaces.
 * Polls the four estate endpoints; each slice fails soft to null so the UI
 * can render OFFLINE / EMPTY states without crashing.
 */
export function useChainData(pollMs = 12000): UseChainDataResult {
  const [stats, setStats] = useState<ChainStats | null>(null);
  const [events, setEvents] = useState<LedgerEvent[] | null>(null);
  const [eventsTotal, setEventsTotal] = useState<number | null>(null);
  const [reviews, setReviews] = useState<EvidenceReview[] | null>(null);
  const [workflow, setWorkflow] = useState<WorkflowItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSweepAt, setLastSweepAt] = useState<string | null>(null);
  const firstCycleDone = useRef(false);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    if (firstCycleDone.current) setRefreshing(true);
    const [s, e, r, w] = await Promise.all([
      getJson<ChainStats>("/api/edge/stats"),
      getJson<EventsResponse>("/api/edge/events?limit=60"),
      getJson<ReviewsResponse>("/api/evidence/review"),
      getJson<WorkflowResponse>("/api/evidence/workflow"),
    ]);
    if (!alive.current) return;
    setStats(s);
    if (e) {
      setEvents(Array.isArray(e.events) ? e.events : []);
      setEventsTotal(typeof e.total === "number" ? e.total : null);
    } else {
      setEvents(null);
      setEventsTotal(null);
    }
    setReviews(r && Array.isArray(r.reviews) ? r.reviews : r ? [] : null);
    setWorkflow(w && Array.isArray(w.items) ? w.items : w ? [] : null);
    firstCycleDone.current = true;
    setLoading(false);
    setRefreshing(false);
    setLastSweepAt(new Date().toISOString());
  }, []);

  useEffect(() => {
    alive.current = true;
    // Deferred (not synchronous) so the effect body never triggers cascading renders.
    const initial = setTimeout(() => void refresh(), 0);
    const interval = setInterval(() => void refresh(), Math.max(3000, pollMs));
    return () => {
      alive.current = false;
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [refresh, pollMs]);

  return {
    stats,
    events,
    eventsTotal,
    reviews,
    workflow,
    loading,
    refreshing,
    lastSweepAt,
    refresh,
  };
}
