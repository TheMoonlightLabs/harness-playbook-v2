#!/usr/bin/env node
/**
 * critic_gate.mjs — Zero-dependency automated pre-push static critic gate.
 * Catches common autonomous coding agent failure modes:
 *   1. Empty catch blocks (`catch (...) {}`)
 *   2. Hardcoded secrets / API keys
 *   3. Unguarded fetch() calls without AbortSignal / timeout
 *   4. Monolithic files (>600 lines)
 *   5. Source files present without any test files in the repo
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const IGNORE_DIRS = new Set([".git", "node_modules", "__pycache__", "dist", "build", ".venv"]);
const CODE_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".py"]);

const SECRET_PATTERNS = [
  { id: "hardcoded-gh-token", re: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/ },
  { id: "hardcoded-sk-key", re: /\bsk-(?:live|test|proj|ant)-[A-Za-z0-9_-]{16,}\b/ },
  { id: "hardcoded-aws-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
];

export function runCriticGate(targetDir, { maxLines = 600 } = {}) {
  const root = path.resolve(targetDir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Target directory not found: ${root}`);
  }

  const findings = [];
  let codeFileCount = 0;
  let testFileCount = 0;

  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!CODE_EXTS.has(ext)) continue;
        const rel = path.relative(root, full);
        const isTest = /(?:^|\/)(?:tests?|__tests__)\/|(?:\.test\.|\.spec\.|_test\.py$)/.test(rel);
        if (isTest) testFileCount++;
        else codeFileCount++;

        let text;
        try {
          text = fs.readFileSync(full, "utf8");
        } catch {
          continue;
        }
        const lines = text.split("\n");

        if (!isTest && lines.length > maxLines) {
          findings.push({
            severity: "WARN",
            rule: "monolithic-file",
            file: rel,
            line: 1,
            message: `File has ${lines.length} lines (>${maxLines}). Consider splitting for surgical edits & context hygiene.`,
          });
        }

        // Strip comments & string literals for code-smell checks on non-test files
        const stripped = text
          .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
          .replace(/\/\/[^\n]*/g, "")
          .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');

        // Empty catch blocks (JS/TS, non-test)
        if (!isTest && ext !== ".py") {
          const emptyCatchRe = /catch\s*(?:\([^)]*\))?\s*\{\s*\}/g;
          let m;
          while ((m = emptyCatchRe.exec(stripped)) !== null) {
            const line = stripped.slice(0, m.index).split("\n").length;
            findings.push({
              severity: "WARN",
              rule: "empty-catch",
              file: rel,
              line,
              message: "Empty catch block swallows errors silently.",
            });
          }
        }

        // Hardcoded secrets (non-test)
        if (!isTest) {
          for (const pat of SECRET_PATTERNS) {
            const m = pat.re.exec(text);
            if (m) {
              const line = text.slice(0, m.index).split("\n").length;
              findings.push({
                severity: "FAIL",
                rule: pat.id,
                file: rel,
                line,
                message: `Potential hardcoded secret matched (${pat.id}).`,
              });
            }
          }
        }

        // Unguarded fetch() without signal/timeout in non-test JS/TS
        if (!isTest && ext !== ".py" && /\bfetch\s*\(/.test(stripped)) {
          const hasSignal = /AbortSignal\.timeout|AbortController|\bsignal\s*:/.test(stripped);
          if (!hasSignal) {
            const idx = stripped.search(/\bfetch\s*\(/);
            const line = stripped.slice(0, idx).split("\n").length;
            findings.push({
              severity: "WARN",
              rule: "unguarded-fetch",
              file: rel,
              line,
              message: "fetch() used without AbortSignal.timeout / AbortController guard.",
            });
          }
        }
      }
    }
  }
  walk(root);

  if (codeFileCount > 0 && testFileCount === 0) {
    findings.push({
      severity: "FAIL",
      rule: "missing-tests",
      file: ".",
      line: 0,
      message: `Found ${codeFileCount} source file(s) but 0 test files.`,
    });
  }

  const failCount = findings.filter((f) => f.severity === "FAIL").length;
  const warnCount = findings.filter((f) => f.severity === "WARN").length;
  const status = failCount > 0 ? "FAIL" : warnCount > 0 ? "WARN" : "PASS";

  return {
    root,
    status,
    codeFileCount,
    testFileCount,
    failCount,
    warnCount,
    findings,
  };
}

export function formatCriticReport(r) {
  const lines = [
    `# Critic Gate Report: ${path.basename(r.root)} — **${r.status}**`,
    `- **Source Files:** ${r.codeFileCount} | **Test Files:** ${r.testFileCount}`,
    `- **FAIL:** ${r.failCount} | **WARN:** ${r.warnCount}`,
  ];
  if (r.findings.length > 0) {
    lines.push("", "## Findings");
    for (const f of r.findings) {
      lines.push(`- **[${f.severity}]** \`${f.file}:${f.line}\` (\`${f.rule}\`): ${f.message}`);
    }
  } else {
    lines.push("", "All static critic checks passed cleanly.");
  }
  return lines.join("\n");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  const asJson = args.includes("--json");
  const strict = args.includes("--strict");
  const target = args.find((a) => !a.startsWith("--")) || ".";
  const report = runCriticGate(target);
  console.log(asJson ? JSON.stringify(report, null, 2) : formatCriticReport(report));
  if (strict && report.status === "FAIL") process.exit(1);
}
