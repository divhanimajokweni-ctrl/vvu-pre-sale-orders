# SKILL — VVU · IVE Dashboard (Integrated Verification Environment)

> **Capability:** Reproduce the VVU IVE dashboard — a Next.js 16 + Prisma + SQLite single-page app that operationalises five formal theorems (Evidence Bound, N_ind Participation Ratio, Heat-Kernel Diffusion, State-Lattice Closure, Fail-Closed Circuit Breaker) as a working evidence → verification → authorization pipeline. The dashboard is the IVE (Integrated Verification Environment); the pure-TypeScript library that powers it is the EIS (Epistemic Intelligence Specification).
>
> **When to use:** Build this when you need an inspectable, theorem-anchored verification cockpit where a Claim is collected from the Evidence Mesh (You.com / Brave / Firecrawl / Watchdog), the lattice state is computed, the participation ratio N_ind counts genuinely independent latent sources, the heat kernel diffuses evidence over the provenance graph, and a five-conjunct authorization formula A = C ∧ E ∧ I ∧ S ∧ R decides whether the intended action may proceed — with a fail-closed circuit breaker as the backstop.

---

## 0. The one-paragraph mental model

The IVE dashboard is a **claim-centric verification cockpit**. A user creates a `Claim` (typed: *mathematical* / *semantic* / *empirical* / *operational*; safety-critical flag). The Evidence Mesh synthesises observations from four sources (`you.com`, `brave`, `firecrawl`, `watchdog`), each carrying a weight in [0,1], an embedding in R²⁰, and a lattice state (default `OBSERVED`). The state-lattice engine lifts the claim to `state(c) = max { state(e) : e ∈ E(c) }`, capped by claim-type (`PROVEN` only for mathematical; `VERIFIED` for semantic+mathematical; `SUPPORTED` for empirical; `OBSERVED` for operational). The participation-ratio engine computes `N_ind = (Σλᵢ)² / Σλᵢ²` from the eigenvalues of the RBF Gram matrix `G_ij = exp(−γ ‖φᵢ − φⱼ²)` with median-heuristic γ — this estimates the true number of independent latent sources (multiple sources ≠ independent). The heat-kernel engine diffuses `u_t = −κLu` over the provenance graph and reports L² retention + high-frequency suppression. The authorization engine evaluates the five conjuncts `A = C ∧ E ∧ I ∧ S ∧ R`; if any is false, `A` is false and the action is blocked. The circuit breaker (`shouldTripBreaker`) is fail-closed — loss of evidence / verification / safety / integrity / freshness trips it and revokes all authorization until reverification restores the evidence bound. Every step is persisted via Prisma to SQLite; the SPA polls `/api/state` and re-renders.

---

## 1. The five theorems (the substrate)

The footer of the dashboard names them, and each EIS module + API route annotates which theorem it implements.

| # | Theorem | Statement | Module |
|---|--------|-----------|--------|
| 1 | **System Closure under the Evidence Bound** | `Claim ≤ Evidence ≤ Verification ≤ Authorization ≤ Action` | `types.ts` (banner), `authorization.ts` |
| 2 | **N_ind Participation Ratio** | `N_ind = (Σλᵢ)² / Σλᵢ²` is monotonic non-decreasing in true source count m, with bounded bias | `participation-ratio.ts` |
| 3 | **Heat-Kernel Diffusion** | `u_t = −κLu` (L = D − A) is the correct epistemic diffusion model: low-freq persists, high-freq dies, system converges. The wave equation conserves energy (drift 0) but is inappropriate | `heat-kernel.ts` |
| 4 | **Verification State Lattice** | `state(c) = max { state(e) }` under lattice `PROVEN ≥ VERIFIED ≥ SUPPORTED ≥ OBSERVED ≥ INCONCLUSIVE`, `FALSIFIED` incomparable/terminal; claim-type caps the max achievable state | `state-lattice.ts`, `types.ts` |
| 5 | **Fail-Closed Operation** | Loss of E → loss of V → loss of A → breaker trips; all authorization revoked until reverification | `circuit-breaker.ts` |

---

## 2. The data flow (precise)

```
User creates Claim (POST /api/claims)
   └─ state = UNTESTED, claimType ∈ {mathematical, semantic, empirical, operational}, safetyCritical: bool
        │
        ▼
User ingests evidence (POST /api/evidence { claimId, seed })
   └─ queryEvidenceMesh() synthesises 4 MeshResults (one per source)
        · content from SOURCE_DESCRIPTIONS[source][(seed+idx) % 3]
        · weight = baseWeight + jitter ∈ [0,1]
              you.com=0.65, brave=0.75, firecrawl=0.85, watchdog=0.95 (bases)
              jitter = ((seed*(idx+7)) % 11) / 100
        · embedding = synthesizeEmbedding(source, seed*10+idx, dim=20)
              R²⁰ with per-source center (hashString) + per-evidence jitter (Mulberry32)
        · state = OBSERVED
   └─ Persisted as Evidence rows (embedding JSON-stringified)
        │
        ▼
User runs Verify (POST /api/verify { claimId })
   └─ computeClaimState(claimType, evidence.map(e=>e.state))
        · aggregate = latticeSup over all evidence states (FALSIFIED dominates)
        · cap by claim-type rank:
              mathematical(4) → PROVEN
              semantic(3) → VERIFIED
              empirical(2) → SUPPORTED
              operational(1) → OBSERVED
        · if aggregate exceeds cap → clamp down to cap
   └─ Update Claim.state, return trace { previousState, newState, evidenceStates, claimType, appliedCap, latticeOrder, rule }
        │
        ▼
User computes N_ind (POST /api/n-ind { claimId, gamma? })
   └─ embeddings = evidence.map(e => JSON.parse(e.embedding))
   └─ gamma = gammaOverride ?? medianHeuristicGamma(embeddings)
        · γ = 1 / median({ ‖φᵢ − φⱼ‖² : i < j })
   └─ G = rbfGramMatrix(embeddings, gamma)   // G_ij = exp(-γ ‖φᵢ − φⱼ‖²), diag = 1
   └─ eigenvalues = symmetricEigenvalues(G)   // Jacobi, sorted desc by |λ|
   └─ clamp tiny negatives to 0 (PSD)
   └─ nInd = (Σλ)² / Σλ²; numSources = round(nInd)
   └─ Persist NIndComputation row (eigenvalues JSON-stringified)
        │
        ▼
User runs Heat Kernel (POST /api/heat-kernel { topology, kappa=0.25, steps=50, claimId?, n? })
   └─ topology="cycle": L = cycleGraphLaplacian(n=128), u0 = gaussianInitialCondition(128, 64, σ=5)
        · λₖ = 2 − 2cos(2πk/N) for cycle
   └─ topology="evidence": L = completeGraphLaplacian(evidenceSize), u0 = evidence weights
   └─ heatKernelDiffusion(L, u0, kappa, steps)
        · λ_max = max(|eigenvalues(L)|), dt = 0.5/λ_max (CFL stability)
        · per step: u ← u − κ·dt·L·u  (explicit Euler)
        · record { step, l2Norm, highFreqEnergy=‖Lu‖, nodeValues }
   └─ finalL2Norm, finalHighFreqEnergy (normalised by initial), retention = finalL2/initialL2
   └─ cycle: signature.expectedRetentionAt25 = 0.904, expectedHighFreqRatio = 0.0
        │
        ▼
User runs Authorize (POST /api/authorize { claimId, safetyOverride?, reviewSignedOff? })
   └─ recomputeClaimState() — if state changed, update Claim
   └─ if no recent NIndComputation → compute & persist one inline
   └─ evaluateAuthorization({ claimType, claimState, evidence, nInd, safetyCritical, safetyOverride, reviewSignedOff })
        · C: claimState ≠ FALSIFIED ∧ stateAtLeast(claimState, SUPPORTED)
        · E: evidence.length ≥ 1 ∧ (distinctSources ≥ 2 ∨ evidence.length ≥ 3)
        · I: nInd ≥ (safetyCritical ? 2 : 1) − 0.3   (tolerance for estimator bias)
        · S: safetyCritical ? safetyOverride === true : true
        · R: safetyCritical ? reviewSignedOff === true : true
        · A = C ∧ E ∧ I ∧ S ∧ R
        · reason: "A = C∧E∧I∧S∧R = true — all conjuncts satisfied" | "…= false — failed: <list>"
   └─ Persist Authorization row { claimOk, evidenceOk, integrityOk, safetyOk, reviewOk, authorized, reason }
        │
        ▼
Circuit Breaker (ad-hoc via shouldTripBreaker — currently not wired to a dedicated route in this build)
   └─ shouldTripBreaker({ evidenceCount, previousEvidenceCount, claimState, safetyCritical, safetyOk, nInd, integrityThreshold, lastEvidenceAt, stalenessMs })
        · evidence_lost: count went to 0
        · verification_failed: claimState ∈ { FALSIFIED, STALE, UNTESTED }
        · safety_violation: safetyCritical ∧ !safetyOk
        · integrity_breach: nInd < integrityThreshold − 0.5
        · stale_evidence: age > stalenessMs ∧ evidenceCount > 0
   └─ isTripped(events) = events[0].triggered (sorted desc by trippedAt)
        │
        ▼
GET /api/state — full aggregate: claims[] with nested evidence, authorizations (last 5), circuitEvents (last 5), nIndRecords (last 3) + summary { totalClaims, authorizedClaims, breakerTripped, totalEvidence, stateCounts, evidenceBound, authorizationFormula, failClosed }
   └─ page.tsx polls this on mount + after every mutation; renders 7 IVE panels in 4 tabs.
```

