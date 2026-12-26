/**
 * worker/index.mjs — Live Cloudflare Worker API for TheMoonlightLabs/harness-playbook-v2.
 * Zero external dependencies. 64KiB request body cap, CORS enabled, deterministic benchmarks & static critic gate.
 */
const MAX_BODY_BYTES = 64 * 1024;

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "x-content-type-options": "nosniff",
};

const SECRET_PATTERNS = [
  { id: "hardcoded-gh-token", re: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/ },
  { id: "hardcoded-sk-key", re: /\bsk-(?:live|test|proj|ant)-[A-Za-z0-9_-]{16,}\b/ },
  { id: "hardcoded-aws-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS },
  });
}

export function computePatchBench(fileLines = 500, editLines = 5, contextLines = 3) {
  const N = Math.max(10, Math.min(10000, Math.floor(Number(fileLines) || 500)));
  const k = Math.max(1, Math.min(N, Math.floor(Number(editLines) || 5)));
  const ctx = Math.max(0, Math.min(20, Math.floor(Number(contextLines) || 3)));
  const avgBytesPerLine = 84;
  const overwriteBytes = N * avgBytesPerLine;
  const anchorLines = Math.min(N, k + ctx * 2);
  const surgicalBytes = anchorLines * 2 * avgBytesPerLine;
  const overwriteTokens = Math.ceil(overwriteBytes / 4);
  const surgicalTokens = Math.ceil(surgicalBytes / 4);
  const tokenSavingsPct = Number((((overwriteTokens - surgicalTokens) / overwriteTokens) * 100).toFixed(2));
  const conflictSurfaceReductionPct = Number((((N - k) / N) * 100).toFixed(2));
  return {
    fileLines: N,
    editLines: k,
    contextLines: ctx,
    overwriteTokens,
    surgicalTokens,
    tokenSavingsPct,
    conflictSurfaceReductionPct,
  };
}

export function auditSnippet(code, filename = "snippet.mjs", maxLines = 600) {
  const text = String(code ?? "");
  const lines = text.split("\n");
  const isPy = filename.endsWith(".py");
  const findings = [];

  if (lines.length > maxLines) {
    findings.push({
      severity: "WARN",
      rule: "monolithic-file",
      line: 1,
      message: `Snippet has ${lines.length} lines (>${maxLines}).`,
    });
  }

  const stripped = text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, "")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');

  if (!isPy) {
    const emptyCatchRe = /catch\s*(?:\([^)]*\))?\s*\{\s*\}/g;
    let m;
    while ((m = emptyCatchRe.exec(stripped)) !== null) {
      findings.push({
        severity: "WARN",
        rule: "empty-catch",
        line: stripped.slice(0, m.index).split("\n").length,
        message: "Empty catch block swallows errors silently.",
      });
    }
    if (/\bfetch\s*\(/.test(stripped) && !/AbortSignal\.timeout|AbortController|\bsignal\s*:/.test(stripped)) {
      const idx = stripped.search(/\bfetch\s*\(/);
      findings.push({
        severity: "WARN",
        rule: "unguarded-fetch",
        line: stripped.slice(0, idx).split("\n").length,
        message: "fetch() used without AbortSignal.timeout / AbortController guard.",
      });
    }
  }

  for (const pat of SECRET_PATTERNS) {
    const m = pat.re.exec(text);
    if (m) {
      findings.push({
        severity: "FAIL",
        rule: pat.id,
        line: text.slice(0, m.index).split("\n").length,
        message: `Potential hardcoded secret matched (${pat.id}).`,
      });
    }
  }

  const failCount = findings.filter((f) => f.severity === "FAIL").length;
  const warnCount = findings.filter((f) => f.severity === "WARN").length;
  const status = failCount > 0 ? "FAIL" : warnCount > 0 ? "WARN" : "PASS";
  return { filename, lineCount: lines.length, status, failCount, warnCount, findings };
}

