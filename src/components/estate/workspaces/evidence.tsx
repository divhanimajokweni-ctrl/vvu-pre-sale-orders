"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Database,
  Fingerprint,
  Loader2,
  RefreshCw,
  WifiOff,
} from "lucide-react";

import { getJson, integrityChipClass, integrityLabel } from "@/components/estate/evidence/api";
import { CaptureCard } from "@/components/estate/evidence/capture-card";
import { ExtractCard } from "@/components/estate/evidence/extract-card";
import { ProvenanceCard } from "@/components/estate/evidence/provenance-card";
import { ReviewCard } from "@/components/estate/evidence/review-card";
import { TwinCard } from "@/components/estate/evidence/twin-card";
import type {
  ChainStats,
  EdgeEvent,
  EventsResponse,
  ReviewRecord,
  ReviewsResponse,
} from "@/components/estate/evidence/types";

const EVENTS_FETCH_LIMIT = 50; // review chips need up to 50; capture table shows first 25
const AUTO_REFRESH_MS = 15000;

export default function EvidenceWorkspace() {
  const [stats, setStats] = useState<ChainStats | null>(null);
  const [statsOnline, setStatsOnline] = useState(true);
  const [events, setEvents] = useState<EdgeEvent[]>([]);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [syncing, setSyncing] = useState(true);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const s = await getJson<ChainStats>("/api/edge/stats");
      if (!aliveRef.current) return;
      setStats(s);
      setStatsOnline(true);
    } catch {
      if (aliveRef.current) setStatsOnline(false);
    }
  }, []);

  const refreshEvents = useCallback(async () => {
    try {
      const d = await getJson<EventsResponse>(
        `/api/edge/events?limit=${EVENTS_FETCH_LIMIT}`
      );
      if (!aliveRef.current) return;
      setEvents(Array.isArray(d.events) ? d.events : []);
      setEventsTotal(typeof d.total === "number" ? d.total : d.events?.length ?? 0);
    } catch {
      /* keep stale list; stats chip shows offline state */
    } finally {
      if (aliveRef.current) setSyncing(false);
    }
  }, []);

  const refreshReviews = useCallback(async () => {
    try {
      const d = await getJson<ReviewsResponse>("/api/evidence/review");
      if (!aliveRef.current) return;
      setReviews(Array.isArray(d.reviews) ? d.reviews : []);
    } catch {
      /* review service may not be deployed yet — list stays as-is */
    }
  }, []);

  /** After any mutation: refetch chain stats + ledger. */
  const refreshLedger = useCallback(() => {
    void refreshStats();
    void refreshEvents();
  }, [refreshStats, refreshEvents]);

  /* initial load */
  useEffect(() => {
    void refreshStats();
    void refreshEvents();
    void refreshReviews();
  }, [refreshStats, refreshEvents, refreshReviews]);

  /* auto-refresh ledger every 15s */
  useEffect(() => {
    const iv = setInterval(() => {
      void refreshEvents();
      void refreshStats();
    }, AUTO_REFRESH_MS);
    return () => clearInterval(iv);
  }, [refreshEvents, refreshStats]);

  const integrity = stats?.integrity ?? "UNKNOWN";
  const shownTotal = stats?.total ?? eventsTotal;

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 pb-28 md:pb-10">
      {/* ---------------- header ---------------- */}
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="mono flex items-center gap-2.5 text-[18px] font-semibold tracking-[0.22em] text-[var(--ground-text)]">
            <Fingerprint className="h-4.5 w-4.5 text-[var(--ground-lime)]" />
            EVIDENCE LEDGER
          </h1>
          <div className="vvu-label mt-1.5">
            capture → extract → gap-review → provenance → seal
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          <span className="vvu-chip">
            <Database className="h-3 w-3" />
            {shownTotal} EVENTS
          </span>
          <span className="vvu-chip">SEQ {stats?.seqEnd ?? "—"}</span>
          {!statsOnline ? (
            <span className="vvu-chip vvu-chip-red">
              <WifiOff className="h-3 w-3" />
              CHAIN OFFLINE
            </span>
          ) : stats ? (
            <span
              className={integrityChipClass(integrity)}
              title={`Genesis ${stats.genesisHash?.slice(0, 12) ?? ""}… · Terminal ${
                stats.terminalHash?.slice(0, 12) ?? "—"
              }…`}
            >
              <span
                className="inline-block h-1.5 w-1.5 rounded-full vvu-pulse-dot"
                style={{
                  background:
                    integrity === "VERIFIED_UNBROKEN"
                      ? "var(--ground-lime)"
                      : integrity === "TAMPER_DETECTED"
                        ? "var(--ground-red)"
                        : integrity === "EMPTY"
                          ? "var(--ground-dim)"
                          : "var(--ground-amber)",
                }}
              />
              {integrityLabel(integrity)}
            </span>
          ) : (
            <span className="vvu-chip">
              <Loader2 className="h-3 w-3 animate-spin" />
              SYNCING…
            </span>
          )}
          <button
            className="vvu-btn"
            onClick={refreshLedger}
            aria-label="refresh ledger"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            REFRESH
          </button>
        </div>
      </header>

      {/* ---------------- sections ---------------- */}
      <CaptureCard
        events={events.slice(0, 25)}
        total={shownTotal}
        syncing={syncing}
        onMutate={refreshLedger}
      />

      <ExtractCard onMutate={refreshLedger} />

      <ReviewCard
        events={events}
        reviews={reviews}
        onReviewsChanged={refreshReviews}
        onMutate={refreshLedger}
      />

      <ProvenanceCard events={events} />

      <TwinCard />
    </div>
  );
}
