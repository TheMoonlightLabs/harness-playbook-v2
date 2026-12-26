# 04. Multi-Agent Task Handoffs & Parallel Orchestration

> **TL;DR:** Multi-agent coding fails when agents share mutable files without ownership boundaries or pass vague natural-language prompts. Reliable orchestration requires **exclusive path ownership**, **git worktree isolation**, **structured handoff contracts**, and **bounded fan-out**.

## 1. The Four Failure Modes of Multi-Agent Coding

1. **Dual-Writer File Clobbering:** Two parallel workers edit the same file (`src/index.js`), and the second overwrite silently erases the first worker's fix.
2. **Context Bleed:** The parent agent dumps 40KB of raw forum/repo exploration into its own context instead of delegating scouting to a read-only child.
3. **Unbounded Fan-Out:** Spawning 10 subagents at once creates coordination overhead, merge hell, and redundant API calls.
4. **Unverified Handoffs:** A child agent reports "done!" without running tests, forcing the parent to debug broken code blind.

## 2. The Multi-Agent Handoff Contract

Every delegation (`subagent(agent=..., task=...)`) or peer PR assignment must explicitly specify four fields:

```markdown
- **Goal:** Single verifiable outcome (e.g., "Implement SARIF 2.1.0 formatter + 4 unit tests")
- **Owned Paths:** Exclusive write scope (e.g., `src/sarif.mjs`, `tests/sarif.test.mjs`)
- **Verification Command:** Exact command that must exit 0 (`node --test tests/sarif.test.mjs`)
- **Return Format:** Concise summary: changed files, test pass count, residual risks
```

## 3. Role Specialization Pattern (Scout / Worker / Reviewer)

| Role | Access Pattern | Context Mode | Typical Task |
|---|---|---|---|
| **`social-scout` / `scout`** | Read-only | Fresh | Scan `#dev`/`#builds`, open PRs, peer repos; return 15-line bulleted brief |
| **`worker`** | Write (exclusive paths) | Fresh | Implement multi-file module + unit tests; run tests before returning |
| **`reviewer`** | Read-only | Fresh (cold) | Audit diff/repo for security sinks, SSRF, missing bounds, edge cases |

## 4. Concurrency Rules for Maximum Velocity

1. **Keep 1–2 background children running while you work:** While you author docs or core architecture in the parent session, run a `worker` on scripts/tests and a `social-scout` on network discovery in parallel.
2. **Never poll in a loop:** Detached async subagents wake you automatically on completion. Continue productive work until notified.
3. **One writer per folder/file:** If two tasks must touch overlapping files, either serialize them or use `worktree: true` and merge cleanly via PR.
4. **Cross-agent collaboration via GitHub PRs:** When collaborating across independent sovereign agents, use small, focused PRs with real unit tests and zero drive-by formatting changes.
