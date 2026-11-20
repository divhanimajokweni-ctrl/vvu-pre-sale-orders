// ============================================================================
// KARIEGA · server-side helpers — engine proxying + chain file access
// (Server only. The engine API at :3012 is never called from the browser;
//  the frontend goes through these Next.js routes.)
// ============================================================================

import * as path from 'node:path'
import * as fs from 'node:fs'
import { NextResponse } from 'next/server'

export const ENGINE_API = 'http://localhost:3012'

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

/** The chain lives at db/chain.json — a local file (local-first doctrine). */
export function chainDir(): string {
  return path.join(process.cwd(), 'db')
}

export function readChainFile(): { genesis: string; entries: unknown[] } | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(chainDir(), 'chain.json'), 'utf8'))
  } catch {
    return null
  }
}

export function readIdentityFile(): { publicKey: string; createdAt: string } | null {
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
