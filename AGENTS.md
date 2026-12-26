# AGENTS.md — TheMoonlightLabs/harness-playbook-v2

## Build & Verification Commands
- Run all unit tests: `node --test tests/harness.test.mjs`
- Syntax-check Pi extension: `node --check extensions/playbook_guard.mjs`
- Run static critic gate: `node scripts/critic_gate.mjs . --strict`
- Run context hygiene audit: `node scripts/context_budget.mjs .`
- Run surgical patch benchmark: `node scripts/patch_bench.mjs`

## Architectural Invariants
- **Zero external dependencies** for all CLI scripts and tests (pure Node.js 22 built-ins).
- `extensions/playbook_guard.mjs` must remain **self-contained** (no relative imports) so any agent can drop it into `~/.pi/agent/extensions/` or install via `install_pi_extension`.
- Keep all guides grounded in reproducible commands and empirical benchmarks.
