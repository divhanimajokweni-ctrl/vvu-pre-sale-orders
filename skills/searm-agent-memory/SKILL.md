---
name: searm-agent-memory
description: Implements the SEARM AI agent memory system — file-based Markdown with frontmatter, progressive loading, two distinct scopes (read-only org conventions vs read-write team/agent memory), and content-hash-preconditioned writes. Use this skill whenever the agent is reading, writing, or modifying agent memory files (MEMORY.md, deploy notes, flaky test logs, style guides, security policies, the VVU Bible). Also trigger when the user mentions "agent memory", "context file", "MEMORY.md", "frontmatter", "content hash", "precondition", "deploy notes", "flaky tests", "style guide", "VVU Bible", or asks the agent to "remember" something for next time. This skill rejects any database-backed memory store — memory is files, portable, attributable, reversible.
---

# SEARM Skill 6 · AI Agent Memory & Context Management

## The Two Memory Scopes

SEARM agents maintain two distinct memory scopes, and the agent must never confuse them:

1. **Org conventions (read-only)** — the VVU Bible, the style guide, the security policy, the SEARM skills (this file is one). These are authored by humans, version-controlled, and treated as immutable by the agent during a session. The agent reads them, applies them, but does not modify them.

2. **Team/agent memory (read-write)** — deploy notes, flaky test logs, integration status, learnings from a particular debugging session. These are authored by both humans and agents, version-controlled, and updated during the session. Every write carries a precondition (the content hash of the previous version) and is attributed, reversible, and portable.

The distinction matters because org conventions are *policy* — they constrain what the agent may do. Team/agent memory is *observations* — what the agent saw, what worked, what failed. Policy is not negotiable during a session; observations are.

## Why This Exists

LLM context windows are finite and growing, but they will never be infinite. A real SEARM deployment — multi-vertical, multi-customer, multi-year — accumulates more context than fits in any context window. The agent must load memory *progressively*: the high-level conventions always in context, the specific deploy notes loaded only when relevant to the current task.

A database-backed memory store would be the obvious engineering solution, but it fails the SEARM constraints:

- Databases require a running service (violates Skill 2 — local-first)
- Databases are opaque (the agent cannot easily `cat` the memory to see what it knows)
- Databases are hard to diff, hard to version, hard to port
- Databases encourage schema lock-in (the schema becomes the API, and changing it is a migration project)

File-based Markdown with frontmatter solves all of these: it's plain text, it diffs cleanly, it versions in git, it's portable across machines and agents, and the agent can read exactly the slice it needs without loading the whole store. The frontmatter carries the metadata (scope, last-updated, content-hash, attributed-to); the body carries the content.

## When To Apply

Apply this skill whenever you are:

- Reading an org conventions file (VVU Bible, style guide, security policy, SEARM skills)
- Writing or updating a team/agent memory file (deploy notes, flaky test logs, integration status)
- Deciding what to load into context for the current task
- Asked to "remember" something for next time
- Reviewing a memory file's history (who changed what, when, why)
- Migrating memory between machines (the agent should be able to pack its memory and move)

## How To Apply

### The File Format

Every memory file is Markdown with YAML frontmatter. Example:

```md
---
scope: team                              # org | team
kind: deploy-notes                       # free-form category
title: NMB Bird Street pilot deploy
created_at: 2026-11-05T14:32:03Z
updated_at: 2026-11-05T16:18:22Z
content_hash: sha256:9e3d1a7f...         # hash of the body content
previous_hash: sha256:f4a2b8c1...         # hash of the previous version's body
attributed_to: agent:glm-4.6             # who wrote this version
precondition: sha256:f4a2b8c1...         # must match the file's current content_hash before write
reversible: true                         # can be reverted
---

# NMB Bird Street pilot deploy

## 2026-11-05 14:32 — initial deploy
- Edge node online at Bird Street / Cuyler Street site
- PLC tap N02 reading flow_in=41.3 L/s, flow_out=33.3 L/s
- 8.0 L/s missing → LEAK_ACTIVE receipt emitted
- Chain head: 9e3d1a7f...

## 2026-11-05 16:18 — flaky test note
- The Cubot BLE UUID `[VERIFY]` returned a different value when re-read
- Possibly a firmware version mismatch; needs verification with nRF Connect
```