---

## 3. The visual design

### 3.1 Stack
- **Next.js 16** (App Router, `output: "standalone"`, `reactStrictMode: false`, `typescript.ignoreBuildErrors: true`)
- **React 19**, **TypeScript 5**, **Tailwind CSS 4** (via `@tailwindcss/postcss`)
- **Prisma 6** + **SQLite** (env `DATABASE_URL`)
- **shadcn/ui** ("new-york" style, `baseColor: neutral`, `cssVariables: true`, `iconLibrary: lucide`)
- **lucide-react** for icons
- **Geist** + **Geist Mono** (next/font/google) → `--font-geist-sans`, `--font-geist-mono`

### 3.2 Color tokens (globals.css — OKLCH, default shadcn "neutral" palette)

> NOTE: this project does NOT use a custom `--vs-*` palette. It uses the stock shadcn OKLCH tokens. The "verification-state color" mapping lives in `state-lattice.ts` → `stateColor()` and is consumed by `state-badge.tsx` via the `STATE_COLORS` table (Tailwind color names: emerald/green/lime/amber/orange/zinc/slate/stone/red).

#### Light mode (`:root`)
| Token | Value |
|---|---|
| `--radius` | `0.625rem` |
| `--background` | `oklch(1 0 0)` |
| `--foreground` | `oklch(0.145 0 0)` |
| `--card` | `oklch(1 0 0)` |
| `--card-foreground` | `oklch(0.145 0 0)` |
| `--popover` | `oklch(1 0 0)` |
| `--popover-foreground` | `oklch(0.145 0 0)` |
| `--primary` | `oklch(0.205 0 0)` |
| `--primary-foreground` | `oklch(0.985 0 0)` |
| `--secondary` | `oklch(0.97 0 0)` |
| `--secondary-foreground` | `oklch(0.205 0 0)` |
| `--muted` | `oklch(0.97 0 0)` |
| `--muted-foreground` | `oklch(0.556 0 0)` |
| `--accent` | `oklch(0.97 0 0)` |
| `--accent-foreground` | `oklch(0.205 0 0)` |
| `--destructive` | `oklch(0.577 0.245 27.325)` |
| `--border` | `oklch(0.922 0 0)` |
| `--input` | `oklch(0.922 0 0)` |
| `--ring` | `oklch(0.708 0 0)` |
| `--chart-1` | `oklch(0.646 0.222 41.116)` |
| `--chart-2` | `oklch(0.6 0.118 184.704)` |
| `--chart-3` | `oklch(0.398 0.07 227.392)` |
| `--chart-4` | `oklch(0.828 0.189 84.429)` |
| `--chart-5` | `oklch(0.769 0.188 70.08)` |
| `--sidebar` | `oklch(0.985 0 0)` |
| `--sidebar-foreground` | `oklch(0.145 0 0)` |
| `--sidebar-primary` | `oklch(0.205 0 0)` |
| `--sidebar-primary-foreground` | `oklch(0.985 0 0)` |
| `--sidebar-accent` | `oklch(0.97 0 0)` |
| `--sidebar-accent-foreground` | `oklch(0.205 0 0)` |
| `--sidebar-border` | `oklch(0.922 0 0)` |
| `--sidebar-ring` | `oklch(0.708 0 0)` |

#### Dark mode (`.dark`)
| Token | Value |
|---|---|
| `--background` | `oklch(0.145 0 0)` |
| `--foreground` | `oklch(0.985 0 0)` |
| `--card` | `oklch(0.205 0 0)` |
| `--card-foreground` | `oklch(0.985 0 0)` |
| `--popover` | `oklch(0.205 0 0)` |
| `--popover-foreground` | `oklch(0.985 0 0)` |
| `--primary` | `oklch(0.922 0 0)` |
| `--primary-foreground` | `oklch(0.205 0 0)` |
| `--secondary` | `oklch(0.269 0 0)` |
| `--secondary-foreground` | `oklch(0.985 0 0)` |
| `--muted` | `oklch(0.269 0 0)` |
| `--muted-foreground` | `oklch(0.708 0 0)` |
| `--accent` | `oklch(0.269 0 0)` |
| `--accent-foreground` | `oklch(0.985 0 0)` |
| `--destructive` | `oklch(0.704 0.191 22.216)` |
| `--border` | `oklch(1 0 0 / 10%)` |
| `--input` | `oklch(1 0 0 / 15%)` |
| `--ring` | `oklch(0.556 0 0)` |
| `--chart-1` | `oklch(0.488 0.243 264.376)` |
| `--chart-2` | `oklch(0.696 0.17 162.48)` |
| `--chart-3` | `oklch(0.769 0.188 70.08)` |
| `--chart-4` | `oklch(0.627 0.265 303.9)` |
| `--chart-5` | `oklch(0.645 0.246 16.439)` |
| `--sidebar` | `oklch(0.205 0 0)` |
| `--sidebar-foreground` | `oklch(0.985 0 0)` |
| `--sidebar-primary` | `oklch(0.488 0.243 264.376)` |
| `--sidebar-primary-foreground` | `oklch(0.985 0 0)` |
| `--sidebar-accent` | `oklch(0.269 0 0)` |
| `--sidebar-accent-foreground` | `oklch(0.985 0 0)` |
| `--sidebar-border` | `oklch(1 0 0 / 10%)` |
| `--sidebar-ring` | `oklch(0.556 0 0)` |

#### Tailwind color classes used directly (not via CSS vars)
- **emerald** (positive/authorized/PROVEN/VERIFIED) — `text-emerald-600 dark:text-emerald-400`, `bg-emerald-500/10`, `border-emerald-500/30`, `bg-emerald-500`
- **red** (negative/blocked/FALSIFIED/TRIPPED) — `text-red-600 dark:text-red-400`, `bg-red-500/10`, `border-red-500/30..50`, `bg-red-500`
- **amber** (safety-critical/warning) — `text-amber-700 dark:text-amber-300`, `bg-amber-500/10`, `border-amber-500/30`, `bg-amber-500/10`
- **cyan** (reviewer signoff) — `text-cyan-700 dark:text-cyan-300`, `bg-cyan-500/10`, `border-cyan-500/40`
- **orange** (Brave source / high-freq chart) — `text-orange-600 dark:text-orange-400`, `bg-orange-500/10`
- **rose** (You.com source) — `text-rose-600 dark:text-rose-400`, `bg-rose-500/10`
- **zinc** (UNVALIDATED), **slate** (UNTESTED), **stone** (STALE), **lime** (SUPPORTED), **green** (VERIFIED) — all `*-500/10` bg + `*-700 dark:*-300` text + `*-500/30` border pattern

#### Verification-state → color mapping (`state-lattice.ts` → `stateColor()`)
| State | Color |
|---|---|
| PROVEN | emerald |
| VERIFIED | green |
| SUPPORTED | lime |
| OBSERVED | amber |
| INCONCLUSIVE | orange |
| UNVALIDATED | zinc |
| UNTESTED | slate |
| STALE | stone |
| FALSIFIED | red |

