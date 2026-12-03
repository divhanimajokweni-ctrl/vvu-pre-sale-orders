# SPEC — VVU · IVE Dashboard (quick reference)

> **One-line:** Next.js 16 + Prisma + SQLite SPA that operationalises five formal theorems as an evidence → verification → authorization pipeline. The dashboard is the IVE; the pure-TS library is the EIS.

---

## 1. Data flow diagram

```
┌─────────────┐   POST /api/claims       ┌──────────────────┐
│  User       │ ───────────────────────▶ │ Claim            │  state=UNTESTED
│  (page.tsx) │                         │  claimType       │  safetyCritical
└─────┬───────┘                         │  intendedAction  │
      │                                 └────────┬─────────┘
      │ POST /api/evidence {claimId, seed}
      ▼                                          │
┌──────────────────────┐                        │
│ queryEvidenceMesh()  │ ── 4 MeshResults ──▶   │  (Evidence rows: source, content, weight, embedding R²⁰, state=OBSERVED)
│ you.com/brave/       │                        │
│ firecrawl/watchdog   │                        ▼
└──────────────────────┘                 ┌──────────────────┐
                                         │ POST /api/verify │  computeClaimState() — Theorem 4 Step 2+3
                                         │  state(c) =     │  aggregate by latticeSup, cap by claim-type
                                         │  max{state(e)}  │
                                         └────────┬─────────┘
                                                  │
                                                  ▼
                                         ┌──────────────────┐
                                         │ POST /api/n-ind │  computeParticipationRatio() — Theorem 2
                                         │  N_ind = (Σλ)²/Σλ²│  RBF Gram + Jacobi + median-heuristic γ
                                         └────────┬─────────┘
                                                  │
                                                  ▼
                                         ┌──────────────────────┐
                                         │ POST /api/heat-kernel│  heatKernelDiffusion() — Theorem 3
                                         │  u_t = -κLu (L=D-A)  │  cycle (N=128) | evidence (complete graph)
                                         └────────┬─────────────┘
                                                  │
                                                  ▼
                                         ┌──────────────────────┐
                                         │ POST /api/authorize   │  evaluateAuthorization() — Theorems 1, 4, 5
                                         │  A = C ∧ E ∧ I ∧ S ∧ R│  C: state≥SUPPORTED; E: ≥2 src or ≥3 items;
                                         │                       │  I: N_ind ≥ (safetyCritical?2:1)−0.3;
                                         │                       │  S+R: only required if safetyCritical
                                         └────────┬─────────────┘
                                                  │
                                                  ▼
                                         ┌──────────────────────┐
                                         │ CircuitBreaker        │  shouldTripBreaker() — Theorem 5
                                         │  evidence_lost |     │  fail-closed; revokes all authorization
                                         │  verification_failed │  until reverification
                                         │  safety_violation    │
                                         │  integrity_breach    │
                                         │  stale_evidence      │
                                         └──────────────────────┘

GET /api/state → full snapshot (claims with nested evidence + last 5 auths + last 5 breaker events + last 3 NInd records + summary)
```

## 2. Panel map

| Tab | Panel | What it shows |
|---|---|---|
| Pipeline | EvidenceMeshPanel | 4-card grid (you.com/brave/firecrawl/watchdog), weight bars, ⚠ N_ind warning |
| Pipeline | AuthorizationPanel | 5 conjunct cells (C/E/I/S/R), verdict box (A=TRUE/FALSE), 4 action buttons |
| Pipeline | ParticipationRatioPanel | N_ind + Sources + γ cards; top-12 eigenvalue bar chart |
| Pipeline | CircuitBreakerPanel | TRIPPED/CLOSED verdict, reason label, safety-critical + events count |
| Lattice | StateLattice | 9-state badge chain with tooltips (PROVEN≥VERIFIED≥SUPPORTED≥OBSERVED≥INCONCLUSIVE, ⊥ FALSIFIED) |
| Lattice | Evidence Contribution list | per-evidence source + content + StateBadge |
| Lattice | Authorization History list | last 10 auth records with C/E/I/S/R matrix + A=TRUE/FALSE |
| Diffusion | HeatKernelPanel (evidence) | L2 retention, high-freq, κ/N, SVG polyline trace for the claim's evidence graph |
| Diffusion | HeatKernelPanel (cycle) | Same, N=128 cycle-graph demo (signature retention@25=0.904) |
| Raw | <pre> JSON | full selected claim as JSON |

