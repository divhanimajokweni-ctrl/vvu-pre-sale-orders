"use client";

/**
 * VVU ESTATE — Evidence workspace shared fetch + format helpers.
 * Plain fetch with strict typing; no toasts (inline feedback only).
 */

import type {
  ChainIntegrity,
  EdgeEvent,
  ExtractedCandidate,
  IngestBody,
  IngestResponse,
  ReviewRecord,
} from "./types";

/* ---------------------------------------------------------------- */
/* Errors                                                           */
/* ---------------------------------------------------------------- */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly reason: string;

  constructor(status: number, body: unknown, fallback: string) {
    const record =
      typeof body === "object" && body !== null
        ? (body as Record<string, unknown>)
        : ({} as Record<string, unknown>);
    const code = typeof record.error === "string" ? record.error : fallback;
    const reason = typeof record.reason === "string" ? record.reason : "";
    super(reason ? `${code} — ${reason}` : code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.reason = reason;
  }
}

/* ---------------------------------------------------------------- */
/* Fetch core                                                       */
/* ---------------------------------------------------------------- */

async function requestJson<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, null, "NETWORK_UNREACHABLE");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    throw new ApiError(res.status, body, `HTTP_${res.status}`);
  }
  return body as T;
}

export function getJson<T>(url: string): Promise<T> {
  return requestJson<T>(url, { method: "GET" });
}

export function postJson<T>(
  url: string,
  body?: unknown,
  headers?: Record<string, string>
): Promise<T> {
  return requestJson<T>(url, {
    method: "POST",
    body: JSON.stringify(body ?? {}),
    headers,
  });
}

export function patchJson<T>(
  url: string,
  body?: unknown,
  headers?: Record<string, string>
): Promise<T> {
  return requestJson<T>(url, {
    method: "PATCH",
    body: JSON.stringify(body ?? {}),
    headers,
  });
}

/* ---------------------------------------------------------------- */
/* Sealing (with edge-key recovery on 403)                          */
/* ---------------------------------------------------------------- */

/**
 * Seal one event into the WORM chain. Browser capture normally needs no
 * key; on 403 the edge key is revealed via settings and the request is
 * retried exactly once with it.
 */
export async function sealEvent(body: IngestBody): Promise<IngestResponse> {
  try {
    return await postJson<IngestResponse>("/api/edge/ingest", body);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      const revealed = await postJson<{ edge_key: string }>(
        "/api/estate/settings",
        { action: "reveal" }
      );
      if (typeof revealed.edge_key !== "string" || revealed.edge_key === "") {
        throw err;
      }
      return postJson<IngestResponse>("/api/edge/ingest", body, {
        "x-edge-key": revealed.edge_key,
      });
    }
    throw err;
  }
}

/* ---------------------------------------------------------------- */
/* Time formatting (Africa/Johannesburg)                            */
/* ---------------------------------------------------------------- */

export function zaTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString("en-ZA", {
      timeZone: "Africa/Johannesburg",
      hour12: false,
    });
  } catch {
    return d.toISOString();
  }
}

/* ---------------------------------------------------------------- */
/* Value + chip formatting                                          */
/* ---------------------------------------------------------------- */

function asNumber(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

/** VALUE column formatting per event kind ("74.2 dB", "lat, lon", …). */
export function formatEventValue(event: EdgeEvent): string {
  const p = event.payload ?? {};
  switch (event.kind) {
    case "acoustic.db": {
      const v = asNumber(p.value);
      return v === null ? "—" : `${v} dB`;
    }
    case "flow.lpm": {
      const v = asNumber(p.value);
      return v === null ? "—" : `${v} lpm`;
    }
    case "vibration.hz": {
      const v = asNumber(p.value);
      return v === null ? "—" : `${v} hz`;
    }
    case "device.gps": {
      const lat = asNumber(p.lat);
      const lon = asNumber(p.lon);
      return lat === null || lon === null ? "—" : `${lat}, ${lon}`;
    }
    case "operator.note": {
      const note = typeof p.note === "string" ? p.note : "";
      return note ? truncate(note.replace(/\s+/g, " ").trim(), 44) : "—";
    }
    default: {
      try {
        return truncate(JSON.stringify(p), 44);
      } catch {
        return "—";
      }
    }
  }
}

export function shortHash(hash: string | null | undefined, n = 10): string {
  if (!hash) return "—";
  return hash.length > n ? `${hash.slice(0, n)}…` : hash;
}

export function sourceChipClass(source: string): string {
  switch (source) {
    case "hardware-attested":
      return "vvu-chip vvu-chip-lime";
    case "operator-entered":
      return "vvu-chip vvu-chip-cyan";
    case "operator-extracted-note":
      return "vvu-chip vvu-chip-amber";
    default:
      return "vvu-chip";
  }
}

export function verdictChipClass(verdict: string): string {
  switch (verdict) {
    case "SUPPORTED":
      return "vvu-chip vvu-chip-lime";
    case "PARTIAL":
      return "vvu-chip vvu-chip-amber";
    case "UNSUPPORTED":
      return "vvu-chip vvu-chip-red";
    default:
      return "vvu-chip";
  }
}

export function severityChipClass(severity: string): string {
  const s = severity.toLowerCase();
  if (s === "high") return "vvu-chip vvu-chip-red";
  if (s === "medium") return "vvu-chip vvu-chip-amber";
  return "vvu-chip";
}

export function integrityChipClass(integrity: ChainIntegrity): string {
  switch (integrity) {
    case "VERIFIED_UNBROKEN":
      return "vvu-chip vvu-chip-lime";
    case "TAMPER_DETECTED":
      return "vvu-chip vvu-chip-red";
    case "EMPTY":
      return "vvu-chip";
    default:
      return "vvu-chip vvu-chip-amber";
  }
}

export function integrityLabel(integrity: ChainIntegrity): string {
  return integrity === "EMPTY" ? "AWAITING GENESIS" : integrity;
}

/** Review confidence may arrive as 0..1 or 0..100 — normalize to 0..100. */
export function confidencePct(confidence: number): number {
  const v = Number.isFinite(confidence) ? confidence : 0;
  return Math.round(v <= 1 ? v * 100 : v);
}

/** evaluated_seqs may be a seq array (contract) or a count number (live engine). */
export function evaluatedCount(review: ReviewRecord): number {
  const v = review.evaluated_seqs;
  if (Array.isArray(v)) return v.length;
  return Number.isFinite(v) ? v : 0;
}

/** Candidate node id — contract snake_case or live camelCase. */
export function candidateNode(c: ExtractedCandidate): string {
  const n = c.node_id ?? c.nodeId;
  return typeof n === "string" ? n.trim() : "";
}

/** Candidate sampled_at — contract snake_case or live camelCase. */
export function candidateSampledAt(c: ExtractedCandidate): string | null {
  const s = c.sampled_at ?? c.sampledAt;
  return typeof s === "string" && s !== "" ? s : null;
}