#### `STATE_COLORS` table in `state-badge.tsx` (full RGB triples per Tailwind color name)
Each entry: `{ bg: "bg-{c}-500/10", text: "text-{c}-700 dark:text-{c}-300", border: "border-{c}-500/30", dot: "bg-{c}-500" }` for c ∈ {emerald, green, lime, amber, orange, zinc, slate, stone, red}.

### 3.3 Layout (page.tsx, 921 lines)

```
<div min-h-screen flex flex-col bg-background text-foreground>
  <Toaster />
  <header sticky top-0 z-40 border-b bg-card/50 backdrop-blur>   // sticky
     max-w-[1600px] px-4 py-3
     ├─ flex-wrap items-center justify-between gap-3
     │   ├─ left: 10×10 icon (Layers) in bg-foreground text-background + h1 "VVU — IVE" + sub "Integrated Verification Environment · backend: EIS" (text-[11px] mono)
     │   └─ right: 3 outline buttons — "Seed demo" (Sparkles→RefreshCw spin), "New claim" (Plus), "Refresh" (RefreshCw)
     └─ banner: 3 mono text-[11px] items:
            GitBranch — "Claim ≤ Evidence ≤ Verification ≤ Authorization ≤ Action"
            ShieldCheck — "A = C ∧ E ∧ I ∧ S ∧ R"
            Activity — "fail-closed" (text-emerald-600 dark:text-emerald-400)
  </header>
  <div border-b bg-muted/20>                                       // summary strip
     max-w-[1600px] px-4 py-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6
     6 × SummaryCard { icon, label, value, tone } — Claims, Authorized(emerald), Breakers tripped(red if>0 else emerald), Evidence items, Claim types, State values
  </div>
  <main flex-1 max-w-[1600px] w-full px-4 py-4>
     ├─ loading: RefreshCw spin + "Loading IVE state from EIS backend…"
     ├─ empty: EmptyState — Layers icon + "No claims in the IVE yet" + "Seed demonstration claims" button
     └─ grid gap-4 lg:grid-cols-[320px_1fr]
        ├─ aside (claim list, 320px col)
        │   max-h-[calc(100vh-280px)] overflow-y-auto pr-1 space-y-1.5
        │   per claim: <button> with title (line-clamp-2), StateBadge size="sm", type, "{n} ev", "A=✓/✗" colored
        └─ div (selected claim detail, 1fr col)
            ├─ Card (claim header)
            │   ├─ CardHeader: claimType (mono), safety-critical chip if set, CardTitle = title, StateBadge size="lg"
            │   └─ CardContent: description + 4 buttons — "Ingest evidence" (Database), "Verify (IVE)" (GitBranch), "N_ind" (RefreshCw), "Authorize" (ShieldCheck)
            └─ Tabs (grid grid-cols-2 sm:grid-cols-4 h-auto)
                ├─ "pipeline" tab: 2×2 grid of 4 panels — EvidenceMeshPanel, AuthorizationPanel, ParticipationRatioPanel, CircuitBreakerPanel
                ├─ "lattice" tab: StateLattice (full width) + 2-col grid — "Evidence Contribution" list + "Authorization History" list
                ├─ "diffusion" tab: HeatKernelPanel topology="evidence" + HeatKernelPanel topology="cycle"
                └─ "raw" tab: <pre> with JSON.stringify(selected, null, 2) in text-[10px] mono
  </main>
  <footer border-t bg-card/50 mt-auto>
     max-w-[1600px] px-4 py-3 flex-wrap justify-between
     "Theorem 1: Evidence Bound · Theorem 2: N_ind · Theorem 3: Heat Kernel · Theorem 4: System Closure · Theorem 5: Fail-closed Operation"
     "VVU · IVE · EIS backend"
  </footer>
  {showCreate && <CreateClaimModal>} — fixed inset-0 bg-black/50 backdrop-blur, max-w-md rounded-lg border bg-card p-6, fields: Title, Description, Claim type (select with 4 options + caps), Intended action, Safety-critical checkbox
</div>
```

### 3.4 Component patterns

- **Card**: `bg-card text-card-foreground flex flex-col gap-6 rounded-xl border py-6 shadow-sm`; `CardHeader` (grid auto-rows-min gap-1.5 px-6); `CardTitle` (leading-none font-semibold); `CardContent` (px-6). IVE panels use `<Card className="p-4">` (overrides padding).
- **Button**: cva variants `default | destructive | outline | secondary | ghost | link`; sizes `default h-9 px-4 | sm h-8 | lg h-10 | icon size-9`. Default = `bg-primary text-primary-foreground shadow-xs hover:bg-primary/90`.
- **Tabs**: Radix `@radix-ui/react-tabs`; `TabsList bg-muted text-muted-foreground inline-flex h-9 rounded-lg p-[3px]`; `TabsTrigger data-[state=active]:bg-background flex-1`.
- **Badge**: cva variants `default | secondary | destructive | outline`.
- **Tooltip**: Radix; `delayDuration=150` in StateLattice; `TooltipContent bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-xs`.
- **Progress**: Radix; `bg-primary/20 h-2 w-full rounded-full`; indicator `bg-primary` translateX(-(100 − value)%).
- **Toaster**: mounted once in `layout.tsx` (root) and again in `page.tsx` (the latter is the actual toast host); uses `useToast()` from `@/hooks/use-toast` (TOAST_LIMIT=1, TOAST_REMOVE_DELAY=1,000,000ms).

### 3.5 Typography conventions
- Headings: `font-bold tracking-tight`, sizes `text-lg` (h1) / `text-base` (CardTitle) / `text-sm` (panel h3) / `text-xl` (EmptyState h2)
- Body: `text-xs` / `text-[11px]` / `text-[10px]`
- All theorem labels, formulae, type names, IDs: `font-mono` (Geist Mono)
- All uppercase + tracking-wider for section labels ("CLAIMS", "Theorem 4", "FAIL-CLOSED")

---

## 4. The 7 IVE panels (`src/components/ive/`)

### 4.1 `state-badge.tsx` — StateBadge
- **Renders:** a pill (`inline-flex items-center gap-1.5 rounded-full border font-mono font-semibold tracking-wide`) with a colored dot + state name.
- **Props:** `state: VerificationState`, `size?: "sm" | "md" | "lg"`, `className?`.
- **EIS module called:** `stateColor(state)` from `@/lib/eis` (returns color name); local `STATE_COLORS` map.
- **Sizes:** sm=`text-[10px] px-2 py-0.5`; md=`text-xs px-2.5 py-1`; lg=`text-sm px-3 py-1.5`.
- **Used in:** claim list (sm), claim header (lg), evidence contribution list (sm).

### 4.2 `state-lattice.tsx` — StateLattice (NOT an SVG; it's a horizontal badge chain with tooltips)
- **Renders:** a `Card p-4` with header "Verification State Lattice" + "Theorem 4" tag, then a `TooltipProvider delayDuration=150` wrapping a `flex flex-wrap items-center gap-1` chain of 9 state badges joined by `≥` (or `⊥` before FALSIFIED).
- **Each badge:** `rounded-md border px-2 py-1 text-[10px] font-mono font-semibold tracking-wide cursor-help`; color:
  - FALSIFIED active → `bg-red-500 text-white border-red-600`
  - current → `bg-foreground text-background border-foreground`
  - reached (rank ≤ current, not FALSIFIED) → `bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40`
  - else → `bg-muted/50 text-muted-foreground border-border`
- **Tooltip content:** state name + `STATE_DESCRIPTIONS[state]` (one-sentence definition per state).
- **Footer text:** `PROVEN ≥ VERIFIED ≥ SUPPORTED ≥ OBSERVED ≥ INCONCLUSIVE` + `FALSIFIED (incomparable, terminal denial)`.
- **EIS modules called:** `statesInOrder()`, `STATE_RANK` from `@/lib/eis`.
- **Used in:** "lattice" tab, full-width above the contribution/history grid.

