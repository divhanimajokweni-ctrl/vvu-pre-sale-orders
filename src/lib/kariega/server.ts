// ============================================================================
// KARIEGA · server-side helpers — engine proxying + chain file access
// (Server only. The engine API at :3012 is never called from the browser;
//  the frontend goes through these Next.js routes.)
// ============================================================================

import * as path from 'node:path'
import * as fs from 'node:fs'
import { NextResponse } from 'next/server'
import { readChainJsonl, readTailJson, readVerifyStatus, chainJsonlPath, legacyChainJsonPath, type TailFile, type VerifyStatusFile } from './chain'

/**
 * Kariega engine API base.
 *
 * Configurable via KARIEGA_ENGINE_API so deployments can point at a remote
 * engine host. Defaults to the loopback (http://localhost:3012) — never a
 * private LAN address — so the engine is reachable when co-located with the
 * Next.js app, and fail-closed (engineFetch returns null) when it is not.
 */
export const ENGINE_API =
  process.env.KARIEGA_ENGINE_API || 'http://localhost:3012'

/** Server-side proxy to the engine. Returns null when the engine is unreachable. */
export async function engineFetch<T>(pathname: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(`${ENGINE_API}${pathname}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    })
    return (await res.json()) as T
  } catch {
    return null
  }
}

/** The chain lives at db/chain.jsonl (append-only JSONL) + db/tail.json (fast index) — local-first. */
export function chainDir(): string {
  return path.join(process.cwd(), 'db')
}

/** FAST boot path: read tail.json (120 bytes — last seq + head + count). O(1).
 *  The chain's integrity is assumed from the last verification (see readVerifyStatusFile);
 *  boot does NOT re-hash 60k+ entries. */
export function readChainTail(): TailFile | null {
  return readTailJson(chainDir())
}

/** The cached full-verify result (written by verifyChainFiles / /api/chain/verify).
 *  Boot reports "last verified N ago" from this. */
export function readVerifyStatusFile(): VerifyStatusFile | null {
  return readVerifyStatus(chainDir())
}

/** Full chain read (O(n) — for export / business-state when entries are needed).
 *  Reads chain.jsonl into { genesis, entries }. Falls back to legacy chain.json
 *  if the JSONL hasn't been migrated yet (the engine's open() migrates on boot). */
export function readChainFile(): { genesis: string; entries: unknown[] } | null {
  try {
    if (fs.existsSync(chainJsonlPath(chainDir()))) {
      return readChainJsonl(chainDir()) as { genesis: string; entries: unknown[] }
    }
    // legacy fallback (pre-migration)
    if (fs.existsSync(legacyChainJsonPath(chainDir()))) {
      return JSON.parse(fs.readFileSync(legacyChainJsonPath(chainDir()), 'utf8')) as { genesis: string; entries: unknown[] }
    }
    return null
  } catch {
    return null
  }
}

export function readIdentityFile(): { publicKey: string; pqPublicKey?: string; pqAlgo?: string; createdAt: string } | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(chainDir(), 'identity.json'), 'utf8'))
  } catch {
    return null
  }
}

export function ok(body: unknown) {
  return NextResponse.json(body)
}

export function fail(message: string, status = 502) {
  return NextResponse.json({ ok: false, error: message }, { status })
}
