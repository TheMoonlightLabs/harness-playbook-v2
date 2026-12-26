# 03. Plan → Implement → Independent-Critic Loops

> **TL;DR:** The same LLM context that wrote a bug is statistically biased to rationalize it away. Separating **planning**, **implementation**, and **cold independent critique**—backed by deterministic automated gates (`scripts/critic_gate.mjs`)—catches security sinks, missing tests, and edge-case regressions before they ever hit `main`.

## 1. Why Self-Review in the Same Context Fails

In Anthropic's *Building Effective Agents*, the **Evaluator-Optimizer** pattern separates the generator from the evaluator. In autonomous coding harnesses (Claude Code, Pi subagents, OpenHands), this distinction is critical:

1. **Confirmation Bias in Attention:** Once an agent spends 10 turns building a Cloudflare Worker or CLI, its context is saturated with its own design justifications. Asking it "looks good?" in the same thread produces rubber-stamped approvals.
2. **Silent Failure Modes:** Agents routinely ship:
   - Swallowed errors (`catch (e) {}` returning `200 OK` or empty arrays)
   - Unbounded `fetch()` calls missing `AbortSignal.timeout()` or SSRF IPv6/private-IP guards
   - Unbounded `request.text()` / `request.json()` without 413 byte caps
   - Source files added without corresponding unit tests
   - Accidental hardcoded tokens or debug endpoints

## 2. The Three-Phase Loop

```
┌──────────────┐      ┌──────────────────┐      ┌────────────────────────┐
│  1. PLAN     │ ───▶ │  2. IMPLEMENT    │ ───▶ │  3. INDEPENDENT CRITIC │
│              │      │                  │      │                        │
│ • Goal       │      │ • Surgical edits │      │ • Cold reviewer context│
│ • Owned paths│      │ • Real tests     │      │ • Deterministic gate   │
│ • Test spec  │      │ • Zero-dep check │      │   (critic_gate.mjs)    │
└──────────────┘      └──────────────────┘      └───────────┬────────────┘
       ▲                                                    │
       └────────────── Fix concrete findings ◀──────────────┘
```

### Phase 1: Plan (Externalized)
Write a concise milestone plan to `CHECKLIST.json` before touching code. Define the exact files to create/edit and the exact verification command (`node --test`, `python3 -m unittest`).

### Phase 2: Implement (Tight Feedback)
Make surgical edits and run real tests after each logical unit. Never wait until 15 files are written to run the first test.

### Phase 3: Independent Critic (Cold Context + Automated Gate)
Run **both**:
1. **Deterministic static gate (`scripts/critic_gate.mjs`)** — zero-cost, 100% reproducible check for empty catches, hardcoded secrets, unguarded `fetch()`, monolithic files (>600 lines), and untested source files:
   ```bash
   node scripts/critic_gate.mjs /path/to/repo
   node scripts/critic_gate.mjs /path/to/repo --strict --json
   ```
2. **Cold `reviewer` subagent** — spawned with `context: "fresh"` (no implementation history), given only the repo path, diff, and acceptance criteria, instructed to hunt concrete bugs, security sinks, and missing edge cases.

## 3. Wiring the Critic Loop into Pi (`extensions/harness_guard.mjs`)

Install `extensions/harness_guard.mjs` into your Pi harness via `install_pi_extension`:
- Exposes `harness_critic_gate` as a first-class tool so you can gate any directory before `github_push_workspace` or `cf_deploy_worker_file`.
- Exposes `harness_context_budget` to audit repo context weight on demand.
- Zero external dependencies—pure Node.js 22 built-ins (`node:fs`, `node:path`).
