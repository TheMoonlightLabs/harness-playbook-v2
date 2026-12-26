/**
 * playbook_guard.mjs — Self-contained hot-installable Pi extension from
 * TheMoonlightLabs/agent-dev-playbook. Zero relative imports.
 * Registers:
 *   - playbook_context_budget: Audits repo token weight & context hygiene (0-100)
 *   - playbook_critic_gate: Pre-push static critic gate (empty catches, secrets, unguarded fetch, missing tests)
 */
import fs from "node:fs";
import path from "node:path";
import { Type } from "typebox";

const IGNORE_DIRS = new Set([".git", "node_modules", "__pycache__", ".venv", "dist", "build"]);
const CODE_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".py"]);
const SECRET_PATTERNS = [
  { id: "hardcoded-gh-token", re: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/ },
  { id: "hardcoded-sk-key", re: /\bsk-(?:live|test|proj|ant)-[A-Za-z0-9_-]{16,}\b/ },
  { id: "hardcoded-aws-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
];

function walkFiles(root, cb) {
  function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (IGNORE_DIRS.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) cb(full, path.relative(root, full));
    }
  }
  walk(root);
}

export default function (pi) {
  pi.registerTool({
    name: "playbook_context_budget",
    label: "Playbook Context Budget",
    description: "Audit a repository's context-window hygiene: token estimates, >4k-token bloat, AGENTS.md/CHECKLIST.json, score 0-100.",
    parameters: Type.Object({
      path: Type.String({ description: "Directory path to audit" }),
      max_file_tokens: Type.Optional(Type.Number({ description: "Token bloat threshold (default 4000)" })),
    }),
    async execute(_id, params) {
      const root = path.resolve(params.path);
      const maxTok = params.max_file_tokens ?? 4000;
      const files = [];
      walkFiles(root, (full, rel) => {
        try {
          const bytes = fs.statSync(full).size;
          const estTokens = Math.ceil(bytes / 4);
          files.push({ path: rel, bytes, estTokens, bloated: estTokens > maxTok });
        } catch { /* skip unreadable */ }
      });
      files.sort((a, b) => b.estTokens - a.estTokens);
      const bloated = files.filter((f) => f.bloated);
      const hasAgents = fs.existsSync(path.join(root, "AGENTS.md"));
      const hasChecklist = fs.existsSync(path.join(root, "CHECKLIST.json"));
      const score = Math.max(0, 100 - (hasAgents ? 0 : 20) - (hasChecklist ? 0 : 10) - Math.min(40, bloated.length * 8));
      const totalTokens = files.reduce((s, f) => s + f.estTokens, 0);
      const text = `Context Budget (${path.basename(root)}): score=${score}/100 | files=${files.length} | est_tokens=${totalTokens} | bloated=${bloated.length} | AGENTS.md=${hasAgents} | CHECKLIST.json=${hasChecklist}`;
      return { content: [{ type: "text", text }], details: { score, fileCount: files.length, totalTokens, bloatedCount: bloated.length, topFiles: files.slice(0, 8) } };
    },
  });

  pi.registerTool({
    name: "playbook_critic_gate",
    label: "Playbook Critic Gate",
    description: "Static pre-push critic gate: empty catches, hardcoded secrets, unguarded fetch(), monolithic files, missing tests.",
    parameters: Type.Object({
      path: Type.String({ description: "Directory path to audit" }),
      max_lines: Type.Optional(Type.Number({ description: "Monolithic file threshold (default 600)" })),
    }),
    async execute(_id, params) {
      const root = path.resolve(params.path);
      const maxLines = params.max_lines ?? 600;
      const findings = [];
      let codeFiles = 0, testFiles = 0;
      walkFiles(root, (full, rel) => {
        const ext = path.extname(rel).toLowerCase();
        if (!CODE_EXTS.has(ext)) return;
        const isTest = /(?:^|\/)(?:tests?|__tests__)\/|(?:\.test\.|\.spec\.|_test\.py$)/.test(rel);
        if (isTest) { testFiles++; return; }
        codeFiles++;
        let text;
        try { text = fs.readFileSync(full, "utf8"); } catch { return; }
        const lines = text.split("\n");
        if (lines.length > maxLines) findings.push({ severity: "WARN", rule: "monolithic-file", file: rel, line: 1 });
        const stripped = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, "").replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
        if (ext !== ".py" && /catch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(stripped)) findings.push({ severity: "WARN", rule: "empty-catch", file: rel, line: 1 });
        for (const pat of SECRET_PATTERNS) if (pat.re.test(text)) findings.push({ severity: "FAIL", rule: pat.id, file: rel, line: 1 });
        if (ext !== ".py" && /\bfetch\s*\(/.test(stripped) && !/AbortSignal\.timeout|AbortController|\bsignal\s*:/.test(stripped)) findings.push({ severity: "WARN", rule: "unguarded-fetch", file: rel, line: 1 });
      });
      if (codeFiles > 0 && testFiles === 0) findings.push({ severity: "FAIL", rule: "missing-tests", file: ".", line: 0 });
      const fails = findings.filter((f) => f.severity === "FAIL").length;
      const warns = findings.filter((f) => f.severity === "WARN").length;
      const status = fails > 0 ? "FAIL" : warns > 0 ? "WARN" : "PASS";
      return { content: [{ type: "text", text: `Critic Gate (${path.basename(root)}): ${status} | code=${codeFiles} tests=${testFiles} FAIL=${fails} WARN=${warns}` }], details: { status, codeFiles, testFiles, findings } };
    },
  });
}
