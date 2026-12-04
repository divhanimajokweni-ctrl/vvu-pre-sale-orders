/**
 * VVU ESTATE - Phase 1 exit-criterion oracle: verify-finding-schema.ts
 *
 * Run:  bun scripts/verify-finding-schema.ts
 *
 * Exercises the finding gate against the Phase 1 exit criteria. This is the
 * standalone verification oracle (same pattern as scripts/verify-chain.js) -
 * it exercises the SAME validator the API route uses, so a pass here is a
 * pass at the API boundary.
 *
 * PASS = the gate rejects every invalid shape and accepts every valid one.
 * Exit non-zero on any failure.
 */

import { chainEligible, validateFinding } from "../src/lib/estate/finding-schema";

const H64 = "a".repeat(64);
const F32 = "b".repeat(32);
const NOW = "2026-11-22T10:00:00.000Z";

function baseFinding(): Record<string, unknown> {
  return {
    finding_id: `f_${F32}`,
    schema_version: "0.1.0",
    claim: { statement: "Water meter WM-12 read 4,213 kL in October 2026.", scope: "WM-12, 2026-10" },
    asset_anchor: { asset_id: "WM-12", asset_type: "water_meter", location: "Struandale Plant, intake" },
    artifact: { hash: H64, hash_algorithm: "sha256", content_type: "application/json", size_bytes: 512, storage_ref: "s3://estate-artifacts/f1.bin" },
    method: { type: "direct_measurement", description: "Meter pulse counter readout", tool_id: "ESP32-WM12", tool_firmware: "1.4.2" },
    observer: { identity: "device:WM-12", type: "device", key_id: "k_2026_wm12" },
    timestamp: NOW,
    status: "candidate",
    provenance: { source_type: "measured", environment: "production" },
  };
}

let pass = 0;
let fail = 0;

function mustReject(label: string, finding: unknown, expectCode?: string) {
  const v = validateFinding(finding);
  if (v.ok) {
    console.error(`  FAIL  should have REJECTED: ${label}`);
    fail++;
    return;
  }
  if (expectCode && v.code !== expectCode) {
    console.error(`  FAIL  ${label}: expected code ${expectCode}, got ${v.code} (${v.reason})`);
    fail++;
    return;
  }
  console.log(`  PASS  rejected: ${label}  [${v.code}]`);
  pass++;
}

function mustAccept(label: string, finding: unknown) {
  const v = validateFinding(finding);
  if (!v.ok) {
    console.error(`  FAIL  should have ACCEPTED: ${label} - ${v.code}: ${v.reason}`);
    fail++;
    return;
  }
  console.log(`  PASS  accepted: ${label}`);
  pass++;
}

// ── MUST REJECT ─────────────────────────────────────────────────────────────

// 1. No artifact (the core Phase 1 exit criterion)
{
  const f: Record<string, unknown> = { ...baseFinding() };
  delete f.artifact;
  mustReject("finding with no artifact key", f, "MISSING_FIELD");
}
{
  const f = baseFinding();
  f.artifact = null;
  mustReject("finding with artifact=null", f, "INVALID_ARTIFACT");
}

// 2. Invalid artifact hash (not 64 hex)
{
  const f = baseFinding();
  (f.artifact as Record<string, unknown>).hash = "abc123";
  mustReject("artifact hash that is not 64 hex chars", f, "INVALID_ARTIFACT_HASH");
}

// 3. Simulated finding cannot be 'reproduced' (conditional rule 1 + 2)
{
  const f = baseFinding();
  f.status = "reproduced";
  f.provenance = { source_type: "simulated", environment: "production" };
  mustReject("simulated source with reproduced status", f, "SIMULATED_CANNOT_REPRODUCE");
}

// 3b. Simulated finding cannot even be 'captured' (Phase 0 lock)
{
  const f = baseFinding();
  f.status = "captured";
  f.provenance = { source_type: "simulated", environment: "test" };
  mustReject("simulated source with captured status (simulated locks to candidate)", f, "SIMULATED_LOCKED_TO_CANDIDATE");
}

// 4. Staging environment cannot be 'reproduced'
{
  const f = baseFinding();
  f.status = "reproduced";
  f.provenance = { source_type: "measured", environment: "staging" };
  mustReject("staging environment with reproduced status", f, "NON_PRODUCTION_CANNOT_REPRODUCE");
}

