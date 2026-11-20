// ============================================================================
// OUTREACH · server-only business development pipeline engine
//
// Constitution discipline (mirrors hydro/engine.ts):
//   · WORM: every state change appends a hash-chained OutreachAction row.
//     sourceHash = sha256(canonicalJson(payload)); genesis sha256('outreach-genesis').
//     chainHash  = sha256(prev.chainHash + sourceHash).
//   · No DELETE anywhere — contacts are RETIRED (stage=RETIRED), never deleted.
//   · Raw SQL via db.$queryRaw/$executeRaw (dev Prisma client may be stale).
//   · This data is REAL (field-researched contacts) — no simulation.
//   · AI drafts via z-ai-web-dev-sdk, server-side only; honest fallback to a
//     deterministic template on ANY failure (no fabricated claims either way).
// ============================================================================

import { createHash, randomBytes } from 'node:crypto'
import ZAI from 'z-ai-web-dev-sdk'
import { db } from '@/lib/db'
import { BUYER_NOTES, seedContactsIfEmpty } from './seed'

const GENESIS_HASH = sha256('outreach-genesis')

export type OutreachStage = 'NEW' | 'DRAFTED' | 'TOUCHED' | 'ENGAGED' | 'RETIRED'
const VALID_STAGES: OutreachStage[] = ['NEW', 'DRAFTED', 'TOUCHED', 'ENGAGED', 'RETIRED']

export type TouchChannel = 'EMAIL' | 'WHATSAPP' | 'LINKEDIN'
const VALID_CHANNELS: TouchChannel[] = ['EMAIL', 'WHATSAPP', 'LINKEDIN']

// ── Helpers ──────────────────────────────────────────────────────────────────

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex')
}

/** Canonical JSON: sorted keys, no whitespace (RFC 8785-flavoured). */
function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  const keys = Object.keys(v as Record<string, unknown>).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(',')}}`
}

// ── Row shapes ───────────────────────────────────────────────────────────────

export interface ContactRow {
  id: string
  company: string
  name: string
  title: string
  email: string | null
  emailConfidence: string
  region: string
  stage: string
  lastTouchAt: string | null
  sourceHash: string
  chainHash: string
  notes: string
  createdAt: string
  updatedAt: string
}

export interface ActionRow {
  id: string
  contactId: string
  type: string
  payload: string
  sourceHash: string
  chainHash: string
  actedAt: string
}

// ── State snapshot ───────────────────────────────────────────────────────────

export interface OutreachSnapshot {
  contacts: ContactRow[]
  stages: Record<OutreachStage, number>
  chainHead: string | null
  aiAvailable: boolean
  actions: ActionRow[]
}

async function chainHeadHash(): Promise<string | null> {
  const rows = await db.$queryRaw<{ chainHash: string }[]>`
    SELECT chainHash FROM OutreachAction ORDER BY actedAt DESC, rowid DESC LIMIT 1`
  return rows[0]?.chainHash ?? null
}

export async function getOutreachState(): Promise<OutreachSnapshot> {
  await seedContactsIfEmpty()
  const [contacts, actions, head] = await Promise.all([
    db.$queryRaw<ContactRow[]>`SELECT * FROM OutreachContact ORDER BY company ASC, name ASC`,
    db.$queryRaw<ActionRow[]>`SELECT * FROM OutreachAction ORDER BY actedAt DESC, rowid DESC LIMIT 10`,
    chainHeadHash(),
  ])
  const stages: Record<OutreachStage, number> = { NEW: 0, DRAFTED: 0, TOUCHED: 0, ENGAGED: 0, RETIRED: 0 }
  for (const c of contacts) {
    if ((c.stage as OutreachStage) in stages) stages[c.stage as OutreachStage]++
  }
  return { contacts, stages, chainHead: head, aiAvailable: true, actions }
}

// ── WORM append ──────────────────────────────────────────────────────────────

export async function appendAction(
  contactId: string,
  type: string,
  payload: Record<string, unknown>,
): Promise<ActionRow> {
  const evidence = { contactId, type, ts: Date.now(), ...payload }
  const sourceHash = sha256(canonicalJson(evidence))
  const prevHash = await chainHeadHash()
  const chainHash = sha256((prevHash ?? GENESIS_HASH) + sourceHash)
  const id = randomBytes(12).toString('hex')
  const actedAt = new Date().toISOString()
  await db.$executeRaw`INSERT INTO OutreachAction (id, contactId, type, payload, sourceHash, chainHash, actedAt)
    VALUES (${id}, ${contactId}, ${type}, ${JSON.stringify(payload)}, ${sourceHash}, ${chainHash}, ${actedAt})`
  // Mirror the chain position onto the contact (update only — never delete).
  await db.$executeRaw`UPDATE OutreachContact
    SET sourceHash = ${sourceHash}, chainHash = ${chainHash}, updatedAt = ${actedAt}
    WHERE id = ${contactId}`
  return { id, contactId, type, payload: JSON.stringify(payload), sourceHash, chainHash, actedAt }
}

// ── Stage transitions ────────────────────────────────────────────────────────

export async function setStage(contactId: string, stage: string): Promise<ActionRow> {
  if (!VALID_STAGES.includes(stage as OutreachStage)) {
    throw new Error(`invalid stage "${stage}" — expected one of ${VALID_STAGES.join('|')}`)
  }
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM OutreachContact WHERE id = ${contactId}`
  if (rows.length === 0) throw new Error('contact not found')
  const action = await appendAction(contactId, stage === 'RETIRED' ? 'RETIRE' : 'STAGE_CHANGE', { stage })
  await db.$executeRaw`UPDATE OutreachContact SET stage = ${stage}, updatedAt = ${new Date().toISOString()} WHERE id = ${contactId}`
  return action
}