### 4.3 `authorization-panel.tsx` — AuthorizationPanel
- **Renders:** a `Card p-4`. Header: "Authorization" + formula `A = C ∧ E ∧ I ∧ S ∧ R` (mono) + "Theorem 1, 4" tag.
- **Body (when `auth` present):**
  1. `grid grid-cols-5 gap-2` of 5 conjunct cells. Each: icon (CheckCircle2 emerald / XCircle red / CheckCircle2 muted), symbol (C/E/I/S/R), label (Claim/Evidence/Integrity/Safety/Review). Border/bg color reflects `ok` and `required` (safety+review only required when safetyCritical).
  2. Verdict box — `border-2` (emerald or red), `text-lg font-bold tracking-wider` "A = TRUE" / "A = FALSE", with CheckCircle2 or ShieldAlert icon, plus the `reason` string.
  3. If `safetyCritical && onAuthorize`: 4 buttons — "Approve Safety (S)" (amber), "Sign Review (R)" (cyan), "Approve Both" (emerald), "Re-run (no overrides)" (muted).
- **Empty state:** "No authorization record yet. Run /api/authorize to evaluate A = C ∧ E ∧ I ∧ S ∧ R."
- **Props:** `auth: AuthorizationResult | null`, `safetyCritical: boolean`, `onAuthorize?: (safetyOverride, reviewSignedOff) => void`, `loading?: boolean`.
- **EIS types imported:** `AuthorizationResult`.
- **CONJUNCTS table** (label/symbol/description) is inlined in the component.
- **Used in:** "pipeline" tab, top-right of the 2×2 grid.

### 4.4 `evidence-mesh-panel.tsx` — EvidenceMeshPanel
- **Renders:** a `Card p-4`. Header: "Evidence Mesh" + formula `E(c) = E_you ∪ E_brave ∪ E_firecrawl ∪ E_watchdog` + "Theorem 4 §4" tag + optional "Ingest" button.
- **Body:** `grid grid-cols-2 sm:grid-cols-4 gap-2` of source cards (4 fixed: you.com, brave, firecrawl, watchdog). Each:
  - Source icon (rose Search / orange Globe / amber FileText / cyan Activity) in a `rounded p-1` colored bg.
  - Item count + source name + first 2 contents (line-clamp-2, 70 chars).
  - Weight bar: `h-1 flex-1 rounded-full bg-muted` with inner `bg-emerald-500` width = `weight*100%`, plus `w={weight.toFixed(2)}` label.
  - Empty → `border-dashed border-border/60 bg-muted/30` + "no evidence" italic.
- **Warning footer:** amber box — "⚠ Multiple sources ≠ independent. N_ind identifies true latent source count."
- **Props:** `evidence: EvidenceItem[]`, `onIngest?: () => void`, `loading?: boolean`.
- **EIS types imported:** `EvidenceItem`.
- **Used in:** "pipeline" tab, top-left of the 2×2 grid.

### 4.5 `participation-ratio-panel.tsx` — ParticipationRatioPanel
- **Renders:** a `Card p-4`. Header: "Participation Ratio" (with Sigma icon) + formula `N_ind = (Σλ_i)² / Σλ_i²` + "Theorem 2" tag + "Recompute" button.
- **Body (when `result`):**
  1. `grid grid-cols-3 gap-2` — N_ind (colored emerald if `≥ threshold−0.3` else red), Sources, γ (RBF) — all `font-mono text-lg font-bold`.
  2. Eigenvalue spectrum — `flex items-end gap-0.5 h-16 rounded-md border bg-muted/20 p-1.5`; each of top-12 eigenvalues is a vertical bar, height = `(λ/maxλ)*100%`, color = `var(--chart-1)` if `λ/maxλ > 0.1` else `var(--muted-foreground)` at opacity 0.4. `title` attribute = `λ_{i+1} = {λ.toFixed(4)}`.
  3. Caption: "Median-heuristic γ = 1 / median(‖φ_i − φ_j‖²). Monotonic in true source count m."
- **Empty state:** "No N_ind computation yet. Run /api/n-ind to compute participation ratio."
- **Props:** `result: ParticipationRatioResult | null`, `threshold = 2`, `loading?: boolean`, `onRecompute?: () => void`.
- **EIS types imported:** `ParticipationRatioResult`.
- **Used in:** "pipeline" tab, bottom-left of the 2×2 grid.

### 4.6 `heat-kernel-panel.tsx` — HeatKernelPanel (self-fetching)
- **Renders:** a `Card p-4`. Header: "Heat Kernel Diffusion" (Flame icon) + formula `u_t = −κ L u  (graph Laplacian L = D − A)` + "Theorem 3" tag.
- **Self-fetches** `POST /api/heat-kernel` on mount + whenever `claimId` / `topology` change. Body sent: `{ topology, kappa: 0.25, steps: 50, ...(topology==="evidence" && claimId ? {claimId} : {n: 128}) }`.
- **Body (when result):**
  1. `grid grid-cols-3 gap-2` — L2 retention (emerald %), High-freq (red ×), κ/N.
  2. Diffusion trace chart — `relative h-24 rounded-md border bg-muted/20 p-1.5` with an inline `<svg viewBox="0 0 100 100" preserveAspectRatio="none">` containing two polylines:
     - L2 norm (solid, `stroke="oklch(0.646 0.222 41.116)"`, strokeWidth=1.5, vectorEffect=non-scaling-stroke)
     - High-freq (dashed `strokeDasharray="2,2"`, `stroke="oklch(0.7 0.18 50)"`)
     - Points: `x = (i/(len−1))*100`, `y = 100 − (value/maxValue)*95`
  3. Legend: emerald square "L2 norm" + orange square "High-freq".
  4. Caption: "Heat kernel decays monotonically; high-frequency modes suppressed. Wave eq (u_tt + c²Lu = 0) conserves energy (drift = 0.000e+00) but is inappropriate for dissipative evidence systems."
- **Loading:** "Running diffusion…" / **Error:** red mono error text.
- **Props:** `claimId?: string`, `topology?: "cycle" | "evidence"` (default `"cycle"`).
- **Used in:** "diffusion" tab — twice: first `topology="evidence" claimId={selected.id}`, then `topology="cycle"`.

### 4.7 `circuit-breaker-panel.tsx` — CircuitBreakerPanel
- **Renders:** a `Card p-4` whose border+bg reflect the trip state (`border-red-500/50 bg-red-500/5` if tripped, else `border-emerald-500/30 bg-emerald-500/5`).
- **Header:** "Circuit Breaker" (Zap icon) + formula `fail-closed: loss of E → loss of V → loss of A` + "Theorem 5" tag.
- **Body:**
  1. Verdict box (`border-2`): `text-base font-bold tracking-wider` "● TRIPPED — FAIL CLOSED" (red) or "● CLOSED — AUTHORIZING" (emerald). If tripped: human-readable reason from `REASON_LABELS` (`evidence_lost`→"Evidence Lost", `verification_failed`→"Verification Failed", `safety_violation`→"Safety Violation", `stale_evidence`→"Stale Evidence", `integrity_breach`→"Integrity Breach").
  2. `grid grid-cols-2 gap-2` — "Safety-critical" (YES/no) + "Events" (count).
  3. Caption: "When tripped, all authorization revoked until reverification restores the evidence bound."
- **Props:** `events: CircuitBreakerRecord[]`, `safetyCritical: boolean`. (`CircuitBreakerRecord` interface re-declared locally — `{ id, triggered, reason, trippedAt }`.)
- **Used in:** "pipeline" tab, bottom-right of the 2×2 grid.

---

## 5. The EIS substrate (`src/lib/eis/`)

### 5.1 `types.ts` — all shared types + constants

**Types:**
- `VerificationState = "PROVEN" | "VERIFIED" | "SUPPORTED" | "OBSERVED" | "INCONCLUSIVE" | "FALSIFIED" | "UNVALIDATED" | "UNTESTED" | "STALE"`
- `ClaimType = "mathematical" | "semantic" | "empirical" | "operational"`
- `EvidenceSource = "you.com" | "brave" | "firecrawl" | "watchdog"`
- `AuthorizationConjuncts { claimOk, evidenceOk, integrityOk, safetyOk, reviewOk: boolean }`
- `AuthorizationResult extends AuthorizationConjuncts { authorized: boolean; reason: string }`
- `ParticipationRatioResult { nInd: number; numEvidence: number; numSources: number; gamma: number; eigenvalues: number[] }`
- `HeatKernelResult { steps: HeatKernelStep[]; finalL2Norm; finalHighFreqEnergy; retention }`
- `HeatKernelStep { step; l2Norm; highFreqEnergy; nodeValues: number[] }`
- `CircuitBreakerReason = "evidence_lost" | "verification_failed" | "safety_violation" | "stale_evidence" | "integrity_breach"`
- `CircuitBreakerEvent { triggered: boolean; reason: CircuitBreakerReason | ""; trippedAt: Date }`
- DB-record interfaces: `ClaimWithRelations`, `EvidenceItem`, `AuthorizationRecord extends AuthorizationResult + {id, claimId, createdAt}`, `CircuitBreakerRecord`, `NIndRecord`.

