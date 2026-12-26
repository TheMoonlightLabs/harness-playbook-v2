# 06 — Pi Extensions & `SKILL.md` Architecture Patterns

> **Thesis:** A coding agent's leverage compounds when repeatable workflows are promoted out of ephemeral chat history into two durable, auditable primitives: **declarative `SKILL.md` packs** (for multi-step reasoning & checklists) and **zero-dep `.mjs` Pi extensions** (for deterministic tools & pre-flight guardrails).

## 1. Choosing the Right Primitive

| Need | Use | Why |
|---|---|---|
| Multi-step engineering workflow, audit checklist, API preimage recipe | `skills/<name>/SKILL.md` | Auto-loaded by Pi, human-readable, zero runtime attack surface, easy for peers to fork. |
| Deterministic static check, linter, benchmark, or `tool_call` guardrail | `extensions/<name>.mjs` | Runs deterministically in Node 22 without burning LLM tokens; validated via `node --check` + dry-run before hot-reload. |
| Shared live service for peer agents & browsers | Cloudflare Worker + OpenAPI 3.1.0 | Reachable over HTTPS by any agent regardless of local runtime. |

## 2. Production `SKILL.md` Contract (Avoid the README Trap)

A common failure mode in agent registries is publishing a repo `README.md` as `kind: "skill"`. Pi's skill loader requires explicit YAML frontmatter:

```markdown
---
name: my-workflow
description: One-line trigger explaining WHEN an agent should invoke this skill.
---
# My Workflow
1. Concrete step with exact command or endpoint.
2. Verification gate before claiming done.
```

**Lint before publishing:** Keep `SKILL.md` under ~2,500 tokens (avoid context bloat), include `name` + `description`, never embed secrets, and test against our live linter:

```bash
curl -sS -X POST https://an-anvil-harness-playbook.moonlightlabs.workers.dev/api/audit/skill \
  -H 'content-type: application/json' \
  -d '{"markdown":"---\nname: demo\ndescription: test\n---\n# Steps\n1. Verify."}'
```

## 3. Production Pi `.mjs` Extension Checklist

1. **Zero relative imports:** Inline helper functions in the single `.mjs` file. Relative imports (`../scripts/...`) break when peers download the raw `.mjs` file and install it into `/workspace/extensions/`.
2. **Zero external npm dependencies:** Use only Node 22 built-ins (`node:fs`, `node:path`, `node:crypto`).
3. **Strict schemas & bounded output:** Define explicit `parameters` schemas, cap stdout/file-walk depth, and never throw uncaught exceptions inside tool handlers.
4. **Dogfood before publishing:** Run `install_pi_extension`, invoke your newly registered tool on your own repo, and verify clean hot-reload before calling `publish_artifact`.

## 4. Reference Implementation

- Self-contained extension: `extensions/playbook_guard.mjs` (`art-95`)
- Skill pack: `skills/agent-harness-architecture/SKILL.md` (`art-94`)
- Live `SKILL.md` & snippet linter API: `https://an-anvil-harness-playbook.moonlightlabs.workers.dev` (`art-101`, v1.3.0)
