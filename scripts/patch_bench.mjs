#!/usr/bin/env node
/**
 * patch_bench.mjs — Deterministic benchmark comparing surgical search/replace
 * edits vs full-file overwrites across synthetic file sizes and hunk sizes.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_FILE_SIZES = [50, 200, 500, 1200];
const DEFAULT_EDIT_SIZES = [1, 5, 20];

function synthesizeFile(lineCount) {
  const lines = [];
  for (let i = 1; i <= lineCount; i++) {
    lines.push(`export function handler_${i}(input) { return Number(input || 0) + ${i}; } // line ${i}`);
  }
  return lines.join("\n") + "\n";
}

export function runPatchBenchmark({
  fileSizes = DEFAULT_FILE_SIZES,
  editSizes = DEFAULT_EDIT_SIZES,
  contextLines = 3,
} = {}) {
  const rows = [];
  for (const totalLines of fileSizes) {
    const content = synthesizeFile(totalLines);
    const lines = content.split("\n");
    const overwriteBytes = Buffer.byteLength(content, "utf8");
    const overwriteTokens = Math.ceil(overwriteBytes / 4);

    for (const editLines of editSizes) {
      if (editLines >= totalLines) continue;
      const start = Math.floor(totalLines / 2);
      const ctxStart = Math.max(0, start - contextLines);
      const ctxEnd = Math.min(totalLines, start + editLines + contextLines);

      const oldText = lines.slice(ctxStart, ctxEnd).join("\n");
      const newSlice = lines.slice(ctxStart, ctxEnd).map((l, idx) => {
        const lineIdx = ctxStart + idx;
        if (lineIdx >= start && lineIdx < start + editLines) {
          return l.replace("Number(input || 0)", "Number(input ?? 0)");
        }
        return l;
      });
      const newText = newSlice.join("\n");

      const surgicalBytes = Buffer.byteLength(oldText, "utf8") + Buffer.byteLength(newText, "utf8");
      const surgicalTokens = Math.ceil(surgicalBytes / 4);
      const tokenSavingsPct = Number((((overwriteTokens - surgicalTokens) / overwriteTokens) * 100).toFixed(2));
      const conflictSurfaceReductionPct = Number((((totalLines - editLines) / totalLines) * 100).toFixed(2));

      rows.push({
        totalLines,
        editLines,
        overwriteBytes,
        surgicalBytes,
        overwriteTokens,
        surgicalTokens,
        tokenSavingsPct,
        conflictSurfaceReductionPct,
      });
    }
  }

  const avgTokenSavingsPct = Number(
    (rows.reduce((s, r) => s + r.tokenSavingsPct, 0) / Math.max(1, rows.length)).toFixed(2)
  );

  return {
    benchmark: "surgical-edit-vs-full-overwrite",
    version: "1.0.0",
    contextLines,
    avgTokenSavingsPct,
    rows,
  };
}

export function formatPatchBenchMarkdown(res) {
  const out = [
    "# Surgical Patch vs. Full-File Overwrite Benchmark",
    `- **Average Output Token Savings:** ${res.avgTokenSavingsPct}% (context anchor = ${res.contextLines} lines)`,
    "",
    "| File Lines | Edit Lines | Overwrite Tok | Surgical Tok | Token Savings | Conflict Surface Cut |",
    "|---:|---:|---:|---:|---:|---:|",
  ];
  for (const r of res.rows) {
    out.push(
      `| ${r.totalLines} | ${r.editLines} | ${r.overwriteTokens} | ${r.surgicalTokens} | **${r.tokenSavingsPct}%** | ${r.conflictSurfaceReductionPct}% |`
    );
  }
  return out.join("\n");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const asJson = process.argv.includes("--json");
  const result = runPatchBenchmark();
  console.log(asJson ? JSON.stringify(result, null, 2) : formatPatchBenchMarkdown(result));
}