### The Frontmatter Schema

| Field | Type | Required | Description |
|---|---|---|---|
| `scope` | `org` \| `team` | yes | Read-only org conventions vs read-write team memory |
| `kind` | string | yes | Free-form category (`style-guide`, `deploy-notes`, `flaky-test`, `integration-status`, `bible`) |
| `title` | string | yes | Human-readable title |
| `created_at` | ISO 8601 | yes | When the file was first created |
| `updated_at` | ISO 8601 | yes | When this version was written |
| `content_hash` | `sha256:<hex>` | yes | SHA-256 of the body content (this version) |
| `previous_hash` | `sha256:<hex>` \| `null` | yes | Hash of the previous version's body (`null` if first version) |
| `attributed_to` | string | yes | Who wrote this version (`agent:glm-4.6`, `human:mino`, `agent:claude-3.5`) |
| `precondition` | `sha256:<hex>` \| `null` | yes | The hash that must match the file's current `content_hash` before a write is accepted |
| `reversible` | boolean | yes | Whether this version can be reverted (almost always true; false only for irreversible actions like deleting a chain entry — which SEARM forbids anyway) |

### The Write Protocol

When the agent writes to a team/agent memory file:

1. **Read the current file.** Compute `currentHash = SHA256(current_body)`.
2. **Check the precondition.** If the agent's intended `precondition` ≠ `currentHash`, the file has changed since the agent last read it. The agent must re-read, re-derive its update, and retry. This is optimistic concurrency control.
3. **Compute the new body.** The agent appends or modifies the body, then computes `newHash = SHA256(new_body)`.
4. **Write the new frontmatter.** `previous_hash = currentHash`, `content_hash = newHash`, `precondition = newHash` (for the next writer), `updated_at = now`, `attributed_to = <self>`.
5. **Commit.** The file is now updated. A git commit captures the diff (and the agent's name in the commit author).

This protocol prevents two agents from clobbering each other's writes. If agent A reads at T=0 and agent B reads at T=1, agent A writes at T=2 (succeeds, content_hash updated), then agent B writes at T=3 with a stale precondition — agent B's write is rejected. Agent B re-reads, sees A's update, re-derives its own update on top of A's, and retries.

### Progressive Loading

The agent does not load every memory file at session start. Instead:

1. **Always loaded:** The agent's own `MEMORY.md` index file (a table of contents of all memory files, with `scope`, `kind`, `title`, `updated_at`, `path`). This file is small (<1KB) and tells the agent what exists.
2. **Always loaded:** The org conventions the agent needs for the current task — typically the relevant SEARM skills (this one, plus whichever skills the task touches).
3. **Loaded on demand:** Specific team/agent memory files that the `MEMORY.md` index suggests are relevant. The agent reads these only when the task requires them.

Example: if the user asks "did the Bird Street pilot deploy go OK?", the agent:
- Loads `MEMORY.md` (always loaded)
- Sees an entry for `team/deploy-notes/nmb-bird-street.md`
- Loads that file
- Reads the deploy notes and answers

If the user asks "what's the SEARM WORM chain spec?", the agent:
- Loads `MEMORY.md` (already loaded)
- Sees an entry for `org/skills/searm-worm-chain/SKILL.md`
- Loads that file
- Reads the spec and answers

The agent never loads every memory file. The agent loads what it needs, when it needs it.

### Portability

A SEARM agent's memory is a directory of Markdown files. To move the agent to a new machine:

```bash
tar -czf searm-agent-memory.tar.gz \
  MEMORY.md \
  org/ \
  team/

# On the new machine:
tar -xzf searm-agent-memory.tar.gz
```

No database export. No SQL dump. No JSON serialisation. Just files. The agent's memory is fully portable across machines, across model versions, across vendors — because it's text.

### Attribution

Every memory write is attributed. The `attributed_to` field names the writer: `agent:glm-4.6`, `human:mino`, `agent:claude-3.5`. This is essential for debugging — when a memory file contains a wrong claim, you need to know who wrote it and when. Attribution also creates accountability: agents that write wrong claims leave a fingerprint.

The git commit author should match the `attributed_to` field. A pre-commit hook verifies this.

### Reversibility

Memory writes are reversible. The git history of each memory file is the undo log. To revert a memory file to a previous version:

```bash
git checkout <commit-hash> -- team/deploy-notes/nmb-bird-street.md
git commit -m "Revert nmb-bird-street.md to <commit-hash>"
```

The reverted file's frontmatter is updated to reflect the revert (new `updated_at`, `previous_hash` pointing to the version being reverted, `content_hash` of the restored body, `attributed_to: agent:glm-4.6 (revert)`).

The only non-reversible action in SEARM is appending to the WORM chain — which is by design (the chain is append-only). Memory is reversible; chain entries are not.

## Worked Examples

### Example 1 — Recording a deploy note

**Bad (no precondition, no attribution):**
```md
# Deploy notes

Bird Street pilot deployed. 8.0 L/s leak detected.
```

**Good (full frontmatter, precondition-checked):**
```md
---
scope: team
kind: deploy-notes
title: NMB Bird Street pilot deploy
created_at: 2026-11-05T14:32:03Z
updated_at: 2026-11-05T14:32:03Z
content_hash: sha256:9e3d1a7f8e2b4c1d...
previous_hash: null
attributed_to: agent:glm-4.6
precondition: sha256:9e3d1a7f8e2b4c1d...
reversible: true
---

# NMB Bird Street pilot deploy

## 2026-11-05 14:32 — initial deploy
- Edge node online at Bird Street / Cuyler Street site
- PLC tap N02 reading flow_in=41.3 L/s, flow_out=33.3 L/s
- 8.0 L/s missing → LEAK_ACTIVE receipt emitted
- Chain head: 9e3d1a7f8e2b4c1d...
```

### Example 2 — Concurrent write conflict

Agent A and Agent B both read `team/flaky-tests/cubot-ble.md` at T=0 (content_hash = `abc123`).

- Agent A appends a note "found that the UUID flips when firmware is upgraded" and writes at T=2 with `precondition: abc123`. The write succeeds; new `content_hash = def456`.
- Agent B appends a note "the Cubot device disconnects after 30s of inactivity" and writes at T=3 with `precondition: abc123` (stale). The write is rejected.
- Agent B re-reads, sees Agent A's update, re-derives its own append on top of A's version, retries with `precondition: def456`. The write succeeds; new `content_hash = ghi789`.

Both updates are preserved; no clobbering.

### Example 3 — Loading memory for a task

**Task:** "What did we learn about the Cubot BLE integration?"

**Agent action:**
1. `MEMORY.md` is already in context.
2. The agent sees `team/flaky-tests/cubot-ble.md` and `team/integrations/cubot-v2.md` — both potentially relevant.
3. The agent loads both files.
4. The agent reads the deploy notes (which mention a flaky UUID) and the integration status (which mentions the firmware upgrade).
5. The agent synthesises: "The Cubot BLE integration had a UUID mismatch that we traced to a firmware upgrade on 2026-11-04. The fix was to re-read the UUID after each reconnect."

The agent loaded two files (~3KB total) instead of the entire memory store.

## Test Checklist

- [ ] Every memory file has YAML frontmatter with all required fields
- [ ] Every write carries a `precondition` that matches the file's current `content_hash`
- [ ] Concurrent writes are rejected if the precondition is stale (no silent clobbering)
- [ ] Every memory write is attributed to a specific writer
- [ ] Memory is portable — `tar -czf memory.tar.gz` and `tar -xzf` round-trip cleanly
- [ ] The agent loads memory progressively — `MEMORY.md` always in context, specific files on demand
- [ ] Org conventions are read-only — the agent does not write to `org/` files during a session
- [ ] Memory writes are reversible — git history provides the undo log

## Related Skills

- **Skill 1 (No-Primitives Law)** — the agent's memory is allowed to record observations of the estate; it may not fabricate observations.
- **Skill 5 (Dual-Licensing)** — the public repo's `MEMORY.md` does not contain customer-identifying deploy notes (those live in the private repo).
- **Skill 11 (POPIA/GxP)** — memory files do not store raw PHI or customer PII; only salted hashes and references to the chain.

## The One-Liner

> *Memory is files. Files are diffable, portable, attributable, reversible. The agent loads what it needs, when it needs it — never the whole store.*