// 5. Reproduced status without cross_check
{
  const f = baseFinding();
  f.status = "reproduced";
  // no cross_check, no attestation, no reproduction block
  mustReject("reproduced status without cross_check", f, "REPRODUCED_WITHOUT_CROSS_CHECK");
}

// 5b. Reproduced with cross_check but missing reproduction block
{
  const f = baseFinding();
  f.status = "reproduced";
  f.provenance = {
    source_type: "measured",
    environment: "production",
    cross_check: { retest_observer: "agent:RETESTER-01", retest_timestamp: NOW, result: "reproduced" },
  };
  mustReject("reproduced without reproduction block", f, "REPRODUCED_WITHOUT_REPRODUCTION");
}

// 6. Unknown observer type
{
  const f = baseFinding();
  f.observer = { identity: "mystery", type: "unknown" };
  mustReject("invalid observer type", f, "INVALID_OBSERVER_TYPE");
}

// 7. Unknown top-level field (additionalProperties: false)
{
  const f = baseFinding();
  (f as Record<string, unknown>).confidence_score = 0.99;
  mustReject("unknown top-level field", f, "UNKNOWN_FIELD");
}

// 8. Bad finding_id format
{
  const f = baseFinding();
  f.finding_id = "not-a-valid-id";
  mustReject("malformed finding_id", f, "INVALID_FINDING_ID");
}

// 9. Bad timestamp
{
  const f = baseFinding();
  f.timestamp = "22/11/2026 10am";
  mustReject("non-ISO timestamp", f, "INVALID_TIMESTAMP");
}

// ── MUST ACCEPT ─────────────────────────────────────────────────────────────

// 10. Valid candidate finding (measured, production — not yet proven)
mustAccept("valid candidate finding (measured/production)", baseFinding());

// 10b. Valid SIMULATED candidate (demo-tagged, allowed at candidate level)
{
  const f = baseFinding();
  f.provenance = { source_type: "simulated", environment: "simulation" };
  mustAccept("valid simulated candidate (Phase 0 label)", f);
}

// 11. Valid reproduced finding with full proof chain
{
  const f = baseFinding();
  f.status = "reproduced";
  f.reproduction = { reproduced_by: "agent:RETESTER-01", reproduced_at: NOW, reproduction_artifact_hash: H64 };
  f.provenance = {
    source_type: "measured",
    environment: "production",
    attestation: {
      device_key_id: "k_2026_wm12",
      firmware_hash: H64,
      signed_payload: "c2lnbmVkLXBheWxvYWQ=",
      verification_result: "valid",
    },
    cross_check: {
      retest_observer: "agent:RETESTER-01",
      retest_timestamp: NOW,
      result: "reproduced",
      retest_artifact_hash: H64,
    },
  };
  mustAccept("valid reproduced finding with cross_check", f);

  // ── chain eligibility (the garbage-in guard) ──
  const e = chainEligible(f);
  if (e.eligible) { console.log("  PASS  chain-eligible: reproduced + production + attested + cross-checked"); pass++; }
  else { console.error(`  FAIL  full-proof finding should be chain-eligible: ${e.reason}`); fail++; }
}

// 12. Chain eligibility rejects valid-but-unproven findings
{
  const f = baseFinding(); // candidate, measured, production, no attestation
  const e = chainEligible(f);
  if (!e.eligible) { console.log(`  PASS  chain-ineligible: candidate -> "${e.reason}"`); pass++; }
  else { console.error("  FAIL  candidate finding must NOT be chain-eligible"); fail++; }
}

// 13. Chain eligibility rejects attestation=invalid
{
  const f = baseFinding();
  f.status = "reproduced";
  f.reproduction = { reproduced_by: "agent:RETESTER-01", reproduced_at: NOW };
  f.provenance = {
    source_type: "measured",
    environment: "production",
    attestation: { device_key_id: "k", verification_result: "invalid" },
    cross_check: { retest_observer: "agent:RETESTER-01", retest_timestamp: NOW, result: "reproduced" },
  };
  const e = chainEligible(f);
  if (!e.eligible) { console.log(`  PASS  chain-ineligible: invalid attestation -> "${e.reason}"`); pass++; }
  else { console.error("  FAIL  invalid attestation must NOT be chain-eligible"); fail++; }
}

console.log(`\nPHASE 1 ORACLE: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.error("EXIT CRITERION NOT MET - an invalid finding could be created, or a valid one was blocked.");
  process.exit(1);
}
console.log("EXIT CRITERION MET - an invalid finding cannot be created; simulated cannot leave candidate; only reproduced+production+attested+cross-checked is chain-eligible.");
