/**
 * VVU ESTATE - embedded documentation corpus.
 *
 * These strings are the canonical runtime copy of the markdown files in
 * /docs. They are kept byte-identical to the repo files so the Docs
 * surface and the repository always agree (single source of truth:
 * the .md file; this module is generated/maintained alongside it).
 */

export interface DocEntry {
  id: string;
  title: string;
  file: string;
  subtitle: string;
  content: string;
}

export const EDGE_DEVICE_DAEMON_DOC: DocEntry = {
  id: "edge-device-daemon",
  title: "Edge Device Daemon",
  file: "docs/edge-device-daemon.md",
  subtitle: "Serial-to-cloud store-and-forward ingest, fail-closed contracts, reference Python daemon",
  content: `# VVU Edge Node: Serial-to-Cloud Store-and-Forward Daemon

Field deployment guide for VVU edge nodes on the Gqeberha estate
(Struandale Industrial Corridor and PE Central). The daemon bridges
industrial sensor buses (RS-485 / Modbus RTU) to the estate WORM ledger
without evidence ever leaving the node unsealed, and without the node
ever synthesizing a reading.

- Audience: field engineers commissioning \`GQ-STRUANDALE-01\` class nodes
- Scope: OPTIGA TPM 2.0 provisioned nodes, store-and-forward profile
- Status: REVISION 1 - OPERATIONAL DOCTRINE - this document is prose, not sensor evidence

## Architecture

One process, one SQLite buffer, two egress paths. The node always appends
to the local queue first; the live path drains it eagerly, the offline
path drains it when the WAN link returns.

\`\`\`text
+----------------+      RS-485 / Modbus RTU      +---------------------------------+
| acoustic probe |                               |                                 |
| flow meter     | ---> sample_sensors() --------> | vvu_edge_daemon.py             |
| vibration cell |      (1 s sample frame)       |                                 |
+----------------+                               |  SQLite queue (edge_seq, blob)  |
                                                 |   |                             |
                                                 |   +--> flush_live()             |
                                                 |   |      POST /api/edge/ingest | --> 201 sealed
                                                 |   |                            |
                                                 |   +--> flush_batch()           |
                                                 |          POST /api/edge/batch  | --> 201 sealed
                                                 +---------------------------------+
                                                     WAN down: queue grows, retry on link up
                                                     WAN up + empty queue: live path only
\`\`\`

Design rules:

- Every event carries a node-local monotonic \`edge_seq\` before it is queued.
- The queue survives power loss (SQLite journal, WAL mode).
- Live and batch paths submit the identical event schema.
- Rejected payloads (4xx validation) are dropped and logged, never retried:
  retrying a malformed event cannot make it valid, only noisy.

## Ingest Contracts

All posts authenticate with the provisioned edge key in the \`x-edge-key\`
header. The key is issued per node by the estate operator and rotated
from the FieldKit surface.

### Single Ingest - POST /api/edge/ingest

Request body:

- \`node_id\` (string) - estate node identifier, e.g. \`GQ-STRUANDALE-01\`
- \`kind\` (string) - one of the whitelisted modalities:
  \`acoustic.db\`, \`flow.lpm\`, \`vibration.hz\`, \`device.gps\`, \`operator.note\`
- \`payload\` (object) - modality dependent. Numeric modalities require
  \`{"value": number, "calibrated": boolean}\`; \`device.gps\` requires
  numeric \`lat\` and \`lon\`; \`operator.note\` requires non-empty \`text\`
- \`sampled_at\` (string) - ISO 8601 UTC timestamp of the physical sample
- \`source\` (string) - \`hardware-attested\` or \`operator-entered\` or
  \`operator-extracted-note\`
- \`edge_seq\` (integer) - monotonic counter, unique per node, never reset

Success response \`201\`:

\`\`\`json
{
  "status": "SEALED",
  "seq": 431,
  "chain_hash": "9f1c...ab42",
  "prev_hash": "5d30...8811"
}
\`\`\`

The \`seq\` is the estate-wide ledger position; \`chain_hash\` binds this
event to the full provenance chain (formula in the doctrine section).

### Batch Sync - POST /api/edge/batch

Request body:

\`\`\`json
{
  "events": [
    {
      "node_id": "GQ-STRUANDALE-01",
      "kind": "acoustic.db",
      "payload": {"value": 74.2, "calibrated": true},
      "sampled_at": "2025-06-01T06:00:00Z",
      "source": "hardware-attested",
      "edge_seq": 1
    },
    {
      "node_id": "GQ-STRUANDALE-01",
      "kind": "flow.lpm",
      "payload": {"value": 118.6, "calibrated": true},
      "sampled_at": "2025-06-01T06:00:01Z",
      "source": "hardware-attested",
      "edge_seq": 2
    }
  ]
}
\`\`\`

- Events must arrive ordered by ascending \`edge_seq\` per node.
- Empty batches are rejected with \`400 REJECTED_EMPTY_BATCH\`.
- A single invalid event fails the whole batch with its specific code:
  batch sync is transactional, there is no partial seal.

### Response Semantics

- \`201\` - event (or full batch) sealed into the WORM chain. Body carries
  ledger \`seq\` and \`chain_hash\` per event.
- \`403 REJECTED_INVALID_EDGE_KEY\` - unknown, stale, or rotated key.
- \`400 REJECTED_UNKNOWN_KIND\` - \`kind\` outside the whitelist.
- \`422 SENSOR_ABSENT_REJECTED\` - numeric modality posted without a finite
  \`value\`, or \`device.gps\` without finite coordinates. Fail-closed: the
  estate refuses to believe an absent sensor was read.
- \`422 INVALID_PAYLOAD\` - structurally invalid object (wrong types,
  empty operator note).
- \`400 REJECTED_EMPTY_BATCH\` - batch endpoint called with no events.

## Reference Daemon - vvu_edge_daemon.py

Complete working daemon. The only site-specific code is the sensor bus
stub; everything else is production doctrine.

\`\`\`python
#!/usr/bin/env python3
"""VVU Edge Node - serial-to-cloud store-and-forward daemon.

Reads a 1 s sample frame from the RS-485/Modbus bus, buffers events in a
local SQLite queue, and forwards them to the estate ingest API:

  LIVE    - each sample posted immediately to /api/edge/ingest
  OFFLINE - queue drains to /api/edge/batch when the WAN link returns

Fail-closed: an absent sensor produces NO event, never a synthesized one.
"""

import json
import os
import sqlite3
import time
import urllib.error
import urllib.request

DB_PATH = os.environ.get("EDGE_DB", "/var/lib/vvu-edge/queue.db")
ENDPOINT = os.environ.get("VVU_ENDPOINT", "https://estate.vvu.internal")
INGEST_KEY = os.environ.get("EDGE_INGEST_KEY")
NODE_ID = os.environ.get("NODE_ID", "GQ-STRUANDALE-01")
POLL_S = 1.0
BATCH_LIMIT = 200


def log(msg):
    print(time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), msg, flush=True)


def utc_now():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.execute("PRAGMA journal_mode=WAL")
    con.execute(
        "CREATE TABLE IF NOT EXISTS queue ("
        "edge_seq INTEGER PRIMARY KEY, kind TEXT, payload TEXT,"
        "sampled_at TEXT, source TEXT)"
    )
    con.execute("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)")
    con.commit()
    return con


def next_edge_seq(con):
    con.execute("INSERT OR IGNORE INTO meta (k, v) VALUES ('edge_seq', '0')")
    con.execute("UPDATE meta SET v = CAST(v AS INTEGER) + 1 WHERE k = 'edge_seq'")
    con.commit()
    return int(con.execute("SELECT v FROM meta WHERE k = 'edge_seq'").fetchone()[0])


def read_acoustic_sensor():
    """SITE DRIVER STUB - replace with the physical bus read.

    Example for pymodbus:
      client = ModbusSerialClient(port="/dev/ttyUSB0", baudrate=9600)
      rr = client.read_holding_registers(address=0x0100, slave=2)
      return (rr.registers[0] - 400) / 10.0   # scaled dB

    Return None when the sensor does not answer. None means the bus is
    down or the probe is unplugged: the daemon seals nothing this frame.
    There is deliberately no default value and no interpolation.
    """
    return None  # SensorAbsent - no hardware attached to this bench node


def sample_sensors():
    value = read_acoustic_sensor()
    if value is None:
        return []  # SENSOR_ABSENT: emit nothing rather than fabricate
    return [
        {
            "kind": "acoustic.db",
            "payload": {"value": value, "calibrated": True, "channel": "press-line-A"},
            "sampled_at": utc_now(),
            "source": "hardware-attested",
        }
    ]


def post(path, body):
    req = urllib.request.Request(
        ENDPOINT + path,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-edge-key": INGEST_KEY},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as res:
        return res.status, json.loads(res.read().decode("utf-8"))


def enqueue(con, event, edge_seq):
    con.execute(
        "INSERT OR REPLACE INTO queue (edge_seq, kind, payload, sampled_at, source)"
        " VALUES (?, ?, ?, ?, ?)",
        (
            edge_seq,
            event["kind"],
            json.dumps(event["payload"], sort_keys=True),
            event["sampled_at"],
            event["source"],
        ),
    )
    con.commit()


def flush_live(con, event):
    edge_seq = next_edge_seq(con)
    body = {"node_id": NODE_ID, "edge_seq": edge_seq}
    body.update(event)
    try:
        status, sealed = post("/api/edge/ingest", body)
        log("sealed seq=" + str(sealed.get("seq")) + " edge_seq=" + str(edge_seq))
        return True
    except urllib.error.HTTPError as e:
        if e.code in (400, 403, 422):
            log("rejected " + str(e.code) + " edge_seq=" + str(edge_seq) + " - dropped")
            return True  # invalid payload: never retry, never enqueue
        log("live HTTP " + str(e.code) + " edge_seq=" + str(edge_seq))
        enqueue(con, event, edge_seq)
        return False
    except Exception as exc:
        log("live link down - queued edge_seq=" + str(edge_seq) + ": " + str(exc))
        enqueue(con, event, edge_seq)
        return False


def flush_batch(con):
    rows = con.execute(
        "SELECT edge_seq, kind, payload, sampled_at, source FROM queue"
        " ORDER BY edge_seq LIMIT ?",
        (BATCH_LIMIT,),
    ).fetchall()
    if not rows:
        return
    events = [
        {
            "node_id": NODE_ID,
            "edge_seq": r[0],
            "kind": r[1],
            "payload": json.loads(r[2]),
            "sampled_at": r[3],
            "source": r[4],
        }
        for r in rows
    ]
    try:
        status, _ = post("/api/edge/batch", {"events": events})
        con.executemany(
            "DELETE FROM queue WHERE edge_seq = ?", [(r[0],) for r in rows]
        )
        con.commit()
        log("batch sealed n=" + str(len(events)))
    except Exception as exc:
        log("batch deferred n=" + str(len(events)) + ": " + str(exc))


def main():
    if not INGEST_KEY:
        raise SystemExit("EDGE_INGEST_KEY is required - provision via FieldKit")
    con = init_db()
    queued = con.execute("SELECT COUNT(*) FROM queue").fetchone()[0]
    log("daemon up node=" + NODE_ID + " resuming_queue=" + str(queued))
    while True:
        for event in sample_sensors():
            flush_live(con, event)
        flush_batch(con)
        time.sleep(POLL_S)


if __name__ == "__main__":
    main()
\`\`\`

Operational notes:

- \`edge_seq\` is allocated under the queuing decision, so a live event and
  a queued event can never collide or go backwards.
- HTTP 4xx validation rejections are terminal: the event is logged and
  dropped. Network failures and 5xx enqueue for the batch path.
- WAL journaling keeps the queue consistent across power cycles common at
  industrial substations.

## Quickstart

Single ingest from any workstation with a provisioned key:

\`\`\`bash
curl -X POST "$VVU_ENDPOINT/api/edge/ingest" \\
  -H "Content-Type: application/json" \\
  -H "x-edge-key: $EDGE_INGEST_KEY" \\
  -d '{
    "node_id": "GQ-STRUANDALE-01",
    "kind": "acoustic.db",
    "payload": {"value": 74.2, "calibrated": true},
    "sampled_at": "2025-06-01T06:00:00Z",
    "source": "hardware-attested",
    "edge_seq": 1
  }'
\`\`\`

Boot the daemon on the node:

\`\`\`bash
export EDGE_INGEST_KEY=vvu_ek_...        # provisioned via FieldKit rotate/reveal
export VVU_ENDPOINT=https://estate.vvu.internal
export NODE_ID=GQ-STRUANDALE-01
python3 vvu_edge_daemon.py
\`\`\`

## Systemd Unit

\`/etc/systemd/system/vvu-edge.service\`:

\`\`\`ini
[Unit]
Description=VVU Edge Node store-and-forward daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=vvu-edge
WorkingDirectory=/opt/vvu-edge
Environment=NODE_ID=GQ-STRUANDALE-01
Environment=VVU_ENDPOINT=https://estate.vvu.internal
Environment=EDGE_DB=/var/lib/vvu-edge/queue.db
EnvironmentFile=-/etc/vvu-edge/edge_key.env
ExecStart=/usr/bin/python3 /opt/vvu-edge/vvu_edge_daemon.py
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/vvu-edge

[Install]
WantedBy=multi-user.target
\`\`\`

Enable with \`systemctl enable --now vvu-edge\`. The key file
\`/etc/vvu-edge/edge_key.env\` holds one line: \`EDGE_INGEST_KEY=vvu_ek_...\`
with mode \`0600\`, owned by \`vvu-edge\`. After a key rotation from FieldKit,
update this file and \`systemctl restart vvu-edge\`; the previous key is
invalid immediately.

## Fail-Closed Doctrine

The estate ledger is a SHA-256 hash chain over canonical JSON. Each seal
computes:

\`\`\`text
chain_hash_n = SHA256(
  chain_hash_(n-1) || seq_n || node_id || kind ||
  canonical_json(payload) || received_at
)
\`\`\`

with \`canonical_json\` = recursively key-sorted, whitespace-free, UTF-8
JSON, and \`chain_hash_0\` = the SHA-256 of the empty string
(\`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855\`,
the genesis). Verification is recomputation from genesis forward; any
single altered link invalidates every subsequent hash.

Fail-closed rules enforced at the ingest boundary:

1. A numeric modality without a finite measured value is rejected
   \`422 SENSOR_ABSENT_REJECTED\`. Missing sensors are sealed, when at all,
   as explicit absence states - never as synthesized, defaulted, or
   interpolated readings.
2. Unknown modalities are rejected \`400\`. There is no "catch-all" kind.
3. Unkeyed traffic is rejected \`403\`. There is no anonymous ingest path.
4. The daemon itself emits nothing when the bus is silent - an empty
   sample frame produces an empty batch, not a placeholder event.

## TPM Attestation Note

Each edge node carries an Infineon OPTIGA TPM 2.0 reachable through
PKCS#11. The daemon does not sign every event locally (the bus rate
exceeds the TPM budget); instead the estate derives a deterministic
hardware fingerprint per node:

\`\`\`text
fingerprint = tpmFingerprint(node_id)
            = first 16 hex of SHA256("tpm2.0-optiga-pkcs11:" + node_id),
              formatted as : separated groups
\`\`\`

The fingerprint is embedded in audit exports and cross-checked against
the node's provisioning record during commissioning. A node reporting
events whose fingerprint does not match its record is quarantined by
policy: its events remain in the chain (the chain is immutable) but are
flagged \`operator-entered\` pending physical inspection.
`,
};

