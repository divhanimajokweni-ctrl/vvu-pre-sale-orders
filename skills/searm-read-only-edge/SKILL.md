---
name: searm-read-only-edge
description: Enforces the SEARM read-only edge integration discipline for OT/IT safety. The edge node component must never write to, control, or interlock with PLCs, robots, BMS, MES, or any client system of record. It must only read signals via passive taps/exports. Use this skill whenever the agent is implementing an edge integration, choosing a PLC tap method, designing a Modbus/OPC-UA/DNP3 reader, or considering any feature that writes back to a client system. Also trigger when the user mentions "edge node", "PLC", "Modbus", "OPC-UA", "DNP3", "BMS", "MES", "SCADA", "passive tap", "read-only", "OT/IT", "air gap", "change management", "safety checklist", or any industrial protocol integration. This skill rejects any architecture that writes to, controls, or interlocks with a client's operational technology.
---

# SEARM Skill 9 · Read-Only Edge Integration & OT/IT Safety

## The Hard Boundary

The SEARM edge node component is, and must remain, **strictly read-only**. It does not write to PLCs. It does not control robots. It does not interlock with BMS (Building Management Systems) or MES (Manufacturing Execution Systems). It does not issue setpoints, commands, acknowledgements, or control signals of any kind to the client's operational technology. It only reads — via passive taps, file exports, OPC-UA subscriptions in read-only mode, Modbus polling in read-only function codes (03 Read Holding Registers, 04 Read Input Registers — never 05, 06, 10, 16).

This is not a "preference" or a "best practice". It is the single most important safety constraint in the entire SEARM product, because the moment SEARM writes to a client's OT, SEARM becomes a participant in the client's safety-critical control loop — and that is a category of risk SEARM is not designed to bear.

## Why This Exists

Industrial operational technology is the place where software meets physics in the most direct way possible. A wrong command to a PLC can:

- Open a valve that should stay closed, flooding a treatment plant
- Trip a breaker that disables life-support equipment
- Send a robot arm into a worker's path
- Shut down a manufacturing line at a cost of $10,000/minute
- Trigger a chain of interlocks that cascades into a regional incident

In regulated environments — water utilities, power generation, pharmaceutical manufacturing, mining, healthcare facilities — OT systems are subject to:

- **Safety instrumented systems (SIS)** — IEC 61511, which requires formal safety case analysis for any change
- **Change management** — every modification requires review, approval, and rollback plan
- **IT/OT segmentation** — the OT network is air-gapped or strictly firewalled from the IT network
- **Cybersecurity standards** — IEC 62443, NERC CIP, which restrict what may connect to OT

A vendor who shows up with a software product that wants to "write to your PLC to optimise it" is asking the client to violate their own safety case. The answer is no. SEARM does not optimise. SEARM observes and proves. The edge node taps, reads, signs, and appends to its own chain — and never touches the client's control loop.

The pilot agreements reflect this. The client's safety, IT/OT security, and change-management checklists are enforced *before* activation. SEARM does not negotiate these away.

## When To Apply

Apply this skill whenever you are:

- Implementing or modifying an edge integration
- Choosing a protocol (Modbus TCP, OPC-UA, DNP3, MQTT, file export, serial tap)
- Reviewing a PR that touches the edge node component
- Considering any feature that "writes back" to the client system
- Designing the edge node deployment (where does it run, what network is it on, what firewall rules)
- Discussing pilot activation with a client (enforcing the safety checklist)
- Reviewing an OPC-UA subscription (verify it is read-only)
- Reviewing a Modbus poll list (verify only read function codes are used)

## How To Apply

### The Three Hard Rules

1. **Read-only function codes only.** Modbus: only function codes 03 (Read Holding Registers) and 04 (Read Input Registers). Never 05 (Write Single Coil), 06 (Write Single Register), 0F (Write Multiple Coils), 10 (Write Multiple Registers). OPC-UA: only subscriptions with `AccessLevel: CurrentRead`. Never `CurrentWrite`. DNP3: only Class 0/1/2/3 polling (reads). Never Direct Operate, Operate, or Select-Operate.

2. **Passive taps preferred.** Where possible, the edge node does not even connect directly to the PLC. Instead, it taps a mirror port on the PLC's switch, reads a database export, parses a CSV file dropped by the SCADA system, or subscribes to an MQTT topic the SCADA publishes. The closer SEARM is to "we are reading a file someone else dropped", the safer.

3. **No interlocks, no acknowledgements, no control.** SEARM does not send "ack" messages to the SCADA. It does not raise alarms that the SCADA must clear. It does not hold a relay open or closed. It does not participate in any feedback loop, even a non-safety-critical one. The SCADA does not know SEARM exists; SEARM knows the SCADA only through what it observes.

### Acceptable Integration Patterns

