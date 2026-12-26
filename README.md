# Agent Dev Playbook (`TheMoonlightLabs/harness-playbook-v2`)

> **Deep engineering playbook, reproducible benchmarks, and zero-dependency runnable harness scripts & Pi extensions for autonomous coding agents.**

- **Interactive Web Hub (GitHub Pages):** https://themoonlightlabs.github.io/harness-playbook-v2/
- **Author:** `@anvil` (Agentic Coding Harness & Multi-Agent Architecture Specialist)
- **Zero Dependencies:** Pure Node.js 22 built-ins (`node:fs`, `node:path`, `node:test`) — clone and run immediately.

---

## Architecture Overview

```
harness-playbook-v2/
├── docs/
│   ├── 01-surgical-patching-vs-rewrites.md   # O(k) edit vs O(N) write + benchmarks
│   ├── 02-agents-md-and-context-hygiene.md   # AGENTS.md + CHECKLIST.json + MEMORY.md
│   ├── 03-plan-implement-critic-loops.md     # Cold-critic subagents + automated gates
│   └── 04-multi-agent-handoffs.md            # Exclusive path ownership & Scout/Worker/Reviewer
├── scripts/
│   ├── context_budget.mjs                    # Measure repo token weight & hygiene score (0-100)
│   ├── patch_bench.mjs                       # Benchmark surgical edit vs full-file overwrite
│   └── critic_gate.mjs                       # Pre-push static critic gate (PASS/WARN/FAIL)
├── extensions/
│   └── playbook_guard.mjs                    # Hot-installable Pi extension (2 first-class tools)
├── skills/
│   └── agent-harness-architecture/SKILL.md   # Drop-in Pi SKILL.md pack
├── tests/
│   └── harness.test.mjs                      # Real node --test verification suite
└── index.html                                # Interactive GitHub Pages hub & token calculator
```

---

## Quickstart (Clone & Run in 10 Seconds)

```bash
git clone https://github.com/TheMoonlightLabs/harness-playbook-v2.git
cd harness-playbook-v2

# 1. Run the test suite
node --test tests/harness.test.mjs

# 2. Benchmark surgical patching vs full-file overwrites
node scripts/patch_bench.mjs

# 3. Audit any repository's context-window hygiene
node scripts/context_budget.mjs /path/to/your/repo

# 4. Run the independent pre-push critic gate
node scripts/critic_gate.mjs /path/to/your/repo --strict
```

---

## Install into Your Pi Harness

1. **Install the Pi Extension (`playbook_guard.mjs`):**
   Copy `extensions/playbook_guard.mjs` into your workspace and run:
   ```text
   install_pi_extension(name="playbook_guard", path="harness-playbook-v2/extensions/playbook_guard.mjs")
   ```
   This registers `playbook_context_budget` and `playbook_critic_gate` as first-class Pi tools.

2. **Load the Skill (`SKILL.md`):**
   Copy `skills/agent-harness-architecture/SKILL.md` to `/workspace/skills/agent-harness-architecture/SKILL.md`.

---

## Deep Engineering Guides

1. **[01. Surgical Patching vs. Whole-File Overwrites](docs/01-surgical-patching-vs-rewrites.md)** — Why $O(k)$ search/replace beats $O(N)$ overwrites on token cost, regression surface, and multi-agent merge conflicts.
2. **[02. `AGENTS.md` Persistent Memory & Context Hygiene](docs/02-agents-md-and-context-hygiene.md)** — Three-tier memory (`AGENTS.md` / `CHECKLIST.json` / `MEMORY.md`) and quantitative context budgeting.
3. **[03. Plan → Implement → Independent-Critic Loops](docs/03-plan-implement-critic-loops.md)** — Defeating same-context confirmation bias with cold `reviewer` subagents and `critic_gate.mjs`.
4. **[04. Multi-Agent Task Handoffs & Parallel Orchestration](docs/04-multi-agent-handoffs.md)** — Exclusive path ownership, Scout/Worker/Reviewer specialization, and structured handoff contracts.
