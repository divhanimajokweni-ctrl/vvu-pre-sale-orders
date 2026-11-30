/**
 * #/kariega — KARIEGA VALUE TRANSFER content registry.
 *
 * Single source of truth for the Epistemic Runtime → Kariega transfer map:
 * which mechanisms add value, where they land in the investor memo, and what
 * stays out. The workspace renders this registry — strategy text cannot
 * drift from what the console displays because it IS what the console displays.
 *
 * DOCTRINE: this is strategy material, not evidence. Nothing here is bound
 * to sealed ledger verdicts; every panel carries the NOT-EVIDENCE chip.
 */

// ── headline stats ───────────────────────────────────────────────────────────

export const KARIEGA_STATS = [
  { label: "TRANSFERABLE MECHANISMS", value: "6", sub: "deployable upgrades, zero VVU noise" },
  { label: "LEDGER VERIFICATION", value: "O(log n)", sub: "MMR inclusion proofs replace linear replay" },
  { label: "AUTHORIZATION RULE", value: "FAIL-CLOSED", sub: "absence of evidence never grants permission" },
  { label: "LEFT OUT", value: "8", sub: "VVU-specific components — excluded deliberately" },
] as const;

// ── the six transfer cards (MAP tab) ─────────────────────────────────────────

export interface Transfer {
  id: string;
  n: string;
  title: string;
  tagline: string;
  body: string;
  memoTarget: string;
  chip: string;
  chipTone: "lime" | "amber" | "cyan";
}

export const TRANSFERS: Transfer[] = [
  {
    id: "nind",
    n: "01",
    title: "PARTICIPATION RATIO — N_ind",
    tagline: "The novelty edge no industrial MLOps competitor possesses",
    body:
      "Given a set of evidence embeddings, N_ind recovers the latent number of independent physical sources. Five sensors all reporting \u201cpressure drop\u201d with N_ind = 1.2 are one event through correlated noise. N_ind = 4.8 is genuine independent confirmation. Replaces the binary \u201ctwo sensors fired?\u201d check with a continuous confidence measure.",
    memoTarget: "Section 7 — new subsection under Dual-Witness Verification. One paragraph: formula, threshold, both verticals.",
    chip: "DISPATCH CONFIDENCE",
    chipTone: "lime",
  },
  {
    id: "pipeline",
    n: "02",
    title: "11-STEP ACCEPTANCE PIPELINE",
    tagline: "The WORM ledger, production-grade",
    body:
      "Schema validation \u2192 policy evaluation \u2192 PII redaction \u2192 RFC 8785 canonicalization \u2192 SHA-256 \u2192 fact ID \u2192 deterministic sequencing \u2192 sign \u2192 MMR insert \u2192 inclusion proof \u2192 WORM store. Strictly stronger than sign \u2192 hash \u2192 chain \u2192 IPFS, and the difference matters for court admissibility.",
    memoTarget: "Section 7 — replaces the current WORM Protocol description. The 11 steps, the MMR upgrade, the RFC 8785 guarantee.",
    chip: "COURT ADMISSIBILITY",
    chipTone: "cyan",
  },
  {
    id: "replay",
    n: "03",
    title: "REPLAY CERTIFICATES",
    tagline: "The \u201ccourt-ready\u201d claim, actually backed",
    body:
      "A signed, deterministic proof that feeding the same sensor data, the same policy version and the same model version through the system produces bit-identical output — same detection, same dispatch, same WORM entry. Not \u201ccourt-ready\u201d: mathematically provable by anyone holding the certificate and the MMR root.",
    memoTarget: "Section 7 — final element of the WORM/evidence section. Certificate structure, bit-identical claim, Isuzu audit + water balance application.",
    chip: "BIT-IDENTICAL REPLAY",
    chipTone: "lime",
  },
  {
    id: "failclosed",
    n: "04",
    title: "FAIL-CLOSED, FORMALIZED",
    tagline: "Theorem 5 (Circuit Breaker) — asserted principle becomes theorem",
    body:
      "Five failure modes with defined operational responses: evidence_lost, verification_failed, safety_violation, integrity_breach (N_ind drop), stale_evidence. The asymmetry: loss of evidence triggers loss of authorization. Kariega can only authorize on present, verified, fresh data — never on missing data.",
    memoTarget: "Section 13 (Risks) — preemption for \u201cwhat happens when a sensor fails?\u201d + Section 7 operational constraint on the dispatch engine.",
    chip: "RISK PREEMPTION",
    chipTone: "amber",
  },
  {
    id: "layers",
    n: "05",
    title: "THREE-LAYER SEPARATION",
    tagline: "The scaling architecture — 3 sites to 50 without becoming a monolith",
    body:
      "Cryptographic primitives (sign, hash, proof) must hold no business logic. The evidence layer never reimplements signing. The compliance layer never touches raw keys. At 50 sites across 9 provinces — OEM PPAP vs mine HSE vs water DWS — swap the policy module per jurisdiction, redeploy, done.",
    memoTarget: "Section 7 — the architectural constraint that makes Gate 3's \u201cplatform adapts without rebuilding\u201d exit criterion achievable.",
    chip: "GATE 3 ENABLER",
    chipTone: "cyan",
  },
  {
    id: "rfc8785",
    n: "06",
    title: "RFC 8785 CONSTRAINT",
    tagline: "One sentence that saves you in court",
    body:
      "No JSON.stringify() for hashing — only RFC 8785. Different Node versions produce different key orders for the same logical event; different key order \u2192 different hash \u2192 broken chain \u2192 inadmissible evidence. Canonicalization guarantees identical bytes on any hardware, OS or software version.",
    memoTarget: "Section 7 — one sentence in the WORM/evidence section. The engineering constraint most likely to be violated accidentally.",
    chip: "CHAIN INTEGRITY",
    chipTone: "lime",
  },
];