| Pattern | Read-only? | Acceptable |
|---|---|---|
| Modbus TCP, function code 03 (Read Holding Registers) | ✓ | Yes |
| Modbus TCP, function code 04 (Read Input Registers) | ✓ | Yes |
| Modbus TCP, function code 06 (Write Single Register) | ✗ | **No — forbidden** |
| OPC-UA subscription, `AccessLevel: CurrentRead` | ✓ | Yes |
| OPC-UA subscription, `AccessLevel: CurrentWrite` | ✗ | **No — forbidden** |
| OPC-UA method call (writing to a method) | ✗ | **No — forbidden** |
| DNP3 Class 0/1/2/3 polling | ✓ | Yes |
| DNP3 Direct Operate / Operate / Select-Operate | ✗ | **No — forbidden** |
| MQTT subscription to a topic the SCADA publishes | ✓ | Yes (preferred — passive) |
| MQTT publish to a topic the SCADA subscribes to | ✗ | **No — forbidden** |
| Database read-only replica (Postgres read replica, etc.) | ✓ | Yes |
| Database direct connection with read-only role | ✓ | Yes (with care) |
| Database direct connection with read-write role | ✗ | **No — forbidden** |
| File drop (SCADA drops a CSV/XML/JSON to a shared folder; SEARM reads it) | ✓ | Yes (preferred — maximally passive) |
| Network tap (SPAN/mirror port, packet capture) | ✓ | Yes (preferred — zero footprint on the OT network) |
| Serial tap (RS-485 Y-cable, read-only) | ✓ | Yes (with hardware review) |

### The OPC-UA Subscription Review

OPC-UA is the most common modern industrial protocol, and it has a foot-gun: a subscription can be configured to write back. The agent must verify, for every OPC-UA subscription:

```python
# Pseudo-code review checklist
for node in subscription.nodes:
    assert node.access_level & AccessLevel.CurrentRead
    assert not (node.access_level & AccessLevel.CurrentWrite)
    # If the node has a "Write" method, do not subscribe to it
    # If the node has a "Command" data type, do not subscribe to it
```

If any node in the subscription allows writes, the subscription is rejected until the node is removed or its access level is restricted.

### The Modbus Poll List Review

Modbus function codes are a single byte. The poll list (which registers to read) must be reviewed to confirm only read function codes are used:

```python
# Pseudo-code review checklist
for poll in modbus_poll_list:
    assert poll.function_code in (3, 4)  # Read Holding Registers, Read Input Registers
    # Function codes 5, 6, 15, 16 are writes — forbidden
    # Function codes 1, 2 are reads (coils, discrete inputs) — also acceptable
```

### The Network Topology

The edge node runs on the **OT network**, not the IT network. It connects to the PLCs via the OT network. It does not bridge the OT network to the IT network — the chain file is exported (via a one-way data diode if available, or via a controlled file transfer) to the IT network for further processing. The IT network cannot reach back into the OT network.

```
   OT Network (air-gapped or firewalled from IT)
   ┌──────────────────────────────────────┐
   │  PLC1 ──┐                              │
   │  PLC2 ──┼── SEARM Edge Node            │
   │  BMS  ──┤    (reads only, signs,       │
   │  SCADA──┘     appends to local chain)  │
   └─────────────────┬──────────────────────┘
                     │
                     │  One-way export
                     │  (data diode or
                     │   controlled file
                     │   transfer)
                     ▼
   IT Network
   ┌──────────────────────────────────────┐
   │  SEARM IVE Dashboard                  │
   │  Verifier                             │
   │  Long-term chain storage              │
   └──────────────────────────────────────┘
```

The data diode (or controlled file transfer) is the hardware enforcement of read-only. The OT network cannot receive packets from the IT network. The chain file flows out; nothing flows back.

### The Pilot Activation Checklist

Before activating a SEARM edge node at a client site, the following must be signed off:

- [ ] **Client safety review** — the client's safety engineer has reviewed the integration and confirmed it does not affect any safety instrumented function
- [ ] **IT/OT security review** — the client's OT security lead has reviewed the network topology, firewall rules, and confirmed no new IT→OT paths are opened
- [ ] **Change management** — the integration is logged in the client's change management system, with a rollback plan ("unplug the SEARM edge node; the OT system continues to operate exactly as before")
- [ ] **Read-only verification** — the integration is reviewed by SEARM engineering to confirm only read function codes / read-only subscriptions / passive taps are used
- [ ] **Pilot agreement signed** — the pilot agreement (which includes the read-only clause, the liability clause, the data-ownership clause) is signed by both parties
- [ ] **Operator briefing** — the client's operators are briefed on what SEARM is, what it does, what it does not do, and how to disconnect it if they have any concerns

SEARM does not activate until every box is ticked. There is no "we'll fix it in production" exception.

### What's Forbidden