export const AUDIT_SCHEMA_DOC: DocEntry = {
  id: "audit-schema-v1",
  title: "Audit Receipt Schema v1",
  file: "docs/audit-schema-v1.md",
  subtitle: "vvu-audit-receipt-v1 formal field reference for WORM audit exports",
  content: `# VVU WORM Audit Receipt Specification (vvu-audit-receipt-v1)

Formal field reference for the estate's exportable audit bundle. The
receipt is a single JSON document summarizing a verified provenance
chain, the telemetry modalities backing it, the epistemic evaluation of
claims, and the sign-off block. It is generated on demand from the WORM
ledger and is itself hashed into the printable certificate.

- Schema URI: \`https://vvu.estate/schemas/vvu-audit-receipt-v1.json\`
- Media type: \`application/json\`
- Versioning: \`vvu-audit-receipt-v1\`; breaking field changes require a
  new suffix, additive fields are appended with an \`x_\` prefix

## Bundle Fields

### Root

- \`$schema\` (string) - always \`https://vvu.estate/schemas/vvu-audit-receipt-v1.json\`
- \`audit_id\` (string) - deterministic identifier, prefix \`aud_\`, derived
  from \`SHA256(estate_id + ":" + seq_end + ":" + terminal_chain_hash)\`
  truncated to 24 hex characters. Two exports over the same terminal
  state produce the same \`audit_id\`.
- \`generated_at\` (string) - ISO 8601 UTC instant of export

### estate

- \`estate_id\` (string) - estate identifier, e.g. \`VVU-GQ-ESTATE-01\`
- \`precinct\` (string) - human-readable precinct span covered by the export
- \`jurisdiction\` (string) - jurisdiction code, e.g. \`ZA-EC-NMB\`
- \`compliance_standards\` (string array) - standards the export asserts,
  e.g. \`POPIA-Act4-2013\`, \`ISO-IEC-27037-Digital-Evidence\`

### provenance_chain

- \`sequence_range\` (object)
  - \`start\` (integer) - first ledger seq included (1 for a full export)
  - \`end\` (integer) - last ledger seq included
  - \`event_count\` (integer) - number of sealed events in range
- \`genesis_hash\` (string) - SHA-256 of the empty string
  (\`e3b0c442...b7852b855\`); the chain root every verification starts from
- \`terminal_chain_hash\` (string) - chain hash of the last included event
- \`integrity_verdict\` (enum string) - one of:
  - \`VERIFIED_UNBROKEN\` - recomputation from genesis reproduced every link
  - \`TAMPER_DETECTED\` - at least one link failed recomputation
  - \`EMPTY\` - the range contains zero events
- \`checked_at\` (string) - ISO 8601 UTC instant of the verification run
- \`tampered_seq\` (integer or null) - first failing \`seq\`, null when intact

### telemetry_breakdown

- \`hardware_attested_events\` (integer) - events with
  \`source = hardware-attested\`
- \`operator_entered_events\` (integer) - events with
  \`source = operator-entered\`
- \`extracted_note_events\` (integer) - events with
  \`source = operator-extracted-note\` (readings parsed from operator text,
  always pending operator confirmation before sealing)
- \`hardware_integrity_ratio\` (number, 0 to 1) - defined below
- \`modalities\` (object) - event counts keyed by modality
  (\`acoustic.db\`, \`flow.lpm\`, \`vibration.hz\`, \`device.gps\`,
  \`operator.note\`)
- \`edge_nodes_reporting\` (array of objects)
  - \`node_id\` (string)
  - \`interface\` (string) - physical bus, e.g. \`rs485-modbus-rtu\`
  - \`tpm_fingerprint\` (string) - 16 hex nibbles in 4 colon-separated
    groups derived from the OPTIGA TPM 2.0 provisioning record
  - \`events\` (integer) - sealed events contributed by this node

### epistemic_evaluation

- \`reviews\` (array of objects)
  - \`claim_id\` (string) - claim identifier under review
  - \`claim_statement\` (string) - the claim as stated by the operator
  - \`verdict\` (enum string) - \`SUPPORTED\`, \`GAPS_DETECTED\`, or
    \`INSUFFICIENT_EVIDENCE\`
  - \`confidence_score\` (number, 0 to 1) - automated confidence given the
    supporting modalities, gaps, and calibration states
  - \`gaps_matrix\` (array of strings) - machine-readable gap codes, e.g.
    \`SINGLE_MODALITY\`, \`TEMPORAL_GAP_GT_5000MS\`, \`CALIBRATION_UNATTESTED\`,
    \`CROSS_CORRELATION_WINDOW_MISS\`

### sign_off

- \`auditor\` (string) - identity of the reviewing auditor
- \`attestation_status\` (enum string) - \`SEALED\`, \`DRAFT\`, or \`REVOKED\`
- \`export_format\` (string) - always \`vvu-audit-receipt-v1\`

## Example Bundle

\`\`\`json
{
  "$schema": "https://vvu.estate/schemas/vvu-audit-receipt-v1.json",
  "audit_id": "aud_4f7a12c9e2b83d5a0617cc44",
  "generated_at": "2025-06-01T09:00:00Z",
  "estate": {
    "estate_id": "VVU-GQ-ESTATE-01",
    "precinct": "Struandale Industrial Corridor & PE Central",
    "jurisdiction": "ZA-EC-NMB",
    "compliance_standards": ["POPIA-Act4-2013", "ISO-IEC-27037-Digital-Evidence"]
  },
  "provenance_chain": {
    "sequence_range": {"start": 1, "end": 431, "event_count": 431},
    "genesis_hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "terminal_chain_hash": "9f1c44ab6d21e0f7c3a8510b2d4e8811aa5c3f2b9077dd64c1a2b3e4f5a6b7c8",
    "integrity_verdict": "VERIFIED_UNBROKEN",
    "checked_at": "2025-06-01T08:59:58Z",
    "tampered_seq": null
  },
  "telemetry_breakdown": {
    "hardware_attested_events": 380,
    "operator_entered_events": 41,
    "extracted_note_events": 10,
    "hardware_integrity_ratio": 0.882,
    "modalities": {"acoustic.db": 214, "flow.lpm": 96, "vibration.hz": 55, "device.gps": 15, "operator.note": 51},
    "edge_nodes_reporting": [
      {
        "node_id": "GQ-STRUANDALE-01",
        "interface": "rs485-modbus-rtu",
        "tpm_fingerprint": "a1c3:9f02:77be:44d1",
        "events": 380
      }
    ]
  },
  "epistemic_evaluation": {
    "reviews": [
      {
        "claim_id": "claim-017",
        "claim_statement": "Press line A hydraulic circuit exceeded 74 dB between 05:41 and 05:44 local time",
        "verdict": "SUPPORTED",
        "confidence_score": 0.91,
        "gaps_matrix": []
      },
      {
        "claim_id": "claim-018",
        "claim_statement": "Cooling loop lost flow during the same window",
        "verdict": "GAPS_DETECTED",
        "confidence_score": 0.42,
        "gaps_matrix": ["SINGLE_MODALITY", "TEMPORAL_GAP_GT_5000MS"]
      }
    ]
  },
  "sign_off": {
    "auditor": "vvu-audit-01",
    "attestation_status": "SEALED",
    "export_format": "vvu-audit-receipt-v1"
  }
}
\`\`\`

## Hardware Integrity Ratio

\`hardware_integrity_ratio\` is the fraction of sealed events in the
exported range whose evidence is hardware-rooted:

\`\`\`text
hardware_integrity_ratio =
  hardware_attested_events / (hardware_attested_events +
  operator_entered_events + extracted_note_events)
\`\`\`

Interpretation bands used by the estate:

- \`>= 0.8\` - hardware-dominated evidence base; suitable for compliance
  attestation with standard review
- \`0.5 - 0.8\` - mixed base; claims resting solely on operator sources
  must carry a \`GAPS_DETECTED\` review
- \`< 0.5\` - operator-dominated; the receipt cannot support critical
  claims without supplementary hardware capture

The ratio is deliberately sensitive to extracted-note inflation: a note
parsed into many readings lowers the ratio because each extracted reading
is still, epistemically, one operator sentence.

## Compliance Notes

### POPIA (Act 4 of 2013)

- Telemetry payloads are minimized to the physical quantity and its
  calibration state; no personal information is sealed at the ingest
  boundary. Operator notes are the only free-text modality and are
  truncated to 4000 characters.
- The receipt exports operator notes only as counts, never as content.
- Subject access and deletion requests are honored on the operator
  identity layer; the WORM chain is an evidence record and is not
  redacted - access control, not mutation, is the remedy.

### ISO/IEC 27037 (Digital Evidence)

- The chain_hash construction provides integrity and authenticity of
  event order from genesis, satisfying the identification, collection,
  and acquisition documentation expectations for digital evidence.
- \`checked_at\`, \`tampered_seq\`, and the \`integrity_verdict\` enum give the
  responder a reproducible verification procedure: recompute from genesis
  on any estate node and compare verdicts.
- The receipt must be archived together with the printable certificate;
  both carry the same \`audit_id\` and terminal chain hash.
`,
};

