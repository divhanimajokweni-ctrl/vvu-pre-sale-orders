/**
 * VVU ESTATE — COMMAND workspace API helpers (client-side fetch wrappers).
 *
 * Every endpoint may 404 or hang briefly while the backend deploys in
 * parallel; all helpers fail soft (null / ok:false) so workspaces degrade
 * to OFFLINE states instead of crashing.
 */

export type JsonRecord = Record<string, unknown>;

/** GET JSON with graceful failure. Returns null on any error / non-OK. */
export async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export interface PatchResult {
  ok: boolean;
  status: number;
  data: JsonRecord | null;
  error: string | null;
}

function extractError(data: JsonRecord | null, status: number): string {
  if (data) {
    for (const key of ["error", "reason", "message", "detail"]) {
      const v = data[key];
      if (typeof v === "string" && v.length > 0) return v;
    }
  }
  return status === 0 ? "NETWORK ERROR" : `HTTP ${status}`;
}

/** PATCH JSON to the workflow endpoint. Never throws. */
export async function patchWorkflow(body: JsonRecord): Promise<PatchResult> {
  try {
    const res = await fetch("/api/evidence/workflow", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    let data: JsonRecord | null = null;
    try {
      const parsed: unknown = await res.json();
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        data = parsed as JsonRecord;
      }
    } catch {
      data = null;
    }
    if (!res.ok) {
      return { ok: false, status: res.status, data, error: extractError(data, res.status) };
    }
    return { ok: true, status: res.status, data, error: null };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: e instanceof Error ? e.message.toUpperCase() : "NETWORK ERROR",
    };
  }
}