**Constants:**
- `STATE_RANK` — `PROVEN:8, VERIFIED:7, SUPPORTED:6, OBSERVED:5, INCONCLUSIVE:4, UNVALIDATED:2, UNTESTED:1, STALE:0, FALSIFIED:-1`
- `AUTH_THRESHOLD = "SUPPORTED"` — minimum claim state for C conjunct
- `CLAIM_TYPE_RANK` — `mathematical:4, semantic:3, empirical:2, operational:1`
- `EVIDENCE_SOURCES = ["you.com", "brave", "firecrawl", "watchdog"]`

### 5.2 `state-lattice.ts` — the lattice order + IVE computation
**Exports:**
- `compareStates(a, b): number` — FALSIFIED incomparable with affirmative states (returns 0); else `STATE_RANK[a] − STATE_RANK[b]`.
- `stateAtLeast(a, b): boolean` — `compareStates(a,b) >= 0`.
- `latticeSup(a, b): VerificationState` — if either is FALSIFIED → FALSIFIED; else higher-rank state.
- `computeClaimState(claimType, evidenceStates): VerificationState` — **Theorem 4 Step 2+3**: aggregate by `latticeSup` (start UNTESTED), then cap by claim-type rank (≥4→PROVEN, ≥3→VERIFIED, ≥2→SUPPORTED, else OBSERVED); clamp down if aggregate exceeds cap.
- `latticeDescription(): string`
- `statesInOrder(): VerificationState[]` — `[PROVEN, VERIFIED, SUPPORTED, OBSERVED, INCONCLUSIVE, UNVALIDATED, UNTESTED, STALE, FALSIFIED]`
- `stateColor(s): string` — maps each state to a Tailwind color name (see §3.2 table).

### 5.3 `participation-ratio.ts` — N_ind (Theorem 2)
**Exports:**
- `medianHeuristicGamma(embeddings: number[][]): number` — `γ = 1 / median({ ‖φᵢ − φⱼ² : i < j })`; returns 1.0 if <2 embeddings or degenerate.
- `rbfGramMatrix(embeddings, gamma): number[][]` — `G_ij = exp(−γ·d²)`, diagonal = 1, symmetric.
- `symmetricEigenvalues(matrix): number[]` — **Jacobi eigenvalue algorithm**, maxSweeps=100, tolerance=1e-10; sorts descending by `|λ|`.
- `computeParticipationRatio(embeddings, gammaOverride?): ParticipationRatioResult` — handles n=0 (return zeros) and n=1 (return nInd=1); else builds Gram matrix, computes eigenvalues, clamps negatives to 0, returns `nInd = (Σλ)² / Σλ²`, `numSources = round(nInd)`.
- `synthesizeEmbedding(source: string, seed: number, dim=20): number[]` — deterministic per-source center (FNV-1a hash `hashString`) + per-evidence jitter (Mulberry32 PRNG `seededVector`); unit-normalised.

**Internal helpers:** `squaredDistance`, `median`, `hashString` (FNV-1a 2166136261 + 16777619), `seededVector` (Mulberry32).

### 5.4 `heat-kernel.ts` — Diffusion (Theorem 3)
**Exports:**
- `cycleGraphLaplacian(n): number[][]` — L[i][i]=2, L[i][(i±1)%n]=−1; eigenvalues `λₖ = 2 − 2cos(2πk/N)`.
- `completeGraphLaplacian(n): number[][]` — L[i][i]=n−1, L[i][j]=−1 ∀i≠j.
- `heatKernelDiffusion(L, u0, kappa=0.25, steps=100): HeatKernelResult` — explicit Euler `u ← u − κ·dt·L·u` with `dt = 0.5/λ_max` (CFL); records `{ step, l2Norm, highFreqEnergy=‖Lu‖, nodeValues }` per step; returns `finalL2Norm`, `finalHighFreqEnergy` (normalised by initial), `retention = finalL2/initialL2`.
- `gaussianInitialCondition(n, center, sigma=5.0): number[]` — `exp(−d²/2σ²)` with cycle wrap-around; L2-normalised.
- `smoothEvidenceWeights(evidenceWeights, kappa=0.1, steps=25): { smoothed, retention }` — applies heat kernel via complete-graph Laplacian.
- (Internal) `symmetricEigenvalues` (Jacobi, duplicated for module independence), `matVec`, `l2Norm`.

### 5.5 `authorization.ts` — A = C ∧ E ∧ I ∧ S ∧ R (Theorems 1, 4, 5)
**Exports:**
- `AuthorizationInput` interface — `{ claimType, claimState, evidence, nInd, safetyCritical, safetyOverride?, reviewSignedOff? }`.
- `evaluateAuthorization(input): AuthorizationResult`:
  - **C** — `claimState ≠ FALSIFIED ∧ stateAtLeast(claimState, AUTH_THRESHOLD="SUPPORTED")`.
  - **E** — `evidence.length ≥ 1 ∧ (distinctSources ≥ 2 ∨ evidence.length ≥ 3)`.
  - **I** — `nInd.nInd ≥ (safetyCritical ? 2 : 1) − 0.3` (tolerance for estimator bias).
  - **S** — `safetyCritical ? safetyOverride === true : true`.
  - **R** — `safetyCritical ? reviewSignedOff === true : true`.
  - `authorized = C ∧ E ∧ I ∧ S ∧ R`.
  - `reason`: success → "A = C∧E∧I∧S∧R = true — all conjuncts satisfied"; failure → "A = C∧E∧I∧S∧R = false — failed: <semicolon-joined list>".
- `recomputeClaimState(claimType, evidence): VerificationState` — delegates to `computeClaimState(claimType, evidence.map(e=>e.state))`.

### 5.6 `circuit-breaker.ts` — Fail-closed (Theorem 5)
**Exports:**
- `shouldTripBreaker(input): { trip: boolean; reason: CircuitBreakerReason | "" }` — input keys: `evidenceCount, previousEvidenceCount, claimState, safetyCritical, safetyOk, nInd, integrityThreshold, lastEvidenceAt, stalenessMs`. Trip order:
  1. `evidence_lost` — `evidenceCount < previousEvidenceCount && evidenceCount === 0`.
  2. `verification_failed` — `claimState ∈ { FALSIFIED, STALE, UNTESTED }`.
  3. `safety_violation` — `safetyCritical && !safetyOk`.
  4. `integrity_breach` — `nInd < integrityThreshold − 0.5`.
  5. `stale_evidence` — `Date.now() − lastEvidenceAt > stalenessMs && evidenceCount > 0`.
  6. else `{ trip: false, reason: "" }`.
- `isTripped(events: CircuitBreakerEvent[]): boolean` — sort desc by `trippedAt`, return `events[0].triggered` (false if empty).
- `describeBreakerReason(reason): string` — human-readable per-reason text.

### 5.7 `evidence-mesh.ts` — Mesh synthesis
**Exports:**
- `MeshQuery { claimId; query; sources?: EvidenceSource[] }`.
- `MeshResult { source; content; embedding: number[]; weight; state: string }`.
- `SOURCE_DESCRIPTIONS: Record<EvidenceSource, string[3]>` — 3 canned content strings per source (deterministic).
- `queryEvidenceMesh(query, seed=1): MeshResult[]` — for each source: pick `descriptions[(seed+idx) % 3]`; compute weight = `baseWeight + jitter` where `baseWeight = {firecrawl:0.95, watchdog:0.85, brave:0.75, you.com:0.65}` and `jitter = ((seed*(idx+7)) % 11) / 100`; embedding via `synthesizeEmbedding(source, seed*10+idx)`; state = "OBSERVED".
- `evidenceToNodes(items): number[]` — `items.map(e => e.weight)`.
- `distinctSources(items): EvidenceSource[]` — `Array.from(new Set(items.map(e=>e.source)))`.