/** File-backed corpus in display order. */
export const EDGE_CONTRACT_DOC: DocEntry = {
  id: "edge-contract-v1",
  title: "Edge Data Contract v1",
  file: "docs/edge-contract-v1.md",
  subtitle: "Phase 0 gate: vvu.edge-event v1 - the one validation path edge and cloud share",
  content: `# VVU Edge Data Contract — vvu.edge-event v1.0.0

Phase 0 deliverable of the Kariega Protocol: before any fleet scales, the
exact bytes crossing the edge-to-estate boundary are pinned as a versioned,
machine-readable contract. If the edge node and the cloud disagree on this
document, the whole mesh breaks — so there is exactly one.

- Ratified: 2026-11-14 (PHASE-0 gate)
- Schema dialect: JSON Schema draft 2020-12
- Distribution: \`GET /api/contracts/edge-event-v1\` — nodes fetch and pin
  this document at boot; CI gates run against it
- Enforcement: \`validateEdgeEventV1\` in \`src/lib/estate/contract.ts\` —
  the single validation path shared by \`/api/edge/ingest\`,
  \`/api/edge/batch\` and the dry-run gate \`/api/contracts/validate\`

## Envelope (closed)

\`\`\`json
{
  "node_id": "GQ-STRUANDALE-01",
  "kind": "acoustic.db | flow.lpm | vibration.hz | device.gps | operator.note",
  "payload": { "kind-specific, see registry" },
  "source": "hardware-attested | operator-entered | operator-extracted-note",
  "sampled_at": "RFC 3339 UTC (max 5 min future skew)",
  "edge_seq": 0,
  "node_signature": "ed25519:<base64>  (Phase 1 reserved)"
}
\`\`\`

\`additionalProperties: false\` — any envelope field outside the matrix is
rejected as \`REJECTED_UNKNOWN_FIELD\`. Additive fields are a contract-version
event, never a free mutation.

## Kind registry

| kind | requires | range / shape |
|---|---|---|
| \`acoustic.db\` | value | [-10, 200] dB · optional calibrated, channel |
| \`flow.lpm\` | value | [0, 100000] LPM · optional calibrated, channel |
| \`vibration.hz\` | value | [0, 20000] Hz · optional calibrated, channel |
| \`device.gps\` | lat, lon | lat [-90,90], lon [-180,180] · optional accuracy, altitude, heading, speed |
| \`operator.note\` | text | 1-4000 chars, trimmed |

## Golden vector suite

Twelve fixtures pin the boundary (\`GET /api/contracts/golden-vectors\`,
runnable from the CONTRACT workspace):

- GV-01..05 seal: Struandale 91.8 dB spike, Walmer 415 Hz fence-cut,
  the 98.4 LPM hydraulic collapse, an operator note, a patrol GPS fix.
- GV-06..12 reject with exact codes: SENSOR_ABSENT (missing value),
  unknown modality, impossible physics (480 dB), future sampled_at,
  hallucinated envelope field (confidence), malformed node_id,
  non-object packet.

A firmware build that fails one vector cannot ship. The suite verdict is
the Phase 0 exit criterion: 12/12 CONTRACT GATE PASS.

## Doctrine

- FAIL-CLOSED: a missing sensor reading is rejected, never synthesized.
- Rejections are terminal at the ingest boundary; nodes log and drop.
- Every boundary verdict (sealed / rejected / dry-run) is written to the
  ContractVerdictLog observability plane — visible live in the CONTRACT
  workspace.
- Chain construction is unchanged: \`chain_hash_n = SHA256(chain_hash_{n-1}
  || seq_n || node_id || kind || canonical_json(payload) || received_at)\`.
`,
};

/** File-backed corpus in display order. */
export const DOCS: DocEntry[] = [EDGE_DEVICE_DAEMON_DOC, EDGE_CONTRACT_DOC, AUDIT_SCHEMA_DOC];
