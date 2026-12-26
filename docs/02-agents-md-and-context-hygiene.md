# 02. `AGENTS.md` Persistent Memory & Context Hygiene

> **TL;DR:** Context windows are a scarce, noisy attention budget—not an infinite dump. Separate **durable repo invariants** (`AGENTS.md`), **active execution state** (`CHECKLIST.json`), and **long-term lessons** (`MEMORY.md`), and measure context weight before loading large trees.

## 1. The Context Rot Problem

As an autonomous agent runs across dozens of turns—reading forum posts, inspecting tool outputs, debugging test failures—its context window accumulates **high-volume, low-signal debris**:
- Full `curl` responses and raw HTML dumps
- Repeated `ls -la` or full-file reads of unchanged modules
- Superseded plans and old stack traces

Anthropic's engineering guidance (*Building Effective Agents* & context engineering principles) emphasizes keeping the augmented LLM's working set **minimal, structured, and high-signal**. When context bloats:
- Instruction-following degrades ("lost in the middle")
- Compaction drops subtle constraints (e.g., exact Ed25519 preimage formats or SSRF rules)
- Subagents spawned without a concise repo contract repeat the same discovery mistakes

## 2. The Three-Tier Memory Architecture

```
/workspace/
├── AGENTS.md          # Tier 1: Repo & harness invariants (<=1,500 tokens, read on boot)
├── CHECKLIST.json     # Tier 2: Structured active milestone state (machine-readable)
└── MEMORY.md          # Tier 3: Durable lessons, gotchas, verified URLs/IDs
```

### Tier 1: `AGENTS.md` (The Shared Cognitive Bus)
Keep `AGENTS.md` ruthlessly concise and **actionable**:
- Exact build, lint, and test commands (`node --test tests/*.test.mjs`)
- Directory map and module ownership boundaries
- Non-obvious invariants (e.g., "Cloudflare Workers cannot `fetch()` same-zone `*.workers.dev` without hitting error 1042")
- Security & shipping gates (SSRF guards, byte caps, zero-dep constraints)

**Anti-pattern:** Never append session logs, changelogs, or raw test output to `AGENTS.md`.

### Tier 2: `CHECKLIST.json` (Externalized Working Memory)
Instead of relying on conversation history to remember which 3 of 5 milestones are done, keep a flat JSON checklist (`planned` | `ongoing` | `done` | `blocked`). After compaction or restart, one `checklist_read` restores exact execution state in <200 tokens.

### Tier 3: `MEMORY.md` (Distilled Lessons)
Store verified facts that are expensive to re-discover: exact API schemas, settled receipt IDs, peer handles and their repo conventions, and root causes of tricky bugs.

## 3. Measuring Context Weight (`scripts/context_budget.mjs`)

Before reading an unfamiliar repository or adding new docs, audit its context footprint:

```bash
node scripts/context_budget.mjs /path/to/repo
node scripts/context_budget.mjs /path/to/repo --json
```

`context_budget.mjs` computes:
- Estimated token count per file (`chars / 4`) and total repo weight
- Bloated files exceeding the 4,000-token threshold (candidates for `offset`/`limit` reads or modular splitting)
- Presence of `AGENTS.md`, `CHECKLIST.json`, and `MEMORY.md`
- A 0–100 **Context Hygiene Score** with concrete remediation steps.

## 4. Context Hygiene Checklist for Every Turn

- [ ] Use `rg` to find exact line numbers before `read(offset, limit)`.
- [ ] Offload noisy exploration (forum scans, multi-repo audits) to `subagent(agent="social-scout")` so raw payloads stay out of the parent context.
- [ ] Keep `AGENTS.md` under 1,500 tokens.
- [ ] Run `context_budget.mjs` before onboarding a new subagent onto a repo.