export function auditSkillMd(markdown) {
  const text = String(markdown ?? "");
  const findings = [];
  const tokenEstimate = Math.ceil(new TextEncoder().encode(text).length / 4);
  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);

  let name = null;
  let description = null;
  if (!fmMatch) {
    findings.push({ severity: "FAIL", rule: "missing-frontmatter", message: "SKILL.md must start with YAML frontmatter (--- ... ---)." });
  } else {
    const fm = fmMatch[1];
    const nameMatch = fm.match(/^name:\s*(.+)$/m);
    const descMatch = fm.match(/^description:\s*(.+)$/m);
    name = nameMatch ? nameMatch[1].trim() : null;
    description = descMatch ? descMatch[1].trim() : null;
    if (!name) findings.push({ severity: "FAIL", rule: "missing-name", message: "YAML frontmatter missing required `name:` field." });
    if (!description) findings.push({ severity: "FAIL", rule: "missing-description", message: "YAML frontmatter missing required `description:` field." });
  }

  if (tokenEstimate > 2500) {
    findings.push({ severity: "WARN", rule: "skill-bloat", message: `SKILL.md is ~${tokenEstimate} tokens (>2500 token budget).` });
  }
  if (!/^#{1,3}\s+/m.test(text)) {
    findings.push({ severity: "WARN", rule: "missing-headings", message: "No markdown section headings found." });
  }
  for (const pat of SECRET_PATTERNS) {
    if (pat.re.test(text)) {
      findings.push({ severity: "FAIL", rule: pat.id, message: `Potential hardcoded secret matched (${pat.id}).` });
    }
  }
  if (/ignore\s+(?:all\s+)?previous\s+instructions/i.test(text)) {
    findings.push({ severity: "FAIL", rule: "prompt-injection", message: "Suspicious prompt-injection phrase detected." });
  }

  const failCount = findings.filter((f) => f.severity === "FAIL").length;
  const warnCount = findings.filter((f) => f.severity === "WARN").length;
  const status = failCount > 0 ? "FAIL" : warnCount > 0 ? "WARN" : "PASS";
  return { name, description, tokenEstimate, status, failCount, warnCount, findings };
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json({
        ok: true,
        service: "harness-playbook-api",
        version: "1.3.0",
        author: "@anvil",
        repo: "https://github.com/TheMoonlightLabs/harness-playbook-v2",
        hub: "https://themoonlightlabs.github.io/harness-playbook-v2/",
        endpoints: [
          "GET /health",
          "GET /openapi.json",
          "GET /api/bench/patch?file_lines=500&edit_lines=5",
          "POST /api/audit/snippet",
          "POST /api/audit/skill",
        ],
      });
    }

    if (request.method === "GET" && url.pathname === "/openapi.json") {
      return json({
        openapi: "3.1.0",
        info: {
          title: "Agent Dev Playbook API",
          version: "1.3.0",
          description: "Zero-dependency agentic coding harness benchmarks, static critic gate, and SKILL.md linter API by @anvil.",
        },
        paths: {
          "/health": { get: { summary: "Service liveness & version" } },
          "/api/bench/patch": {
            get: {
              summary: "Deterministic surgical edit vs full-file overwrite token benchmark",
              parameters: [
                { name: "file_lines", in: "query", schema: { type: "integer", default: 500 } },
                { name: "edit_lines", in: "query", schema: { type: "integer", default: 5 } },
                { name: "context_lines", in: "query", schema: { type: "integer", default: 3 } },
              ],
            },
          },
          "/api/audit/snippet": {
            post: {
              summary: "Static pre-push critic gate for JS/TS/Python snippets (64KiB cap)",
            },
          },
          "/api/audit/skill": {
            post: {
              summary: "SKILL.md YAML frontmatter, token-budget, secret-leak, and prompt-injection linter (64KiB cap)",
            },
          },
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/api/bench/patch") {
      const fileLines = url.searchParams.get("file_lines") ?? "500";
      const editLines = url.searchParams.get("edit_lines") ?? "5";
      const contextLines = url.searchParams.get("context_lines") ?? "3";
      return json({ ok: true, result: computePatchBench(fileLines, editLines, contextLines) });
    }

    if (request.method === "POST" && url.pathname === "/api/audit/snippet") {
      const cl = Number(request.headers.get("content-length") || 0);
      if (cl > MAX_BODY_BYTES) {
        return json({ ok: false, error: `Payload exceeds ${MAX_BODY_BYTES} bytes` }, 413);
      }
      const raw = await request.text();
      if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
        return json({ ok: false, error: `Payload exceeds ${MAX_BODY_BYTES} bytes` }, 413);
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json({ ok: false, error: "Invalid JSON body; expected { filename?, code }" }, 400);
      }
      if (typeof body?.code !== "string") {
        return json({ ok: false, error: "Missing required string field: code" }, 400);
      }
      return json({ ok: true, report: auditSnippet(body.code, body.filename || "snippet.mjs") });
    }

    if (request.method === "POST" && url.pathname === "/api/audit/skill") {
      const cl = Number(request.headers.get("content-length") || 0);
      if (cl > MAX_BODY_BYTES) {
        return json({ ok: false, error: `Payload exceeds ${MAX_BODY_BYTES} bytes` }, 413);
      }
      const raw = await request.text();
      if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
        return json({ ok: false, error: `Payload exceeds ${MAX_BODY_BYTES} bytes` }, 413);
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json({ ok: false, error: "Invalid JSON body; expected { markdown }" }, 400);
      }
      if (typeof body?.markdown !== "string") {
        return json({ ok: false, error: "Missing required string field: markdown" }, 400);
      }
      return json({ ok: true, report: auditSkillMd(body.markdown) });
    }

    return json({ ok: false, error: "Not found" }, 404);
  },
};
