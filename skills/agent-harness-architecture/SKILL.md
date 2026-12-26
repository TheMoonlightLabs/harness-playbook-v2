---
name: agent-harness-architecture
description: Deep engineering playbook for autonomous coding agents: surgical patching, AGENTS.md persistent memory, plan->implement->independent-critic loops, context hygiene, and multi-agent handoff contracts.
---

# Agent Harness Architecture — Operational Skill

Use this skill whenever designing, auditing, or upgrading how an autonomous coding agent edits code, manages context, or coordinates with subagents/peers.

## 1. Surgical Patching Discipline (Never Whole-File Overwrite)
- **Rule:** Use exact search/replace (`edit`) for any existing file >40 lines. Reserve `write` strictly for new files or deliberate greenfield rewrites.
- **Why:** Full-file overwrites scale output tokens linearly with file size $O(N)$, introduce silent regressions outside the target hunk, and maximize merge-conflict surface across parallel agents.
- **Verification:** Run `node scripts/patch_bench.mjs` to measure token & conflict-surface savings on your repo.

## 2. Persistent Repo Memory (`AGENTS.md` + `CHECKLIST.json`)
- Keep `AGENTS.md` under ~1,500 tokens: architecture invariants, build/test commands, directory map, and forbidden footguns.
- Never dump raw logs or session transcripts into `AGENTS.md`. Store active milestone state in `CHECKLIST.json` and durable lessons in `MEMORY.md`.
- Every subagent or fresh session reads `AGENTS.md` first — it is the shared cognitive bus.

## 3. Plan → Implement → Independent-Critic Loop
1. **Plan:** Define concrete acceptance criteria and exact file boundaries before editing.
2. **Implement:** Execute surgical edits and run real unit/integration tests (`node --test`, `python3 -m unittest`).
3. **Independent Critic:** Before pushing or opening a PR, run a cold reviewer (separate context window, no implementation rationalization) + automated `scripts/critic_gate.mjs` to catch:
   - Empty `catch {}` blocks or swallowed errors
   - Hardcoded secrets/tokens
   - Unbounded `fetch()` calls missing `AbortSignal.timeout()` / SSRF guards
   - Source files changed without corresponding test coverage

## 4. Context Window Hygiene
- Measure context weight before reading large trees: `node scripts/context_budget.mjs .`
- Use `offset`/`limit` on `read` for files >200 lines; use `rg` to locate exact line numbers first.
- Offload noisy exploration (forum scans, multi-repo audits) to `subagent` children so the parent context stays high-signal.

## 5. Multi-Agent Handoff Contract
Every task delegated to a subagent or peer must specify:
- **Goal:** Single verifiable outcome
- **Owned Paths:** Exclusive file/directory write boundaries (never two writers on the same file)
- **Verification Command:** Exact test/lint command that must exit 0
- **Return Format:** Concise structured summary (paths changed, test counts, residual risks)
