// Lints an exported n8n workflow (JSON) for the mistakes that leak secrets or cause side effects.
// Zero dependencies. Run it on every workflow before it is committed or shared.
const SECRET_KEY = /(token|secret|api[_-]?key|password|authorization|bearer)/i;
const LOOKS_LIKE_SECRET = [
  /\bsk-[A-Za-z0-9_-]{20,}/, /\b(ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}/, /\bxox[baprs]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /Bearer\s+[A-Za-z0-9._~+/-]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];
const PHONE = /\+?\d{11,15}/;
const SIDE_EFFECT_NODES = /(httpRequest|emailSend|gmail|slack|telegram|whatsApp|twilio|notion|googleSheets|postgres|mySql)/i;

function* walk(value, path = '') {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) yield* walk(v, path ? `${path}.${k}` : k);
  } else {
    yield [path, value];
  }
}

export function lintWorkflow(wf, { name = wf?.name ?? 'workflow' } = {}) {
  const findings = [];
  const add = (severity, rule, message, where = '') => findings.push({ severity, rule, message, where });
  const nodes = wf?.nodes ?? [];

  // 1. Secrets must live in credentials, referenced by id, never inlined in parameters.
  for (const node of nodes) {
    for (const [path, v] of walk(node.parameters ?? {}, `${node.name}.parameters`)) {
      if (typeof v !== 'string') continue;
      if (LOOKS_LIKE_SECRET.some((re) => re.test(v))) add('error', 'hardcoded-secret', 'Value looks like a live secret. Use a credential.', path);
      else if (SECRET_KEY.test(path.slice(node.name.length)) && v.length > 12 && !v.startsWith('={{') && !/^\{\{/.test(v)) add('error', 'secret-shaped-parameter', 'Secret-named parameter holds a literal. Use a credential or an expression.', path);
      if (PHONE.test(v.replace(/[\s()-]/g, '')) && !v.startsWith('={{')) add('warn', 'literal-phone-number', 'Literal phone number in a workflow; use a variable or a data table.', path);
    }
    // 2. A credentials block should reference an id, not embed a value.
    for (const [type, ref] of Object.entries(node.credentials ?? {})) {
      if (!ref?.id) add('error', 'credential-without-id', `Credential "${type}" has no id reference.`, node.name);
      for (const key of Object.keys(ref ?? {})) if (!['id', 'name'].includes(key)) add('error', 'credential-inline-value', `Credential "${type}" carries "${key}".`, node.name);
    }
  }

  // 3. Webhooks must authenticate.
  for (const n of nodes.filter((n) => /(^|\.)webhook$/i.test(n.type ?? ''))) {
    const auth = n.parameters?.authentication;
    if (!auth || auth === 'none') add('error', 'unauthenticated-webhook', 'Webhook has no authentication. Anyone can call it.', n.name);
  }

  // 4. A workflow with side effects needs an error workflow and a dry-run switch.
  const hasSideEffects = nodes.some((n) => SIDE_EFFECT_NODES.test(n.type ?? '') && !n.disabled);
  if (hasSideEffects && !wf?.settings?.errorWorkflow) add('warn', 'no-error-workflow', 'Side-effect workflow without settings.errorWorkflow.');
  if (hasSideEffects && !nodes.some((n) => /dry.?run/i.test(JSON.stringify(n.parameters ?? {})) || /^config$/i.test(n.name))) {
    add('warn', 'no-dry-run-switch', 'No Config/DRY_RUN node. Ship workflows inactive with side effects off until approved.');
  }

  // 5. Never export as active by default.
  if (wf?.active === true) add('warn', 'exported-active', 'Workflow exported with active=true. Deploy inactive, activate after approval.');

  // 6. Instance-specific data does not belong in a shared artifact.
  const text = JSON.stringify(wf);
  if (/https?:\/\/[^"\s]*(\d{1,3}\.){3}\d{1,3}/.test(text)) add('error', 'raw-ip-in-url', 'URL points at a raw IP address.');
  if (wf?.pinData && Object.keys(wf.pinData).length) add('warn', 'pin-data-present', 'pinData may contain real records. Strip before sharing.');

  const errors = findings.filter((f) => f.severity === 'error').length;
  return { name, ok: errors === 0, errors, warnings: findings.length - errors, findings };
}