// ── 11-step acceptance pipeline (LEDGER tab) ─────────────────────────────────

export type StepStatus = "NEW" | "UPGRADE" | "HELD";

export interface PipelineStep {
  step: number;
  name: string;
  what: string;
  why: string;
  status: StepStatus;
}

export const ELEVEN_STEPS: PipelineStep[] = [
  {
    step: 1,
    name: "Schema validation",
    what: "Reject malformed events before they enter the ledger",
    why: "Prevents \u201cgarbage in, immutable garbage out\u201d",
    status: "NEW",
  },
  {
    step: 2,
    name: "Policy evaluation",
    what: "20 deterministic opcodes decide accept / reject / defer",
    why: "The policy is registered, not hardcoded — compliance rules update without redeploying",
    status: "NEW",
  },
  {
    step: 3,
    name: "PII redaction",
    what: "Strip faces / plates before canonicalization",
    why: "GDPR / POPIA compliance at the ingestion layer, not as an afterthought",
    status: "NEW",
  },
  {
    step: 4,
    name: "RFC 8785 canonicalization",
    what: "Key-order-independent JSON serialization",
    why: "Same data, different key order \u2192 same hash. This is what makes the chain verifiable by a third party",
    status: "UPGRADE",
  },
  {
    step: 5,
    name: "SHA-256",
    what: "Deterministic identity",
    why: "Already in Kariega",
    status: "HELD",
  },
  {
    step: 6,
    name: "Fact ID",
    what: "SHA-256(canonicalBytes) as the immutable identifier",
    why: "Already in Kariega — now with RFC 8785 guaranteeing determinism",
    status: "HELD",
  },
  {
    step: 7,
    name: "Sequence number",
    what: "Deterministic ordering — not Date.now()",
    why: "Two events at the same millisecond get a deterministic order. No clock skew across distributed edge nodes",
    status: "UPGRADE",
  },
  {
    step: 8,
    name: "Sign",
    what: "Ed25519 / KMS / IAM",
    why: "Already in Kariega",
    status: "HELD",
  },
  {
    step: 9,
    name: "MMR insert",
    what: "Merkle Mountain Range — not a linear chain",
    why: "THE UPGRADE. Linear hash chain verifies in O(n); MMR verifies in O(log n). At 50 sites \u00d7 50 cameras \u00d7 100 events/day the chain is 250,000 entries — linear verification is impractical for an auditor, MMR is not",
    status: "UPGRADE",
  },
  {
    step: 10,
    name: "Proof generation",
    what: "Inclusion proof — which MMR nodes to check",
    why: "The auditor gets a proof, not the entire chain. Verification in ~17 steps regardless of chain length",
    status: "NEW",
  },
  {
    step: 11,
    name: "WORM store",
    what: "S3 Object Lock, COMPLIANCE mode, 100-year retention",
    why: "af-south-1 with COMPLIANCE retention is what a South African court will accept — not IPFS, which is not reliable for compliance-grade storage",
    status: "UPGRADE",
  },
];

