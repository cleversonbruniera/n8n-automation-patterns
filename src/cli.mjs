#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { lintWorkflow } from './lint.mjs';

let failed = false;
for (const file of process.argv.slice(2)) {
  const r = lintWorkflow(JSON.parse(readFileSync(file, 'utf8')), { name: file });
  console.log(`${r.ok ? 'PASS' : 'FAIL'} ${file}  (${r.errors} errors, ${r.warnings} warnings)`);
  for (const f of r.findings) console.log(`  [${f.severity}] ${f.rule}: ${f.message} ${f.where}`);
  if (!r.ok) failed = true;
}
process.exit(failed ? 1 : 0);
