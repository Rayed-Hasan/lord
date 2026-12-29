// LORD IDE — live LSP server validation
// Spawns each configured language server via StdioLspClient against fixture
// files and reports initialize/didOpen/diagnostics/hover status.
// Usage: node scripts/validate-lsp.mjs [--verbose]

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  LANGUAGE_CONTRIBUTIONS,
  StdioLspClient,
  resolveLspSpecForFile,
} from '../packages/core/dist/index.js';

const VERBOSE = process.argv.includes('--verbose');
const START_TIMEOUT_MS = 30_000;
const DIAG_WAIT_MS = 12_000;

const FIXTURES = {
  'sample.ts': 'const x: number = "not a number";\nexport function greet(name: string): string {\n  return "hi " + name;\n}\n',
  'sample.js': 'const x = ;\nfunction greet(name) { return "hi " + name }\n',
  'sample.py': 'def broken(:\n    pass\n',
  'main.rs': 'fn main() { let x: i32 = "nope"; }\n',
  'main.go': 'package main\n\nfunc main() {\n\tvar x int = "nope"\n\t_ = x\n}\n',
  'main.c': '#include <stdio.h>\nint main() { int x = "nope"; return 0; }\n',
  'main.cpp': '#include <iostream>\nint main() { std::string s = 42; return 0; }\n',
  'main.tf': 'resource "aws_s3_bucket" "b" {\n  bucket = "x"\n',
  'compose.yaml': 'services:\n  web:\n\timage: nginx\n    ports: "not-a-port"\n',
  'values.yaml': 'replicaCount: "many"\nimage:\n  tag: latest\n',
  'ci.yaml': 'jobs:\n  build:\n    runs-on: [self-hosted]\n    steps: "oops"\n',
  'Dockerfile': 'FROM alpine:3.19\nFRM scratch\nRUN echo "unclosed\n',
  'script.sh': '#!/usr/bin/env bash\nif [ -z "$HOME"\nthen\n  echo hi\nfi\n',
  'script.ps1': 'function Broken( {\n  Write-Host "hi"\n}\n',
  'policy.rego': 'package test\n\np := 1 if {\n  x :=\n}\n',
  'query.sql': 'SELECT * FROM users WHERE id = ;\n',
  'metrics.promql': 'sum(rate(http_requests_total{job=}[5m])\n',
};

const root = mkdtempSync(join(tmpdir(), 'lord-lsp-fixtures-'));
for (const [name, content] of Object.entries(FIXTURES)) {
  writeFileSync(join(root, name), content);
}
// terraform-ls and some servers want a real project marker
writeFileSync(join(root, 'go.mod'), 'module example.com/lordtest\n\ngo 1.22\n');
writeFileSync(join(root, 'pyproject.toml'), '[project]\nname = "lordtest"\n');
writeFileSync(join(root, 'package.json'), '{"name":"lordtest","private":true}\n');

// typescript-language-server requires a resolvable `typescript` install in
// the workspace — mirror a real project by installing it into the fixture.
const { execFileSync } = await import('node:child_process');
try {
  execFileSync('npm', ['install', 'typescript@5', '--no-audit', '--no-fund', '--loglevel=error'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
} catch {
  console.log('warning: could not install typescript into fixture root');
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)),
  ]);
}

const results = [];
for (const lang of LANGUAGE_CONTRIBUTIONS) {
  if (!lang.lsp) continue;
  const fixtureName = Object.keys(FIXTURES).find((f) => {
    const spec = resolveLspSpecForFile(join(root, f));
    return spec && spec.language === lang.id;
  });
  const relFile = fixtureName ?? Object.keys(FIXTURES)[0];
  const absFile = join(root, relFile);
  const spec = resolveLspSpecForFile(absFile);
  if (!spec) {
    results.push({ lang: lang.id, status: 'NO_SPEC', detail: `no spec resolved for ${relFile}` });
    continue;
  }
  const client = new StdioLspClient(spec, root);
  const row = { lang: lang.id, command: `${spec.command} ${spec.args.join(' ')}`, status: 'FAIL', detail: '' };
  try {
    await withTimeout(client.start(), START_TIMEOUT_MS, 'initialize');
    row.status = 'STARTED';
    client.didOpen(relFile, FIXTURES[relFile] ?? '');
    // Poll for diagnostics — slow servers (tsserver, pyright, PSES, rust-analyzer)
    // can take several seconds to publish after didOpen.
    let diags = [];
    const deadline = Date.now() + DIAG_WAIT_MS;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      diags = client.getDiagnostics(relFile);
      if (diags.length > 0) break;
    }
    row.detail = `${diags.length} diagnostic(s)`;
    if (VERBOSE) {
      for (const d of diags.slice(0, 3)) row.detail += `\n    L${d.range.start.line + 1}:${d.range.start.character + 1} ${d.message.slice(0, 100)}`;
    }
    // light hover probe on first line
    try {
      const hover = await withTimeout(client.hover(relFile, 0, 0), 8_000, 'hover');
      row.hover = hover ? 'yes' : 'empty';
    } catch (e) {
      row.hover = `err: ${e.message.slice(0, 60)}`;
    }
  } catch (e) {
    row.detail = e.message.slice(0, 160);
  } finally {
    client.dispose();
  }
  results.push(row);
  console.log(`${row.status.padEnd(8)} ${row.lang.padEnd(14)} ${row.command.padEnd(45)} ${row.detail}${row.hover ? ` | hover:${row.hover}` : ''}`);
}

const failed = results.filter((r) => r.status !== 'STARTED');
console.log(`\n${results.length - failed.length}/${results.length} servers started and responded.`);
if (failed.length) {
  console.log('Failures:');
  for (const f of failed) console.log(`  ${f.lang}: ${f.detail}`);
  process.exitCode = 1;
}