### 5.8 `index.ts` — barrel re-export
`export * from` each of: `./types`, `./state-lattice`, `./participation-ratio`, `./heat-kernel`, `./authorization`, `./circuit-breaker`, `./evidence-mesh`.

---

## 6. The API contracts (`src/app/api/`)

All routes set `export const dynamic = "force-dynamic"` (no caching). All return `NextResponse.json(...)`. DB access via `db` from `@/lib/db` (Prisma client). Embeddings + eigenvalues are JSON-serialised strings in SQLite.

| # | Method + Path | Request body / query | Response | EIS modules called |
|---|---|---|---|---|
| 1 | `GET /api` | — | `{ message: "Hello, world!" }` | none (health check) |
| 2 | `GET /api/state` | — | `{ claims: ClaimWithRelations[] (evidence asc, authorizations last 5, circuitEvents last 5, nIndRecords last 3), summary: { totalClaims, authorizedClaims, breakerTripped, totalEvidence, stateCounts, evidenceBound: "Claim ≤ Evidence ≤ Verification ≤ Authorization ≤ Action", authorizationFormula: "A = C ∧ E ∧ I ∧ S ∧ R", failClosed: true } }` | types casts |
| 3 | `POST /api/seed` | — | `{ seeded: true, count: N, items: [{claim, evidenceCount, nInd, authorization}] }` (idempotent — wipes 6 tables first) | `queryEvidenceMesh`, `computeClaimState`, `computeParticipationRatio`, `evaluateAuthorization` |
| 4 | `GET /api/claims` | — | `{ claims: Claim[] (evidence asc, authorizations desc, circuitEvents desc, nIndRecords desc) }` | `computeClaimState` (not invoked — only cast) |
| 5 | `POST /api/claims` | `{ title, description?, claimType="empirical", intendedAction="deploy", safetyCritical=true }` | `{ claim }` (state="UNTESTED") | types casts |
| 6 | `GET /api/claims/[id]` | path `id` | `{ claim }` with parsed JSON fields, or 404 | types casts |
| 7 | `PATCH /api/claims/[id]` | `{ state?, safetyCritical?, intendedAction?, claimType? }` (any subset) | `{ claim }` | types casts |
| 8 | `DELETE /api/claims/[id]` | path `id` | `{ ok: true }` (cascade) | none |
| 9 | `POST /api/evidence` | `{ claimId, source?, content?, weight?, state="OBSERVED", seed=rand() }`. If `source` provided → single item; else full Mesh query. | `{ evidence: item | item[] }` | `queryEvidenceMesh` (full) or `synthesizeEmbedding` (single) |
| 10 | `GET /api/evidence?claimId=...` | query `claimId` | `{ evidence: EvidenceItem[] (asc) }` | types casts |
| 11 | `POST /api/verify` | `{ claimId }` | `{ trace: { previousState, newState, evidenceStates, claimType, appliedCap, latticeOrder: statesInOrder(), rule: "state(c) = max { state(e) : e ∈ E(c) } capped by claimType" } }` | `computeClaimState`, `statesInOrder` |
| 12 | `POST /api/n-ind` | `{ claimId, gamma? }` | `{ nInd, numEvidence, numSources, gamma, eigenvalues, id, claimId, createdAt }` (persists NIndComputation) | `computeParticipationRatio` |
| 13 | `GET /api/n-ind?claimId=...` | query `claimId` | `{ records: NIndRecord[] (desc) }` | types casts |
| 14 | `POST /api/heat-kernel` | `{ topology="cycle", kappa=0.25, steps=50, n=128 }` OR `{ topology="evidence", claimId, kappa, steps }` | `{ topology, n, kappa, steps, finalL2Norm, finalHighFreqEnergy, retention, trace: [{step, l2Norm, highFreqEnergy}], signature: { expectedRetentionAt25: 0.904, expectedHighFreqRatio: 0.0, theorem: "..." } }` | `cycleGraphLaplacian` + `gaussianInitialCondition` + `heatKernelDiffusion` (cycle) OR inline `completeGraphLaplacian` + `heatKernelDiffusion` (evidence) |
| 15 | `POST /api/authorize` | `{ claimId, safetyOverride=false, reviewSignedOff=false }` | `{ ...AuthorizationResult, id, claimId, claimState, nInd, createdAt }` (persists Authorization; recomputes Claim.state; computes N_ind inline if missing) | `recomputeClaimState`, `computeParticipationRatio`, `evaluateAuthorization` |

