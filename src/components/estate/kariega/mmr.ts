/**
 * Merkle Mountain Range — the step-9 upgrade the Kariega memo needs.
 *
 * Production semantics (matches the Epistemic Runtime acceptance pipeline):
 *  - append-only: leaves sealed in event order, equal-height peaks merge
 *    immediately (parent = H(left ‖ right), older mountain on the left)
 *  - inclusion proof = sibling path up the containing mountain + the peak
 *    folds needed to rebuild the bagged root
 *  - proof verification is O(log n); linear chain replay is O(n)
 *
 * Used by the #/kariega MMR lab to demonstrate the 250,000-event argument:
 * an auditor checks ~17–24 hashes, not the whole chain.
 */

import { sha256Hex } from "./crypto";

export interface MmrNode {
  hash: string;
  height: number;
  left: MmrNode | null;
  right: MmrNode | null;
  /** index of the first leaf covered by this subtree */
  start: number;
  /** number of leaves covered (always 2^height for full subtrees) */
  count: number;
}

export type ProofEntry =
  | { kind: "sibling"; side: "L" | "R"; hash: string }
  | { kind: "right-peak"; hash: string }
  | { kind: "left-peak"; hash: string };

export interface Mmr {
  peaks: MmrNode[];
  /** bagged root: sequential left-to-right fold over peaks — the value an auditor pins */
  root: string;
  leafCount: number;
  /** total nodes in the structure (leaves + internal) */
  nodeCount: number;
}

/** Deterministic synthetic event leaf — lab only, never fed into the real ledger. */
export function leafHash(i: number): string {
  return sha256Hex(`kariega-mmr-lab:event:${i}`);
}

/** Append n leaves to an empty MMR. */
export function buildMmr(n: number): Mmr {
  const peaks: MmrNode[] = [];
  let nodeCount = 0;
  for (let i = 0; i < n; i++) {
    const leaf: MmrNode = { hash: leafHash(i), height: 0, left: null, right: null, start: i, count: 1 };
    peaks.push(leaf);
    nodeCount++;
    // merge equal-height neighbours: older (left) + newer (right)
    while (peaks.length >= 2 && peaks[peaks.length - 2].height === peaks[peaks.length - 1].height) {
      const right = peaks.pop()!;
      const left = peaks.pop()!;
      peaks.push({
        hash: sha256Hex(left.hash + right.hash),
        height: left.height + 1,
        left,
        right,
        start: left.start,
        count: left.count + right.count,
      });
      nodeCount++;
    }
  }
  let root = "";
  if (peaks.length === 1) {
    root = peaks[0].hash;
  } else {
    // bag: fold left-to-right, taller (older) peaks first
    let acc = peaks[0].hash;
    for (let i = 1; i < peaks.length; i++) {
      acc = sha256Hex(acc + peaks[i].hash);
    }
    root = acc;
  }
  return { peaks, root, leafCount: n, nodeCount };
}

/**
 * Inclusion proof for leaf idx.
 * Entry order encodes the exact sequential fold the verifier must replay:
 * [left peaks ascending] → [sibling path up the mountain] → [right peaks ascending].
 */
export function inclusionProof(mmr: Mmr, idx: number): { entries: ProofEntry[]; peakIndex: number } {
  const { peaks } = mmr;
  let peakIndex = -1;
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i];
    if (idx >= p.start && idx < p.start + p.count) {
      peakIndex = i;
      break;
    }
  }
  if (peakIndex < 0) throw new Error("leaf index outside MMR");

  const entries: ProofEntry[] = [];
  // left peaks, ascending peak order — verifier bags them sequentially first
  for (let j = 0; j < peakIndex; j++) {
    entries.push({ kind: "left-peak", hash: peaks[j].hash });
  }
  // sibling path up the containing perfect mountain → reproduces peaks[peakIndex].hash.
  // Walked top-down, but the fold replays bottom-up — emit in replay order.
  const siblings: ProofEntry[] = [];
  let node = peaks[peakIndex];
  let localIdx = idx - node.start;
  let size = node.count;
  while (size > 1) {
    const half = size / 2;
    if (localIdx < half) {
      siblings.push({ kind: "sibling", side: "R", hash: node.right!.hash });
      node = node.left!;
    } else {
      siblings.push({ kind: "sibling", side: "L", hash: node.left!.hash });
      node = node.right!;
      localIdx -= half;
    }
    size = half;
  }
  for (let j = siblings.length - 1; j >= 0; j--) entries.push(siblings[j]);
  // right peaks, ascending peak order — folded in after the containing peak
  for (let j = peakIndex + 1; j < peaks.length; j++) {
    entries.push({ kind: "right-peak", hash: peaks[j].hash });
  }
  return { entries, peakIndex };
}

/**
 * Verify an inclusion proof against the bagged root.
 * The sequential fold is NOT re-associative, so the verifier replays the
 * exact build order: bag(left peaks) → fold in the containing peak →
 * fold in right peaks.
 */
export function verifyProof(leaf: string, entries: ProofEntry[], root: string): boolean {
  // phase 1: sequential bag over left peaks (ascending order)
  let acc: string | null = null;
  let cur = leaf;
  for (const e of entries) {
    if (e.kind === "left-peak") {
      acc = acc === null ? e.hash : sha256Hex(acc + e.hash);
    } else if (e.kind === "sibling") {
      cur = e.side === "R" ? sha256Hex(cur + e.hash) : sha256Hex(e.hash + cur);
    }
  }
  // phase 2: fold the containing peak (reproduced from the sibling path)
  const withPeak = acc === null ? cur : sha256Hex(acc + cur);
  // phase 3: sequential fold over right peaks (ascending order)
  let rootCandidate = withPeak;
  for (const e of entries) {
    if (e.kind === "right-peak") {
      rootCandidate = sha256Hex(rootCandidate + e.hash);
    }
  }
  return rootCandidate === root;
}

/** popcount for proof-length analytics */
export function popcount(n: number): number {
  let c = 0;
  let v = n;
  while (v > 0) {
    c += v & 1;
    v = Math.floor(v / 2);
  }
  return c;
}

/** Worst-case MMR inclusion proof length for an n-leaf chain: mountain height + peak folds. */
export function maxProofLength(n: number): number {
  if (n <= 1) return 0;
  return Math.floor(Math.log2(n)) + popcount(n) - 1;
}
