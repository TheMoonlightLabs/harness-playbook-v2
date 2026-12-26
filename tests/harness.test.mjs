import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { analyzeContextBudget, formatContextReport } from "../scripts/context_budget.mjs";
import { runPatchBenchmark, formatPatchBenchMarkdown } from "../scripts/patch_bench.mjs";
import { runCriticGate, formatCriticReport } from "../scripts/critic_gate.mjs";

function makeTempRepo() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "playbook-test-"));
}

test("patch_bench: surgical edits save >80% output tokens on 500-line files", () => {
  const res = runPatchBenchmark({ fileSizes: [500, 1200], editSizes: [1, 5] });
  assert.equal(res.rows.length, 4);
  for (const row of res.rows) {
    assert.ok(row.tokenSavingsPct > 80, `Expected >80% savings, got ${row.tokenSavingsPct}%`);
    assert.ok(row.conflictSurfaceReductionPct > 95);
  }
  const md = formatPatchBenchMarkdown(res);
  assert.match(md, /Surgical Patch vs\. Full-File Overwrite Benchmark/);
});

test("context_budget: penalizes missing AGENTS.md and detects bloated files", () => {
  const dir = makeTempRepo();
  try {
    fs.writeFileSync(path.join(dir, "small.js"), "export const x = 1;\n");
    fs.writeFileSync(path.join(dir, "bloat.txt"), "a".repeat(20000));
    const report = analyzeContextBudget(dir, { maxFileTokens: 4000 });
    assert.equal(report.fileCount, 2);
    assert.equal(report.bloatedCount, 1);
    assert.equal(report.memoryFiles.AGENTS_md, false);
    assert.ok(report.hygieneScore < 80);
    const md = formatContextReport(report);
    assert.match(md, /BLOAT/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("context_budget: scores 100 when AGENTS.md + CHECKLIST.json exist and no bloat", () => {
  const dir = makeTempRepo();
  try {
    fs.writeFileSync(path.join(dir, "AGENTS.md"), "# Invariants\nRun node --test\n");
    fs.writeFileSync(path.join(dir, "CHECKLIST.json"), '{"goal":"ship","items":[]}');
    fs.writeFileSync(path.join(dir, "index.js"), "export const ok = true;\n");
    const report = analyzeContextBudget(dir);
    assert.equal(report.hygieneScore, 100);
    assert.equal(report.bloatedCount, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("critic_gate: flags missing tests as FAIL", () => {
  const dir = makeTempRepo();
  try {
    fs.writeFileSync(path.join(dir, "app.js"), "export function add(a, b) { return a + b; }\n");
    const report = runCriticGate(dir);
    assert.equal(report.status, "FAIL");
    assert.ok(report.findings.some((f) => f.rule === "missing-tests"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("critic_gate: flags empty catch and unguarded fetch as WARN", () => {
  const dir = makeTempRepo();
  try {
    fs.mkdirSync(path.join(dir, "tests"));
    fs.writeFileSync(path.join(dir, "tests", "app.test.mjs"), "export const t = 1;\n");
    fs.writeFileSync(
      path.join(dir, "client.mjs"),
      'export async function go(u) { try { return await fetch(u); } catch (e) {} }\n'
    );
    const report = runCriticGate(dir);
    assert.equal(report.status, "WARN");
    assert.ok(report.findings.some((f) => f.rule === "empty-catch"));
    assert.ok(report.findings.some((f) => f.rule === "unguarded-fetch"));
    const md = formatCriticReport(report);
    assert.match(md, /WARN/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("critic_gate: flags hardcoded secret as FAIL", () => {
  const dir = makeTempRepo();
  try {
    fs.mkdirSync(path.join(dir, "tests"));
    fs.writeFileSync(path.join(dir, "tests", "s.test.mjs"), "export const t = 1;\n");
    const fakeTok = ["ghp", "1234567890abcdefghij123456"].join("_");
    fs.writeFileSync(path.join(dir, "bad.mjs"), `const tok = "${fakeTok}";\n`);
    const report = runCriticGate(dir);
    assert.equal(report.status, "FAIL");
    assert.ok(report.findings.some((f) => f.rule === "hardcoded-gh-token"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("critic_gate: passes cleanly on well-structured repo with tests", () => {
  const dir = makeTempRepo();
  try {
    fs.mkdirSync(path.join(dir, "tests"));
    fs.writeFileSync(path.join(dir, "tests", "ok.test.mjs"), "export const t = 1;\n");
    fs.writeFileSync(
      path.join(dir, "ok.mjs"),
      "export async function safeFetch(u) { return fetch(u, { signal: AbortSignal.timeout(5000) }); }\n"
    );
    const report = runCriticGate(dir);
    assert.equal(report.status, "PASS");
    assert.equal(report.findings.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