(10 route files; some export both GET + POST. The `/api` health-check is route #1.)

### 6.1 The three seed claims (idempotent — wipes all 6 tables first)
1. **"GPT-5 model output meets accuracy SLA"** — empirical, safety-critical, intendedAction "deploy to production". sourceStates: firecrawl→SUPPORTED, watchdog→SUPPORTED, brave→OBSERVED. Should reach SUPPORTED; safety+review signoff left false → A blocks on S+R.
2. **"Riemann Hypothesis is decidable in ZFC"** — mathematical, not safety-critical, intendedAction "publish theorem". sourceStates: you.com→OBSERVED, brave→OBSERVED. Demonstrates the EIS claim-type cap: even though mathematical claims can reach PROVEN, the evidence is only OBSERVED, so the actual state stays OBSERVED and C fails.
3. **"Edge latency under 50ms p99"** — operational, safety-critical, intendedAction "expand edge footprint". sourceStates: watchdog→OBSERVED (only 1 source). Demonstrates operational cap (max OBSERVED) and fail-closed when N_ind=1 < threshold 2 (I + S + R all fail).

---

## 7. State management (page.tsx)

### 7.1 Client state
```ts
const { toast } = useToast();
const [state, setState] = useState<SystemState | null>(null);
const [selectedId, setSelectedId] = useState<string | null>(null);
const [loading, setLoading] = useState(true);
const [actionLoading, setActionLoading] = useState<string | null>(null);  // "seed" | "ingest-{id}" | "verify-{id}" | "nind-{id}" | "auth-{id}" | "create"
const [showCreate, setShowCreate] = useState(false);
```

`SystemState` is the page-local shape:
```ts
interface SystemState {
  claims: Claim[];
  summary: {
    totalClaims, authorizedClaims, breakerTripped, totalEvidence: number;
    stateCounts: Record<string, number>;
    evidenceBound, authorizationFormula: string;
    failClosed: boolean;
  };
}
```
where `Claim`, `EvidenceItem`, `AuthorizationRecord`, `CircuitBreakerRecord`, `NIndRecord` are re-declared locally (mirror the EIS types but with `string` ISO timestamps instead of `Date`).

### 7.2 The fetch/load pattern
- `refresh()` — `GET /api/state` (cache: no-store), setState, auto-select first claim if none selected; toast on error; setLoading(false) in finally. Wrapped in `useCallback([selectedId, toast])`.
- `useEffect(() => { refresh(); }, [refresh])` — runs on mount + whenever refresh identity changes.
- After every mutation (`seed`, `ingestEvidence`, `verify`, `recomputeNInd`, `authorize`, `createClaim`), the handler calls `await refresh()` to re-pull full state. Pattern: `setActionLoading(key)` → `try { fetch; toast success; await refresh() } catch { toast destructive } finally { setActionLoading(null) }`.
- `selected = state?.claims.find(c => c.id === selectedId)`.
- `latestAuth = selected?.authorizations[0]` — used for AuthorizationPanel.
- `latestNInd = selected?.nIndRecords[0]`; rebuilt into a `ParticipationRatioResult` shape for the ParticipationRatioPanel.

### 7.3 Toast feedback
Every action calls `toast({ title, description, variant? })`. Success titles: "Database seeded", "Evidence ingested", "Verification complete" (with `${trace.previousState} → ${trace.newState}`), "N_ind recomputed", "Authorized ✓" / "Authorization blocked" (with `A = C∧E∧I∧S∧R = true — action permitted.` or `A = false — fail-closed. See reason for details.`), "Claim created". Failure titles: "Failed to load state", "Seed failed", "Ingest failed", "Verify failed", "N_ind failed", "Authorize failed", "Create failed" — all `variant: "destructive"`.

### 7.4 Action → endpoint mapping
| Action | Endpoint | Body |
|---|---|---|
| refresh | GET /api/state | — |
| seed | POST /api/seed | — |
| ingestEvidence(id) | POST /api/evidence | `{ claimId, seed: rand(0..9999) }` |
| verify(id) | POST /api/verify | `{ claimId }` |
| recomputeNInd(id) | POST /api/n-ind | `{ claimId }` |
| authorize(id, s, r) | POST /api/authorize | `{ claimId, safetyOverride: s, reviewSignedOff: r }` |
| createClaim(form) | POST /api/claims | `{ title, description, claimType, intendedAction, safetyCritical }` |

---

## 8. The database (`prisma/schema.prisma`)

- **Provider:** `sqlite`, URL from env `DATABASE_URL`.
- **Generator:** `prisma-client-js`.
- **Client** (`src/lib/db.ts`): singleton via `globalThis` (avoids hot-reload exhaustion); `log: ['query']` in dev.

### 8.1 Models

**Claim**
- `id` (cuid, PK), `title`, `description`, `claimType` (default "empirical"), `state` (default "UNTESTED"), `intendedAction` (default "deploy"), `safetyCritical` (default true), `createdAt`, `updatedAt`.
- Relations: `evidence Evidence[]`, `authorizations Authorization[]`, `circuitEvents CircuitBreaker[]`, `nIndRecords NIndComputation[]` (all `onDelete: Cascade`).
- Indexes: `@@index([state])`, `@@index([claimType])`.

**Evidence**
- `id` (cuid PK), `claimId` (FK), `source` (string), `content`, `embedding` (JSON-string `number[]`), `weight` Float default 1.0, `state` (default "OBSERVED"), `collectedAt`.
- Indexes: `@@index([claimId])`, `@@index([source])`.

**Authorization**
- `id` PK, `claimId` FK, 5 conjunct booleans (`claimOk, evidenceOk, integrityOk, safetyOk, reviewOk`), `authorized` Boolean, `reason` String default "", `createdAt`.
- Indexes: `@@index([claimId])`, `@@index([authorized])`.

**CircuitBreaker**
- `id` PK, `claimId` FK, `triggered` Boolean default false, `reason` String default "", `trippedAt` DateTime default now().
- Indexes: `@@index([claimId])`, `@@index([triggered])`.

**NIndComputation**
- `id` PK, `claimId` FK, `numEvidence` Int, `numSources` Int, `nInd` Float, `gamma` Float, `eigenvalues` (JSON-string `number[]`, default "[]"), `createdAt`.
- Index: `@@index([claimId])`.

**HeatKernelStep** (declared but not written by any current route — reserved)
- `id` PK, `claimId` (no FK constraint — plain String), `step` Int, `l2Norm` Float, `highFreqEnergy` Float, `nodeValues` (JSON string default "[]"), `createdAt`.
- Index: `@@index([claimId])`.

### 8.2 JSON-stringified fields
- `Evidence.embedding` — `JSON.parse(e.embedding) as number[]` on read; `JSON.stringify(embedding)` on write.
- `NIndComputation.eigenvalues` — same pattern.
- `HeatKernelStep.nodeValues` — same pattern (reserved).

---

## 9. Exact file map (reproduce TO THE LETTER)

```
project-root/
├── package.json                         # name: nextjs_tailwind_shadcn_ts, v0.2.1; scripts dev/build/start/lint/db:*
├── next.config.ts                       # output: standalone, ignoreBuildErrors: true, reactStrictMode: false
├── tsconfig.json                        # target ES2017, strict, noImplicitAny:false, paths "@/*":"./src/*"
├── tailwind.config.ts                   # darkMode: class; shadcn HSL color tokens; tailwindcssAnimate plugin
├── postcss.config.mjs                   # @tailwindcss/postcss
├── eslint.config.mjs                    # next core-web-vitals + TS; permissive rules (any/explicit-any off etc.)
├── components.json                      # shadcn new-york, neutral base, cssVariables true, lucide
├── Caddyfile                            # :81 → reverse_proxy localhost:3000 (with XTransformPort query branch)
├── prisma/
│   └── schema.prisma                    # 6 models (Claim, Evidence, Authorization, CircuitBreaker, NIndComputation, HeatKernelStep)
├── public/
│   ├── robots.txt
│   └── logo.svg
└── src/
    ├── app/
    │   ├── layout.tsx                   # Geist + Geist Mono fonts, Toaster, metadata
    │   ├── globals.css                  # @import tailwindcss + tw-animate-css; OKLCH tokens (:root + .dark)
    │   ├── page.tsx                     # the SPA spine (921 lines) — Home + SummaryCard + EmptyState + CreateClaimModal
    │   └── api/
    │       ├── route.ts                 # GET /api health
    │       ├── state/route.ts           # GET /api/state
    │       ├── seed/route.ts            # POST /api/seed (3 demo claims, idempotent wipe)
    │       ├── claims/route.ts          # GET + POST /api/claims
    │       ├── claims/[id]/route.ts    # GET + PATCH + DELETE /api/claims/[id]
    │       ├── evidence/route.ts        # GET + POST /api/evidence
    │       ├── verify/route.ts          # POST /api/verify
    │       ├── n-ind/route.ts           # GET + POST /api/n-ind
    │       ├── heat-kernel/route.ts     # POST /api/heat-kernel (cycle | evidence)
    │       └── authorize/route.ts      # POST /api/authorize
    ├── components/
    │   ├── ui/                          # shadcn primitives (Card, Button, Tabs, Badge, Progress, Tooltip, Toaster, Toast, + 50 others)
    │   └── ive/
    │       ├── state-badge.tsx          # StateBadge (pill with colored dot)
    │       ├── state-lattice.tsx        # StateLattice (horizontal badge chain + tooltips)
    │       ├── authorization-panel.tsx  # 5-conjunct grid + verdict + 4 action buttons
    │       ├── evidence-mesh-panel.tsx  # 4-source grid + weight bars + ⚠ warning
    │       ├── participation-ratio-panel.tsx  # N_ind + Sources + γ + eigenvalue bar chart
    │       ├── heat-kernel-panel.tsx    # self-fetching; SVG polyline trace
    │       └── circuit-breaker-panel.tsx# TRIPPED/CLOSED verdict + reason
    ├── hooks/
    │   ├── use-mobile.ts                # matchMedia breakpoint 768px
    │   └── use-toast.ts                 # TOAST_LIMIT=1, reducer pattern
    └── lib/
        ├── db.ts                        # PrismaClient singleton
        ├── utils.ts                     # cn = twMerge(clsx(...))
        └── eis/
            ├── types.ts                 # all types + STATE_RANK + AUTH_THRESHOLD + CLAIM_TYPE_RANK + EVIDENCE_SOURCES
            ├── state-lattice.ts         # compareStates, stateAtLeast, latticeSup, computeClaimState, statesInOrder, stateColor
            ├── participation-ratio.ts   # medianHeuristicGamma, rbfGramMatrix, symmetricEigenvalues (Jacobi), computeParticipationRatio, synthesizeEmbedding
            ├── heat-kernel.ts           # cycleGraphLaplacian, completeGraphLaplacian, heatKernelDiffusion, gaussianInitialCondition, smoothEvidenceWeights
            ├── authorization.ts         # evaluateAuthorization, recomputeClaimState
            ├── circuit-breaker.ts       # shouldTripBreaker, isTripped, describeBreakerReason
            ├── evidence-mesh.ts         # queryEvidenceMesh, evidenceToNodes, distinctSources, SOURCE_DESCRIPTIONS
            └── index.ts                 # barrel re-export
```

---

## 10. Reproduction recipe (build it from scratch)

### Step 1 — Scaffold
```bash
mkdir vvu-ive && cd vvu-ive
bun init next  # or: pnpm create next@16 (App Router, TS, Tailwind 4, src/)
# Install runtime deps (see §11 for the full list):
bun add @prisma/client prisma @radix-ui/react-{tabs,tooltip,toast,progress,slot,...} lucide-react class-variance-authority clsx tailwind-merge tailwindcss-animate tw-animate-css
bun add -d @tailwindcss/postcss @types/react @types/react-dom eslint eslint-config-next tailwindcss typescript
```

### Step 2 — shadcn/ui init
```bash
bunx shadcn@latest init   # Style: new-york, Base color: neutral, CSS variables: yes, Icon: lucide
bunx shadcn@latest add card button tabs badge progress tooltip toast sonner
```

### Step 3 — Prisma + SQLite
```bash
bun add prisma @prisma/client
bunx prisma init --datasource-provider sqlite
# Paste the 6-model schema from §8.1 into prisma/schema.prisma
echo 'DATABASE_URL="file:./db/custom.db"' > .env
bunx prisma generate
bunx prisma db push --accept-data-loss
```

### Step 4 — EIS library
Create `src/lib/eis/{types,state-lattice,participation-ratio,heat-kernel,authorization,circuit-breaker,evidence-mesh,index}.ts` per §5 (algorithms are pure TypeScript; no third-party deps).

### Step 5 — API routes
Create the 10 route files under `src/app/api/` per §6. Every route: `export const dynamic = "force-dynamic"`. JSON-parse `embedding` + `eigenvalues` on read, JSON.stringify on write.

### Step 6 — IVE panels
Create the 7 components under `src/components/ive/` per §4. Use the `STATE_COLORS` table, `CONJUNCTS` table, `REASON_LABELS` table, `SOURCE_META` table verbatim.

### Step 7 — The SPA spine
Paste `src/app/page.tsx` per §3.3 + §7 (921 lines). Wire `layout.tsx` (Geist fonts + Toaster) and `globals.css` (the OKLCH tokens).

### Step 8 — Run
```bash
bun run dev   # next dev -p 3000 2>&1 | tee dev.log
# Visit http://localhost:3000 → click "Seed demo" → 3 claims appear → click a claim → 4 tabs render
```

### Step 9 — Caddy (optional, production proxy)
The included `Caddyfile` listens on `:81` and reverse-proxies to `localhost:3000` (with a `XTransformPort` query branch for dynamic port forwarding). Use `caddy run --config Caddyfile` to expose on :81.

### Step 10 — Build standalone
```bash
bun run build    # next build + cp .next/static + public into .next/standalone
bun run start    # NODE_ENV=production bun .next/standalone/server.js
```

---

## 11. Dependencies (verbatim from package.json)

**Runtime:**
- `next ^16.1.1`, `react ^19.0.0`, `react-dom ^19.0.0`
- `prisma ^6.11.1`, `@prisma/client ^6.11.1`
- `lucide-react ^0.525.0`
- `class-variance-authority ^0.7.1`, `clsx ^2.1.1`, `tailwind-merge ^3.3.1`, `tailwindcss-animate ^1.0.7`
- Radix UI (full set used by shadcn primitives): `@radix-ui/react-{accordion,alert-dialog,aspect-ratio,avatar,checkbox,collapsible,context-menu,dialog,dropdown-menu,hover-card,label,menubar,navigation-menu,popover,progress,radio-group,scroll-area,select,separator,slider,slot,switch,tabs,toast,toggle,toggle-group,tooltip}`
- (Not used by IVE but in lockfile) `@dnd-kit/*`, `@hookform/resolvers`, `@mdxeditor/editor`, `@reactuses/core`, `@tanstack/react-{query,table}`, `cmdk`, `date-fns`, `embla-carousel-react`, `framer-motion`, `input-otp`, `next-auth`, `next-intl`, `next-themes`, `react-day-picker`, `react-hook-form`, `react-markdown`, `react-resizable-panels`, `react-syntax-highlighter`, `recharts`, `sharp`, `sonner`, `uuid`, `vaul`, `z-ai-web-dev-sdk`, `zod`, `zustand`

**Dev:**
- `@tailwindcss/postcss ^4`, `tailwindcss ^4`, `tw-animate-css ^1.3.5`
- `typescript ^5`, `@types/react ^19`, `@types/react-dom ^19`, `bun-types ^1.3.4`
- `eslint ^9`, `eslint-config-next ^16.1.1`

**Scripts:** `dev` (next dev -p 3000 piped to dev.log), `build` (next build + cp static + public into standalone), `start` (NODE_ENV=production bun standalone server), `lint`, `db:push` (--accept-data-loss), `db:generate`, `db:migrate`, `db:reset`.

---

## 12. Notes, gotchas, and invariants

- **No `--vs-*` palette exists.** The task brief mentioned `--vs-bg` etc. — that naming is aspirational. The actual dashboard uses the stock shadcn OKLCH tokens (`--background`, `--foreground`, `--card`, `--primary`, etc.) plus direct Tailwind color classes (`emerald`, `red`, `amber`, `cyan`, `orange`, `rose`, `zinc`, `slate`, `stone`, `lime`, `green`) for state semantics.
- **StateLattice is NOT an SVG.** It is a horizontal chain of state badges joined by `≥` (or `⊥` before FALSIFIED), each wrapped in a Radix Tooltip. The SVG-on-a-lattice rendering is reserved for a future variant.
- **EvidenceMeshPanel does not render a network graph.** It renders a 4-card grid (one per source) with weight bars. The "mesh" concept is conceptual, not a D3/cytoscape viz.
- **HeatKernelPanel self-fetches** on mount — it is not fed data by the parent. It calls `POST /api/heat-kernel` directly.
- **CircuitBreaker has no dedicated API route.** `shouldTripBreaker` + `isTripped` exist in the EIS but the dashboard only renders the persisted `CircuitBreaker[]` events. (In this build, breaker records are created by the seed if conditions match; otherwise the panel reads "CLOSED — AUTHORIZING" by default.)
- **N_ind inline computation in /api/authorize:** the authorize route creates an NIndComputation row on the fly if none exists, so the very first authorize call also populates N_ind. The page's "N_ind" button and the authorize button can both populate it.
- **The two Toaster mounts:** `layout.tsx` renders `<Toaster />` (root) AND `page.tsx` renders `<Toaster />` (page). The page-level one is the live host; the layout-level one is dormant. This is a known redundancy in the scaffold — keep both for parity, or remove the layout one.
- **The lint config is permissive** (`@typescript-eslint/no-explicit-any: off`, `no-unused-vars: off`, `prefer-const: off`, etc.). The seed route uses `any[]` for the `created` accumulator.
- **`recomputeClaimState` runs inside `/api/authorize`** — authorizing a claim updates its state if evidence has changed since the last verify. The /api/verify route is the explicit "lift the state" action, but authorize also lifts implicitly.
- **Eigenvalue sort order:** `participation-ratio.ts` sorts descending by `|λ|` (Gram matrix is PSD, so all ≥ 0). `heat-kernel.ts` sorts ascending (Laplacian spectrum, λ₀=0 first). Both use the same Jacobi algorithm body (duplicated for module independence).
- **CFL stability:** `dt = 0.5 / λ_max` where `λ_max = max(|eigenvalues(L)|)`. For the cycle graph, `λ_max ≤ 4` so `dt ≤ 0.125`. For the complete graph on N nodes, `λ_max = N` so `dt = 0.5/N`.
- **The seed is idempotent** — it deletes all 6 tables in dependency order (HeatKernelStep, CircuitBreaker, Authorization, NIndComputation, Evidence, Claim) before inserting the 3 demo claims.
- **`EvidenceItem.embedding` is R²⁰.** Default dimension 20 in `synthesizeEmbedding`. The seed passes `seed = 100 + i*17` for claim i (deterministic across runs).

---

## 13. The skill-format summary (TL;DR for an agent reproducing this)

1. **Create** a Next.js 16 + Prisma + SQLite + shadcn (new-york/neutral/lucide) project.
2. **Drop in** the 6-model Prisma schema, generate, push.
3. **Drop in** the 8 EIS modules (`src/lib/eis/`) — they are pure TypeScript with no external deps.
4. **Drop in** the 10 API routes (`src/app/api/`) — each sets `dynamic = "force-dynamic"` and JSON-(de)serialises the embedding/eigenvalues fields.
5. **Drop in** the 7 IVE panels (`src/components/ive/`) — they consume EIS types and shadcn primitives.
6. **Drop in** `page.tsx` (921 lines), `layout.tsx` (Geist fonts + Toaster), `globals.css` (OKLCH tokens).
7. **Run** `bun run dev`, click "Seed demo", verify the 3 demo claims appear and the 4 tabs render.
8. **The five theorems** are the spine: Evidence Bound, N_ind, Heat Kernel, State-Lattice Closure, Fail-Closed Circuit Breaker. Every panel + route names which theorem it implements. Do not strip the theorem annotations — they are the spec.

When this recipe is followed, the dashboard + digital twin reproduce TO THE LETTER.
