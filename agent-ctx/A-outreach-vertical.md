# Task A — Outreach vertical (business development pipeline)

## Files created / modified (all within ownership)
- `prisma/schema.prisma` — appended `OutreachContact` + `OutreachAction` (WORM, append-only); `bun run db:push` run.
- `src/lib/outreach/seed.ts` — 13 real SA industrial contacts embedded (from users.json), `BUYER_NOTES` per company (from outreach_table.md), `seedContactsIfEmpty()` via raw SQL.
- `src/lib/outreach/engine.ts` — `getOutreachState()`, `appendAction()` (sha256 canonical-JSON sourceHash, chainHash = sha256(prev+source), genesis sha256('outreach-genesis'), raw SQL), `setStage()`, `generateDraft()` (z-ai-web-dev-sdk `ZAI.create()` → `zai.chat.completions.create({messages, thinking:{type:'disabled'}})`, 12s timeout via Promise.race, deterministic template fallback, ALWAYS appends DRAFT action), `recordTouch()`.
- API routes: `src/app/api/outreach/{state,contact,draft,touch}/route.ts` — force-dynamic, `ok({ok:true,data})` / `fail()` from `@/lib/kariega/server`.
- `src/components/kariega/outreach-view.tsx` — hydro-view visual language (k-panel, var(--k-*), mono, SectionTitle/StateChip), REAL DATA chip (no SimBadge), stage funnel header, contact table (max-h-96 custom-scrollbar, selectable rows), detail panel w/ buyer notes + AI draft (honest z-ai vs TEMPLATE FALLBACK chip) + manual touch channel selector + stage buttons, action ledger tail (last 10, aria-live), 5s polling.
- Wiring: `types.ts` (+ 'outreach' in CommandCenterView), `command-center.ts` (ROLE_VIEWS: Class A + Class B only, NOT Operator), `console.tsx` (NAV_COMMAND entry w/ Target icon + `<OutreachView />` render), `command-palette.tsx` (COMMAND CENTER group entry).

## Verification
- `bun run lint` — clean.
- dev.log — GET/POST outreach routes all 200, no compile errors.
- curl: state seeds 13 contacts (all NEW); POST draft → **aiGenerated: true, source: z-ai** (real AI draft, 3-line, honest capabilities only); POST touch (EMAIL) → stage TOUCHED, lastTouchAt set, chainHead = 3912ac06… matches contact chainHash; actions tail shows DRAFT (a57dbd48…) → TOUCH (3912ac06…) hash-chained.
- RBAC: Operator does NOT see outreach (financial/business data hidden per Constitution).
- No DELETE anywhere; RETIRE only.

## Notes for other agents
- Response envelope is `{ ok: true, data: ... }` (mirrors hydro routes).
- `BUYER_NOTES` exported from `src/lib/outreach/seed.ts` — client view mirrors a copy for rendering only.
