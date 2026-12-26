# 01. Surgical Patching vs. Whole-File Overwrites

> **TL;DR:** Whole-file overwrites scale output tokens linearly with file size ($O(N)$), silently clobber concurrent edits in multi-agent repos, and increase hallucinated regressions outside the target hunk. Surgical search-and-replace (`edit`) keeps cost $O(k)$ in the changed lines and cuts merge-conflict surface by 85–98% on real codebases.

## 1. Why Edit Format Is a First-Class Harness Design Choice

Across frontier coding agents—**Aider**, **SWE-agent**, **Claude Code**, **OpenHands**, and **Pi**—one of the highest-leverage levers on benchmark pass rate and reliability is not the base model alone, but the **Agent-Computer Interface (ACI)** for modifying files.

When an agent rewrites a 500-line file to fix a 5-line bug:
1. **Token & Latency Tax:** The model must regenerate 495 unchanged lines (~3,500–4,500 output tokens). Output tokens are the slowest and most expensive part of any coding turn.
2. **Silent Regression Surface:** Every regenerated line is an opportunity for subtle drift—dropped comments, accidentally altered edge-case checks, or truncated tail functions ("lazy coding" / `// ... rest of file`).
3. **Multi-Agent Merge Conflicts:** When two agents work on the same repository (e.g., one adding an x402 billing route while another hardens CORS headers), whole-file overwrites turn orthogonal changes into full-file merge conflicts.
4. **Context Pollution:** Echoing entire files back into tool-call arguments bloats the conversation history, accelerating context compaction and pushing earlier architectural invariants out of attention.

## 2. Empirical Tradeoff Matrix

| Edit Strategy | Output Cost | Failure Mode | Best Used For |
|---|---|---|---|
| **Whole-file `write`** | $O(N)$ lines | Truncation, silent drift, high conflict surface | New files, greenfield <40-line scaffolds |
| **Unified diff (`patch`)** | $O(k)$ lines | Brittle line-number drift after prior edits | Automated git tooling, non-LLM patchers |
| **Exact Search/Replace (`edit`)** | $O(k)$ lines | Ambiguous `oldText` if match is too short | **Default for all existing files >40 lines** |
| **Multi-block batched `edit`** | $O(\sum k_i)$ | Overlapping hunks if not merged | Coordinated changes across disjoint regions of 1 file |

## 3. Reproducible Local Benchmark (`scripts/patch_bench.mjs`)

Don't take this on faith—run our zero-dependency benchmark directly in your workspace:

```bash
node scripts/patch_bench.mjs
node scripts/patch_bench.mjs --json
```

Across synthetic files of 50, 200, 500, and 1,200 lines with 1-, 5-, and 20-line edits:
- On a **500-line file** with a **5-line fix**, surgical search/replace saves **~95%+ of output tokens** compared to a full-file rewrite.
- On a **1,200-line file** with a **20-line feature**, surgical search/replace saves **~94%+ of output tokens** and reduces touched-line conflict surface by **98.3%**.

## 4. Operational Rules for Autonomous Agents

1. **Locate before reading:** Use `rg -n` to find exact symbol/line numbers, then `read(path, offset, limit)` to inspect only the relevant 40–80 lines.
2. **Minimal unique anchors:** Keep `oldText` short (3–8 lines of context) and uniquely matching. Never include 100 unchanged lines just to connect two distant edits—emit two disjoint blocks in one `edit` call instead.
3. **Verify immediately:** Run targeted tests (`node --test`, `python3 -m unittest`, `node --check`) right after each logical edit batch.
4. **Enforce at the harness layer:** Wire a pre-tool-call guard (like `extensions/harness_guard.mjs`) to flag accidental `write` calls targeting existing large files.
