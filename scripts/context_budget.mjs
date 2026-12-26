#!/usr/bin/env node
/**
 * context_budget.mjs — Zero-dependency repository context-window hygiene auditor.
 * Measures estimated tokens (chars/4) per file, flags >4000-token files,
 * checks for AGENTS.md / CHECKLIST.json / MEMORY.md, and scores hygiene (0-100).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  "__pycache__",
  ".venv",
  "dist",
  "build",
  ".next",
  "coverage",
]);

const BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf",
  ".zip", ".tar", ".gz", ".wasm", ".mp4", ".mp3", ".ttf", ".woff2",
]);

export function analyzeContextBudget(targetDir, { maxFileTokens = 4000 } = {}) {
  const root = path.resolve(targetDir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Target directory not found: ${root}`);
  }

  const files = [];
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
        if (BINARY_EXTS.has(ext)) continue;
        let stat;
        try {
          stat = fs.statSync(full);
        } catch {
          continue;
        }
        const bytes = stat.size;
        const estTokens = Math.ceil(bytes / 4);
        files.push({
          path: path.relative(root, full),
          bytes,
          estTokens,
          bloated: estTokens > maxFileTokens,
        });
      }
    }
  }
  walk(root);

  files.sort((a, b) => b.estTokens - a.estTokens);
  const totalBytes = files.reduce((s, f) => s + f.bytes, 0);
  const totalTokens = files.reduce((s, f) => s + f.estTokens, 0);
  const bloatedFiles = files.filter((f) => f.bloated);

  const hasAgentsMd = fs.existsSync(path.join(root, "AGENTS.md"));
  const hasChecklist = fs.existsSync(path.join(root, "CHECKLIST.json"));
  const hasMemoryMd = fs.existsSync(path.join(root, "MEMORY.md"));

  let score = 100;
  if (!hasAgentsMd) score -= 20;
  if (!hasChecklist) score -= 10;
  score -= Math.min(40, bloatedFiles.length * 8);
  if (totalTokens > 120000) score -= 15;
  score = Math.max(0, score);

  const recommendations = [];
  if (!hasAgentsMd) recommendations.push("Add a concise AGENTS.md (<=1,500 tokens) with build/test commands & invariants.");
  if (!hasChecklist) recommendations.push("Externalize active milestone state into CHECKLIST.json.");
  if (bloatedFiles.length > 0) {
    recommendations.push(`Use rg + offset/limit reads or split ${bloatedFiles.length} file(s) exceeding ${maxFileTokens} est. tokens.`);
  }
  if (recommendations.length === 0) {
    recommendations.push("Context hygiene is strong. Keep AGENTS.md concise and continue surgical reads.");
  }

  return {
    root,
    fileCount: files.length,
    totalBytes,
    totalTokens,
    maxFileTokens,
    bloatedCount: bloatedFiles.length,
    bloatedFiles: bloatedFiles.slice(0, 10),
    topFiles: files.slice(0, 10),
    memoryFiles: { AGENTS_md: hasAgentsMd, CHECKLIST_json: hasChecklist, MEMORY_md: hasMemoryMd },
    hygieneScore: score,
    recommendations,
  };
}

export function formatContextReport(r) {
  const lines = [
    `# Context Budget Report: ${path.basename(r.root)}`,
    `- **Hygiene Score:** ${r.hygieneScore}/100`,
    `- **Files Scanned:** ${r.fileCount} | **Total Est. Tokens:** ${r.totalTokens.toLocaleString()} (${r.totalBytes.toLocaleString()} bytes)`,
    `- **Memory Files:** AGENTS.md=${r.memoryFiles.AGENTS_md ? "YES" : "NO"}, CHECKLIST.json=${r.memoryFiles.CHECKLIST_json ? "YES" : "NO"}, MEMORY.md=${r.memoryFiles.MEMORY_md ? "YES" : "NO"}`,
    `- **Bloated Files (>${r.maxFileTokens} tok):** ${r.bloatedCount}`,
    "",
    "## Top Files by Estimated Tokens",
    "| File | Bytes | Est. Tokens | Status |",
    "|---|---:|---:|---|",
  ];
  for (const f of r.topFiles) {
    lines.push(`| \`${f.path}\` | ${f.bytes} | ${f.estTokens} | ${f.bloated ? "BLOAT" : "OK"} |`);
  }
  lines.push("", "## Recommendations");
  for (const rec of r.recommendations) lines.push(`- ${rec}`);
  return lines.join("\n");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  const asJson = args.includes("--json");
  const target = args.find((a) => !a.startsWith("--")) || ".";
  const report = analyzeContextBudget(target);
  console.log(asJson ? JSON.stringify(report, null, 2) : formatContextReport(report));
}
