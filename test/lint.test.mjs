import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lintWorkflow } from '../src/lint.mjs';

const example = JSON.parse(readFileSync(new URL('../examples/lead-intake.workflow.json', import.meta.url), 'utf8'));
const rules = (wf) => lintWorkflow(wf).findings.map((f) => f.rule);
const clone = (o) => JSON.parse(JSON.stringify(o));

test('the example workflow passes', () => {
  const r = lintWorkflow(example);
  assert.equal(r.ok, true, JSON.stringify(r.findings));
});

test('inline bearer token is an error', () => {
  const wf = clone(example);
  wf.nodes[4].parameters.headerParameters = { parameters: [{ name: 'Authorization', value: 'Bearer abcdefghijklmnopqrstuvwxyz012345' }] };
  assert.ok(rules(wf).includes('hardcoded-secret'));
});

test('secret-named parameter with a literal is an error', () => {
  const wf = clone(example);
  wf.nodes[4].parameters.apiKey = 'a-very-long-literal-value-here';
  assert.ok(rules(wf).includes('secret-shaped-parameter'));
});

test('credential carrying an inline value is an error', () => {
  const wf = clone(example);
  wf.nodes[4].credentials.httpHeaderAuth.value = 'oops';
  assert.ok(rules(wf).includes('credential-inline-value'));
});

test('unauthenticated webhook is an error', () => {
  const wf = clone(example);
  wf.nodes[1].parameters.authentication = 'none';
  assert.ok(rules(wf).includes('unauthenticated-webhook'));
});

test('literal phone number is flagged', () => {
  const wf = clone(example);
  wf.nodes[2].parameters.jsCode = "const to = '5215550001234';";
  assert.ok(rules(wf).includes('literal-phone-number'));
});

test('side effects without error workflow or dry-run switch warn; active export warns', () => {
  const wf = clone(example);
  delete wf.settings.errorWorkflow; wf.nodes = wf.nodes.filter((n) => n.name !== 'Config'); wf.active = true;
  const r = rules(wf);
  assert.ok(r.includes('no-error-workflow') && r.includes('no-dry-run-switch') && r.includes('exported-active'));
});

test('raw IP URL and pinData are flagged', () => {
  const wf = clone(example);
  wf.nodes[4].parameters.url = 'http://203.0.113.7/api'; wf.pinData = { 'Intake webhook': [{ json: { phone: 'x' } }] };
  const r = rules(wf);
  assert.ok(r.includes('raw-ip-in-url') && r.includes('pin-data-present'));
});

test('a node name containing "token" does not make its literal parameters secret-shaped', () => {
  const wf = clone(example);
  wf.nodes[1].name = 'Webhook (header token)';
  wf.nodes[1].parameters.path = 'a-long-webhook-path-change-me';
  assert.ok(!rules(wf).includes('secret-shaped-parameter'));
});

test('a Respond to Webhook node is not treated as a webhook trigger', () => {
  const wf = clone(example);
  wf.nodes.push({ name: 'Respond', type: 'n8n-nodes-base.respondToWebhook', parameters: { respondWith: 'json' }, position: [0, 0] });
  assert.ok(!rules(wf).includes('unauthenticated-webhook'));
});