// ── AI draft ─────────────────────────────────────────────────────────────────

export interface DraftResult {
  draft: string
  aiGenerated: boolean
  source: 'z-ai' | 'template'
}

function templateDraft(name: string, why: string, touch: string): string {
  const first = name.split(' ')[0] ?? name
  return [
    `Dear ${first},`,
    `We build the Kariega Command Center — industrial asset monitoring from Gqeberha/Kariega: fail-closed telemetry on a WORM hash-chained ledger, Bayesian leak detection at the edge, and a YOLO vision pipeline for plant and mine operations.`,
    `Given your focus on ${why.toLowerCase()} a sensible first step would be: ${touch.toLowerCase()} Would a short call suit you?`,
  ].join('\n')
}

export async function generateDraft(contactId: string): Promise<DraftResult> {
  const rows = await db.$queryRaw<ContactRow[]>`SELECT * FROM OutreachContact WHERE id = ${contactId}`
  if (rows.length === 0) throw new Error('contact not found')
  const contact = rows[0]
  const notes = BUYER_NOTES[contact.company] ?? { why: 'industrial operations', touch: 'a short introductory call' }

  let draft = ''
  let aiGenerated = false
  try {
    const zai = await Promise.race([
      ZAI.create(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('ZAI init timeout')), 12_000)),
    ])
    const completion = await Promise.race([
      zai.chat.completions.create({
        messages: [
          {
            role: 'assistant',
            content:
              'You write concise, honest South African business development emails. Never fabricate claims or numbers. Plain text only, no subject line, no markdown, no greetings beyond the salutation.',
          },
          {
            role: 'user',
            content:
              `Write a 3-line first-touch email (under 90 words total) to ${contact.name}, ${contact.title} at ${contact.company} (South Africa).\n` +
              `Why they matter: ${notes.why}\nRecommended first touch: ${notes.touch}\n` +
              `Product: VVU / Kariega Command Center — industrial asset monitoring, MLOps command & control, and fail-closed WORM telemetry, built in the Kariega/Gqeberha region of the Eastern Cape.\n` +
              `You may ONLY cite these real capabilities: WORM hash-chained evidence ledger, Bayesian leak detection, YOLO computer-vision pipeline. No invented metrics, customers, or case studies.\n` +
              `Professional South African business English. Start with "Dear ${contact.name.split(' ')[0]}," and end with a simple call-to-action.`,
          },
        ],
        thinking: { type: 'disabled' },
      }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('ZAI completion timeout')), 12_000)),
    ])
    const content = completion.choices[0]?.message?.content?.trim()
    if (content && content.length > 20) {
      draft = content
      aiGenerated = true
    }
  } catch {
    // fall through to deterministic template
  }

  if (!aiGenerated) {
    draft = templateDraft(contact.name, notes.why, notes.touch)
  }

  // The draft ALWAYS appends a DRAFT action to the chain (WORM).
  await appendAction(contactId, 'DRAFT', { draft, aiGenerated, source: aiGenerated ? 'z-ai' : 'template' })
  // NEW → DRAFTED on first draft (never regress ENGAGED/RETIRED).
  const fresh = await db.$queryRaw<{ stage: string }[]>`SELECT stage FROM OutreachContact WHERE id = ${contactId}`
  if (fresh[0]?.stage === 'NEW') {
    await db.$executeRaw`UPDATE OutreachContact SET stage = 'DRAFTED', updatedAt = ${new Date().toISOString()} WHERE id = ${contactId}`
  }
  return { draft, aiGenerated, source: aiGenerated ? 'z-ai' : 'template' }
}

// ── Touch logging ────────────────────────────────────────────────────────────

export async function recordTouch(contactId: string, channel: string): Promise<ActionRow> {
  if (!VALID_CHANNELS.includes(channel as TouchChannel)) {
    throw new Error(`invalid channel "${channel}" — expected one of ${VALID_CHANNELS.join('|')}`)
  }
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM OutreachContact WHERE id = ${contactId}`
  if (rows.length === 0) throw new Error('contact not found')
  const action = await appendAction(contactId, 'TOUCH', { channel })
  // Honest manual ops logging — we do NOT auto-send email. Stage → TOUCHED.
  await db.$executeRaw`UPDATE OutreachContact
    SET stage = 'TOUCHED', lastTouchAt = ${new Date().toISOString()}, updatedAt = ${new Date().toISOString()}
    WHERE id = ${contactId}`
  return action
}
