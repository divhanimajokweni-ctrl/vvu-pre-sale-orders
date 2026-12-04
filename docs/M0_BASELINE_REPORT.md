# M0 — Repository Stabilization: Acceptance Report

**Date:** 2026-11-30 (SAST)
**Programme:** VVU × Isuzu Kariega Command Center — controlled engineering programme
**Baseline artifact:** `Final Kariega.zip` (preserved starting baseline, 3.26 MB / 440 files)

## Audit finding addressed

> "We cannot use a successful deployment as proof of a successful build if TypeScript errors are deliberately ignored."

`next.config.ts` contained `typescript: { ignoreBuildErrors: true }` and the repository had **37 lines (30 errors) of live TypeScript failures** across 14 files.

## Corrective actions taken

| # | Change | File | Nature |
|---|---|---|---|
| 1 | **Removed `ignoreBuildErrors: true`** | `next.config.ts` | The escape hatch is gone. Build failures are now build failures. |
| 2 | Bumped `target` ES2017 → ES2020 | `tsconfig.json` | Enables the `s` regex flag used by the SafeSpace data-URL parser (correct code, stale target). |
| 3 | Excluded `mini-services/` and `skills/` from the Next.js tsconfig | `tsconfig.json` | These are independent Bun projects / vendored SDK scripts with their own runtimes (`Bun`, `import.meta.dir` globals). They must get their own tsconfigs with bun-types — see Known Limitations. |
| 4 | **Fixed a real runtime bug**: `PIPELINE.EVENT_BATCH_SIZE` (undefined) → `WINDOWS.EVENT_BATCH_SIZE` | `mini-services/kariega-engine/lib/events.ts`, `src/components/kariega/events-view.tsx` | `batch.length >= undefined` is always `false` — **the CV event-stream Merkle batching never fired**. The type error was masking a silent integrity-marker outage. |
| 5 | Fixed SDK contract violation: `images: [{url}]` → `image: string` | `skills/image-edit/scripts/image-edit.ts` | The declared `CreateImageEditBody` takes a single `image` field; the previous call would have sent an ignored field and failed at runtime. |
| 6 | `KariegaStore` exported; widgets typed explicitly instead of `ReturnType<typeof useKariega>` (resolved to `unknown`) | `src/store/kariega.ts`, `command-center-view.tsx` | Restores full type coverage of the engine slice in the widget grid. |
| 7 | Added missing `chain` key to `VIEW_META` | `command-palette.tsx` | Record over the `CommandCenterView` union was incomplete. |
| 8 | Resolved duplicate identifier `CommandCenterView` (component vs type) | `console.tsx` | Component aliased `CommandCenterViewEl`. |
| 9 | `ColumnVisibilityState` → `VisibilityState` | `operational-grid.tsx` | Correct tanstack-table v8 type name. |
| 10 | `business?.worm?.…` fallbacks removed | `perry-agent-chat.tsx`, `planetary-twin-view.tsx` | `worm` exists on `BootReport`, not `BusinessState` — the fallback chain was masking a type lie. |
| 11 | Null-guards: `mount` in pointer handler, `fusedScore` in decision ternary | `perry-face.tsx`, `src/lib/hydro/engine.ts` | Strict-mode correctness; semantics unchanged (guarded branches unreachable in the null case). |

## Acceptance criteria — results

| Criterion | Result |
|---|---|
| Clean dependency installation | PASS — existing `node_modules`, no changes required |
| Clean typecheck (`bunx tsc --noEmit`) | **PASS — exit 0, zero errors** (was 30 errors / 37 lines) |
| Clean lint (`bun run lint`) | **PASS — exit 0** |
| Database schema validates (`bunx prisma validate`) | **PASS — "The schema at prisma/schema.prisma is valid"** |
| Existing functionality remains accessible | PASS — dev server serving `/` with HTTP 200 post-changes; internal sync loop healthy |
| Build no longer ignores type errors | PASS — `ignoreBuildErrors` removed from `next.config.ts` |
| Baseline commit preserved | Prior history intact; this M0 state committed as the new baseline |

## Known limitations (honest statement)

1. **`mini-services/` has no type coverage yet.** Excluding them from the Next tsconfig made the app's typecheck honest, but the services themselves (kariega-engine, comms-bridge, kariega-ingestion, life-twin) currently have no `tsconfig.json` or `bun-types`. Each must get its own before M1. The one genuine bug found in them (item 4) was fixed by hand, not by coverage.
2. **No production build run in this environment** (`bun run build` is not run in the cloud sandbox per environment constraints — the 4 GB RAM limit kills the compiler). Typecheck + lint + dev-server verification stand in for it here; the first integration-environment build must record its result before M1 exit.
3. Runtime verification was API-level (`GET /` 200, engine sync loop posting). Full browser interaction re-verification pending; on-viewport checks deferred to the next session to avoid the known browser-load OOM window.

## What this establishes

The repo now fails loudly instead of succeeding quietly. From this commit forward:

- A passing build means the types actually check.
- Type errors cannot mask runtime integrity bugs (as one did — item 4).
- M1 (Root Authority: real RFC 6238 TOTP, server-enforced RBAC, engine-endpoint authentication) starts from a baseline where regression is detectable.