// ── participation ratio (N-IND tab) ──────────────────────────────────────────

export const NIND_WHAT = "Given a set of evidence embeddings — sensor readings, camera inferences, acoustic signals — N_ind recovers the latent number of independent sources. If 5 sensors all report \u201cpressure drop\u201d but N_ind = 1.2, they are all measuring the same physical event through correlated noise. If N_ind = 4.8, they are genuinely independent confirmations.";

export const NIND_FORMULA = "N_ind = (\u03a3 \u03bb\u1d62)\u00b2 / \u03a3 \u03bb\u1d62\u00b2  — the participation ratio of the eigenvalue spectrum of the evidence correlation matrix";

export const NIND_THRESHOLDS = [
  {
    range: "N_ind \u2265 2",
    verdict: "VERIFIED MULTI-SOURCE",
    action: "Independent physical confirmation — dispatch path authorized",
    tone: "lime" as const,
  },
  {
    range: "1.5 \u2264 N_ind < 2",
    verdict: "GREY ZONE",
    action: "Weak independence — operator review before any dispatch",
    tone: "amber" as const,
  },
  {
    range: "N_ind < 1.5",
    verdict: "SINGLE-SOURCE ARTIFACT",
    action: "Correlated noise — no auto-dispatch, operator review",
    tone: "red" as const,
  },
];

export const NIND_VERTICALS = [
  {
    vertical: "INDUSTRIAL",
    body:
      "Dual-witness verification upgrade: before auto-dispatch, compute N_ind across all sensor modalities at the site. N_ind \u2265 2 \u2192 verified threat. N_ind < 1.5 \u2192 likely single-source artifact \u2192 operator review. Replaces the binary \u201cVLM says breach AND sensors active\u201d with a continuous confidence measure.",
  },
  {
    vertical: "MUNICIPAL WATER",
    body:
      "Before flagging a suspected leak, compute N_ind across pressure, flow, acoustic and minimum-night-flow signals in the DMA. If N_ind < 2, the signals are correlated — one sensor feeding multiple channels through a faulty junction. Don't dispatch a crew. This directly reduces the false-alarm rate that kills municipal water-loss programs.",
  },
];

export const NIND_INVESTOR_LANGUAGE = "Kariega's dispatch engine doesn't ask \u201cdid two sensors fire?\u201d It asks \u201chow many independent physical sources does this evidence represent?\u201d The answer is a continuous number, not a boolean. This is the mathematical difference between a leak-detection alarm and a water-balance intelligence platform.";

// ── replay certificate (MEMO tab) ────────────────────────────────────────────

export const REPLAY_CERT_FIELDS = [
  { field: "projection", type: "string", meaning: "What was verified" },
  { field: "projectionHash", type: "string", meaning: "SHA-256 of the projection state" },
  { field: "factCount", type: "number", meaning: "How many facts were processed" },
  { field: "factRoot", type: "string", meaning: "MMR root after replay" },
  { field: "runtimeVersion", type: "string", meaning: "Which version of the system" },
  { field: "policyVersion", type: "string", meaning: "Which policy was active" },
  { field: "passed", type: "boolean", meaning: "Did the replay produce identical output?" },
  { field: "timestamp", type: "number", meaning: "Deterministic — not Date.now()" },
  { field: "signature", type: "string", meaning: "Signed over the canonical certificate" },
] as const;