Plus the persistent chrome: Header (Seed/New/Refresh + 3 banners), Summary strip (6 cards), Claim list (aside), Footer (5 theorems), CreateClaimModal.

## 3. EIS module list (`src/lib/eis/`)

| Module | Exports | Theorem |
|---|---|---|
| `types.ts` | `VerificationState`, `ClaimType`, `EvidenceSource`, `AuthorizationConjuncts`, `AuthorizationResult`, `ParticipationRatioResult`, `HeatKernelResult`, `HeatKernelStep`, `CircuitBreakerReason`, `CircuitBreakerEvent`, `ClaimWithRelations`, `EvidenceItem`, `AuthorizationRecord`, `CircuitBreakerRecord`, `NIndRecord`; `STATE_RANK`, `AUTH_THRESHOLD="SUPPORTED"`, `CLAIM_TYPE_RANK`, `EVIDENCE_SOURCES` | 1, 4 |
| `state-lattice.ts` | `compareStates`, `stateAtLeast`, `latticeSup`, `computeClaimState`, `latticeDescription`, `statesInOrder`, `stateColor` | 4 |
| `participation-ratio.ts` | `medianHeuristicGamma`, `rbfGramMatrix`, `symmetricEigenvalues` (Jacobi), `computeParticipationRatio`, `synthesizeEmbedding` (Mulberry32 + FNV-1a) | 2 |
| `heat-kernel.ts` | `cycleGraphLaplacian`, `completeGraphLaplacian`, `heatKernelDiffusion` (explicit Euler + CFL), `gaussianInitialCondition`, `smoothEvidenceWeights` (+ private `symmetricEigenvalues`) | 3 |
| `authorization.ts` | `AuthorizationInput`, `evaluateAuthorization`, `recomputeClaimState` | 1, 4, 5 |
| `circuit-breaker.ts` | `shouldTripBreaker`, `isTripped`, `describeBreakerReason` | 5 |
| `evidence-mesh.ts` | `MeshQuery`, `MeshResult`, `SOURCE_DESCRIPTIONS`, `queryEvidenceMesh`, `evidenceToNodes`, `distinctSources` | 4 §4 |
| `index.ts` | barrel re-export of all the above | — |

## 4. API table

| Method + Path | Body / Query | Returns | EIS calls |
|---|---|---|---|
| GET /api | — | `{ message: "Hello, world!" }` | — |
| GET /api/state | — | `{ claims, summary: { totalClaims, authorizedClaims, breakerTripped, totalEvidence, stateCounts, evidenceBound, authorizationFormula, failClosed } }` | types casts |
| POST /api/seed | — | `{ seeded, count, items }` (idempotent wipe of 6 tables; 3 demo claims) | queryEvidenceMesh, computeClaimState, computeParticipationRatio, evaluateAuthorization |
| GET /api/claims | — | `{ claims }` (full nested) | — |
| POST /api/claims | `{ title, description?, claimType?, intendedAction?, safetyCritical? }` | `{ claim }` (state=UNTESTED) | — |
| GET /api/claims/[id] | path `id` | `{ claim }` or 404 | — |
| PATCH /api/claims/[id] | `{ state?, safetyCritical?, intendedAction?, claimType? }` (any subset) | `{ claim }` | — |
| DELETE /api/claims/[id] | path `id` | `{ ok: true }` (cascade) | — |
| POST /api/evidence | `{ claimId, source?, content?, weight?, state?, seed? }` (single if source, full Mesh else) | `{ evidence: item \| item[] }` | queryEvidenceMesh or synthesizeEmbedding |
| GET /api/evidence?claimId=… | query `claimId` | `{ evidence }` (asc) | — |
| POST /api/verify | `{ claimId }` | `{ trace: { previousState, newState, evidenceStates, claimType, appliedCap, latticeOrder, rule } }` | computeClaimState, statesInOrder |
| POST /api/n-ind | `{ claimId, gamma? }` | `{ nInd, numEvidence, numSources, gamma, eigenvalues, id, claimId, createdAt }` | computeParticipationRatio |
| GET /api/n-ind?claimId=… | query `claimId` | `{ records }` (desc) | — |
| POST /api/heat-kernel | `{ topology="cycle", kappa=0.25, steps=50, n=128 }` OR `{ topology="evidence", claimId, kappa, steps }` | `{ topology, n, kappa, steps, finalL2Norm, finalHighFreqEnergy, retention, trace, signature }` (cycle signature: expectedRetentionAt25=0.904) | cycleGraphLaplacian+gaussianInitialCondition+heatKernelDiffusion OR completeGraphLaplacian+heatKernelDiffusion |
| POST /api/authorize | `{ claimId, safetyOverride=false, reviewSignedOff=false }` | `{ ...AuthorizationResult, id, claimId, claimState, nInd, createdAt }` | recomputeClaimState, computeParticipationRatio (inline if needed), evaluateAuthorization |