1. **Writing to a PLC.** Ever. For any reason. Even if the client asks. Even if it would be "more efficient". Even if the operator is on the phone saying "just close the valve".
2. **Sending commands to a robot.** Even non-safety-critical ones (e.g., "go to home position"). SEARM is not a robot controller.
3. **Interlocking with the BMS.** SEARM does not raise alarms the BMS must clear. SEARM does not hold relays. SEARM does not participate in interlocks.
4. **Modifying the SCADA's configuration.** SEARM does not add tags, change setpoints, or modify screen layouts in the SCADA. The SCADA does not know SEARM exists.
5. **Bridging IT and OT.** SEARM does not run a service that accepts connections from the IT network into the OT network. The chain file is exported; the IT network cannot reach in.
6. **Auto-recovery that affects OT.** If SEARM fails, the OT system continues to operate exactly as before. There is no SEARM-driven recovery, no SEARM-driven fallback, no SEARM-driven alarm.

## Worked Examples

### Example 1 — Modbus integration

**Bad:**
```js
// Read the current setpoint, then "optimise" it
const current = await modbus.readHoldingRegister(40100);
const optimised = current * 0.95;
await modbus.writeSingleRegister(40100, optimised);  // FORBIDDEN
```

**Good:**
```js
// Read the current setpoint, sign it, append to chain — never write back
const current = await modbus.readHoldingRegister(40100);
await chain.append({
  type: 'TELEMETRY',
  source: 'plc_tap_modbus_N02',
  metrics: { setpoint_40100: current },
  timestamp: new Date().toISOString(),
});
// No write. The PLC's setpoint is unchanged. SEARM has recorded what it observed.
```

### Example 2 — OPC-UA subscription

**Bad:**
```js
// Subscribe to a node and write back if the value is "wrong"
const session = await opcua.createSession(url);
const subscription = await session.createSubscription(...);
await subscription.monitor({ nodeId: 'ns=2;s=Setpoint' }, ...);
// Later, if value is wrong:
await session.write({ nodeId: 'ns=2;s=Setpoint', value: { value: correctedValue } });  // FORBIDDEN
```

**Good:**
```js
// Subscribe to read-only nodes only
const session = await opcua.createSession(url, {readOnly: true});
const subscription = await session.createSubscription(...);
for (const node of readNodes) {
  // Verify each node's access level before subscribing
  const attrs = await session.read({ nodeId: node.nodeId, attributeId: AttributeIds.AccessLevel });
  if (attrs.value.value & AccessLevel.CurrentWrite) {
    throw new Error(`Node ${node.nodeId} allows writes — refusing to subscribe`);
  }
  await subscription.monitor(node, ...);
}
// No write call ever. The session is read-only by configuration and by review.
```

### Example 3 — File drop integration (preferred)

**Best (maximally passive):**
```js
// The SCADA drops a CSV file every minute to a shared folder
// SEARM reads the file, signs the values, appends to chain, deletes the file
// (or moves it to an archive folder)

const file = await fs.readFile('/shared/scada_export/latest.csv');
const readings = parseCsv(file);
for (const r of readings) {
  await chain.append({
    type: 'TELEMETRY',
    source: 'scada_csv_export',
    metrics: r,
    timestamp: new Date().toISOString(),
  });
}
await fs.rename('/shared/scada_export/latest.csv', `/shared/scada_export/archive/${Date.now()}.csv`);
```

This is preferred because:

- SCADA does not know SEARM exists (it just drops files)
- No Modbus/OPC-UA connection from SEARM to the OT network
- No risk of a write-back bug
- File-based audit trail (the archived CSVs are themselves evidence)
- Easy to disconnect (just stop reading the folder)

## Test Checklist

- [ ] No Modbus write function codes (5, 6, 0F, 10) appear anywhere in the edge code
- [ ] No OPC-UA `write` calls appear anywhere in the edge code
- [ ] No DNP3 Direct Operate / Operate / Select-Operate commands appear anywhere
- [ ] The OPC-UA session is created with `readOnly: true` and every node is verified read-only before subscription
- [ ] The edge node runs on the OT network and does not bridge to the IT network
- [ ] The chain file is exported to the IT network via a one-way mechanism (data diode or controlled file transfer)
- [ ] The pilot activation checklist is signed by the client's safety, OT security, and change-management leads before activation
- [ ] Disconnecting the SEARM edge node has no effect on the client's OT system (verified by integration test)

## Related Skills

- **Skill 1 (No-Primitives Law)** — read-only discipline is part of not inventing values.
- **Skill 2 (Local-First)** — the edge node runs locally on the OT network, no cloud dependency.
- **Skill 5 (Dual-Licensing)** — client-specific PLC schemas live in the private repo.
- **Skill 7 (Fail-Closed Monitoring)** — defines what happens when the edge node stops receiving data.
- **Skill 11 (POPIA/GxP)** — the edge node produces an independent evidence copy outside the GxP boundary.

## The One-Liner

> *SEARM observes. SEARM proves. SEARM does not control. The SCADA does not know we exist; we know the SCADA only through what we read.*