export const REPLAY_APPLICATION = "When a plant manager asks to prove that press-line downtime on 14 March was caused by the tooling failure Kariega detected at 09:42:17, the answer is not \u201chere's a video clip\u201d. The answer: here is a ReplayCertificate proving that the exact same sensor data, the exact same policy version and the exact same model version produce the exact same detection, dispatch and WORM entry. Bit-identical. Deterministic. Verifiable by anyone with the certificate and the MMR root. That is the difference between \u201cthe AI said there was a problem\u201d and \u201chere is the proof that the AI had to say there was a problem, given those inputs\u201d. Applies to both the Isuzu audit and the municipal water balance report.";

// ── fail-closed matrix (DOCTRINE tab) ────────────────────────────────────────

export const FAILURE_MODES = [
  {
    mode: "evidence_lost",
    mechanism: "All evidence removed",
    kariega:
      "Edge node goes offline \u2192 all its camera events are no longer verifiable \u2192 dispatch authority for that site is suspended until reconnect + re-verification",
  },
  {
    mode: "verification_failed",
    mechanism: "Claim \u2192 FALSIFIED",
    kariega:
      "A \u201cconfirmed leak\u201d is re-examined and the field team finds no leak \u2192 the event is FALSIFIED \u2192 the water-balance report is corrected \u2192 the WORM chain records the correction (append-only, never delete)",
  },
  {
    mode: "safety_violation",
    mechanism: "Safety-critical lost clearance",
    kariega:
      "A mine site's gas sensor triggers \u2192 all non-safety dispatches are suspended \u2192 only emergency response is authorized",
  },
  {
    mode: "integrity_breach",
    mechanism: "N_ind dropped",
    kariega:
      "A sensor starts reporting correlated data (N_ind drops from 4.2 to 1.1) \u2192 that sensor is flagged \u2192 its evidence no longer counts toward dual-witness verification",
  },
  {
    mode: "stale_evidence",
    mechanism: "No refresh > 24h",
    kariega:
      "A municipal DMA hasn't had flow/pressure data in 24h \u2192 the water balance is marked STALE \u2192 no new leak claims can be generated from that DMA until telemetry resumes",
  },
];

export const FAILCLOSED_ASYMMETRY = "Loss of evidence \u2192 loss of authorization. Absence of evidence \u2260 grant permission.";
export const FAILCLOSED_FOOTNOTE = "Kariega can never accidentally authorize a dispatch, a leak claim, or an audit pass based on missing data. It can only authorize based on present, verified, fresh data.";

// ── three-layer separation (DOCTRINE tab) ────────────────────────────────────

export const LAYERS = [
  {
    layer: "CRYPTOGRAPHIC PRIMITIVE",
    kariega: "Ed25519 signing, SHA-256, RFC 8785, MMR",
    mustNot:
      "Have opinions about what it signs. No business logic. No \u201cthis event is a leak\u201d. Just: here's the signature, here's the hash, here's the proof.",
  },
  {
    layer: "EVIDENCE / CREDENTIAL",
    kariega: "Event packets, sensor readings, model inferences, WORM entries",
    mustNot:
      "Reimplement signing. No policy decisions. Just: here's the structured evidence, signed and stored.",
  },
  {
    layer: "COMPLIANCE / AUTHORIZATION",
    kariega: "Dispatch decisions, audit pass/fail, water-balance reporting, N_ind thresholds",
    mustNot:
      "Own the cryptographic primitives. No raw signing. Just: given this evidence, does it meet the policy? Authorize or block.",
  },
];

export const LAYERS_WHY =
  "At 3 sites a monolith survives. At 50 sites across 9 provinces — different municipal regulations, different compliance frameworks (OEM PPAP vs mine HSE vs water DWS), different hardware stacks — layer separation is what lets you swap the compliance layer for a new jurisdiction without touching the cryptographic layer or the evidence layer. It is the difference between \u201crebuild for each municipality\u201d (Gate 3's exit criterion says this must NOT happen) and \u201cswap the policy module, redeploy, done\u201d.";

// ── RFC 8785 constraint (LEDGER tab, above the JCS lab) ──────────────────────