All routes: `export const dynamic = "force-dynamic"`. Embedding/eigenvalues stored as JSON strings in SQLite, parsed on read.

## 5. DB models (Prisma + SQLite)

`Claim` (id, title, description, claimType, state, intendedAction, safetyCritical, createdAt, updatedAt) ← `Evidence`, `Authorization`, `CircuitBreaker`, `NIndComputation` (all `onDelete: Cascade`) + `HeatKernelStep` (no FK, plain claimId). Indexes on `[state]`, `[claimType]`, `[claimId]` (×4), `[source]`, `[authorized]`, `[triggered]`. Singleton client via `globalThis`.

## 6. State palette (OKLCH shadcn "neutral" + Tailwind state colors)

- Light: `--background oklch(1 0 0)`, `--foreground oklch(0.145 0 0)`, `--card oklch(1 0 0)`, `--primary oklch(0.205 0 0)`, `--border oklch(0.922 0 0)`, `--destructive oklch(0.577 0.245 27.325)`, `--chart-1 oklch(0.646 0.222 41.116)` …
- Dark: `--background oklch(0.145 0 0)`, `--card oklch(0.205 0 0)`, `--border oklch(1 0 0/10%)`, `--chart-1 oklch(0.488 0.243 264.376)` …
- State→color (via `stateColor()`): PROVEN=emerald, VERIFIED=green, SUPPORTED=lime, OBSERVED=amber, INCONCLUSIVE=orange, UNVALIDATED=zinc, UNTESTED=slate, STALE=stone, FALSIFIED=red. All as `*-500/10` bg + `*-700 dark:*-300` text + `*-500/30` border + `*-500` dot.
- Fonts: Geist (sans) + Geist Mono (mono), via `next/font/google`.

## 7. Reproduction (8 steps)

1. Next.js 16 + TS + Tailwind 4 + shadcn (new-york/neutral/lucide)
2. Prisma + SQLite + 6-model schema (`bunx prisma db push`)
3. Drop in 8 EIS modules (pure TS, no deps)
4. Drop in 10 API routes (force-dynamic, JSON-(de)serialise embedding/eigenvalues)
5. Drop in 7 IVE panels (consume EIS types + shadcn primitives)
6. Drop in page.tsx (921 lines) + layout.tsx (Geist + Toaster) + globals.css (OKLCH tokens)
7. `bun run dev`, click "Seed demo" → 3 claims → click claim → 4 tabs render
8. (Optional) Caddy `:81 → localhost:3000` per included Caddyfile

## 8. Invariants / gotchas

- No `--vs-*` palette — uses stock shadcn OKLCH + direct Tailwind state colors.
- StateLattice is a badge chain, not an SVG.
- EvidenceMeshPanel is a 4-card grid, not a network graph.
- HeatKernelPanel self-fetches `POST /api/heat-kernel` on mount.
- No dedicated `/api/circuit-breaker` route — `shouldTripBreaker` exists in EIS but the panel only renders persisted events.
- `/api/authorize` recomputes Claim.state + creates NIndComputation inline if missing.
- Seed is idempotent — wipes 6 tables, then inserts 3 demo claims.
- Eigenvalues: `participation-ratio.ts` sorts desc by |λ|; `heat-kernel.ts` sorts asc (Laplacian). Same Jacobi body, duplicated.
- CFL: `dt = 0.5/λ_max`.
- `EvidenceItem.embedding` is R²⁰ (`synthesizeEmbedding` dim=20).

## 9. Skill deliverable paths

- `SKILL.md` — this spec's big sibling (full algorithms, exact code structure, full OKLCH tables, reproduction recipe).
- `SPEC.md` — this file (quick reference).