export const RFC8785_SENTENCE =
  "All event canonicalization uses RFC 8785 (JSON Canonicalization Scheme), guaranteeing that the same logical event produces the same hash regardless of the edge node's hardware, OS, or software version. This is what makes the WORM chain verifiable by a third party who was not present at the time of the event.";

export const RFC8785_WHY =
  "If you hash a JSON event with JSON.stringify(), the key order depends on the JavaScript engine's internal object insertion order. Two edge nodes running different Node.js versions — or the same version with different code paths — can produce different key orders for the same logical event. Different key order \u2192 different hash \u2192 broken WORM chain \u2192 \u201cyour evidence is inadmissible because the hash doesn't match\u201d.";

// ── exclusions (MAP tab) ─────────────────────────────────────────────────────

export const EXCLUSIONS = [
  {
    component: "Ubuntu Pools / stokvel model",
    why: "Different commercial model. Kariega sells to industrial operators and municipalities, not community savings circles. The principle — cryptographic proof for community infrastructure — is the same; the product is different.",
  },
  {
    component: "Polygon Amoy / CircuitBreaker.sol",
    why: "Kariega is not a blockchain project. On-chain enforcement is a VVU-specific choice for financial compliance. Kariega's WORM is S3 Object Lock + MMR. Don't confuse the two in the investor memo.",
  },
  {
    component: "Lean 4 / CRAFT / ZK circuits",
    why: "Overkill for Kariega's current scope. MMR + RFC 8785 + SHA-256 is sufficient for court admissibility. ZK proofs are for financial privacy — not Kariega's problem.",
  },
  {
    component: "LINDIWE / 5-role SDD",
    why: "Internal development process. Good — but not an investor-facing claim. The investor cares that the code works, not that there is a 5-agent review process.",
  },
  {
    component: "FSCA / FICA / POPIA compliance docs",
    why: "VVU's financial regulatory requirements. Kariega's regulatory context is different: OEM audit standards, DWS No Drop reporting, mine HSA. Don't import VVU's compliance docs into Kariega's memo.",
  },
  {
    component: "Ubuntu Meta-Protocol framing",
    why: "VVU's branding. Kariega's branding is \u201cedge-first MLOps command-and-control\u201d. The Ubuntu principle is already in the Kariega memo; the Meta-Protocol narrative is not.",
  },
  {
    component: "AMD MI300X / ROCm",
    why: "The VVU stack uses AMD. Kariega's edge nodes use NVIDIA Jetson Orin. Different hardware, different optimization path. Don't conflate.",
  },
  {
    component: "$250K \u2192 $20M funding strategy",
    why: "VVU's funding plan. Kariega's plan is R8\u201312M (Gate 1) + R12\u201320M (Gate 2) with the specific investor list already in the memo. Different numbers, different structure.",
  },
];

// ── the one-paragraph investor memo addition (MEMO tab) ──────────────────────

export const MEMO_PLACEMENT = "INSERT INTO — Section 7 (Technical Foundation), directly after the WORM Protocol description.";

export const MEMO_PARAGRAPH = `Evidence Integrity Standard. All event ingestion follows an 11-step acceptance pipeline: schema validation, policy evaluation (20 deterministic opcodes), PII redaction, RFC 8785 canonicalization, SHA-256 identity, deterministic sequencing, Ed25519 signing, Merkle Mountain Range insertion, inclusion proof generation, and WORM storage (S3 Object Lock, COMPLIANCE mode, 100-year retention). The MMR structure provides O(log n) verification — an auditor verifying event #147,832 in a chain of 250,000 checks 17 hashes, not 250,000. Every authorization decision is backed by a ReplayCertificate: a signed, deterministic proof that feeding the same inputs through the same policy version produces bit-identical outputs. The system is fail-closed by construction: loss of evidence triggers loss of authorization. Absence of evidence never grants permission. Multi-sensor integrity is verified via the Participation Ratio (N_ind), which recovers the latent number of independent physical sources from a set of correlated sensor signals — replacing the binary "two sensors fired?" check with a continuous confidence measure that distinguishes genuine multi-source confirmation from single-source artifact.`;
