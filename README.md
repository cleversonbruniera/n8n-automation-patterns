# n8n-automation-patterns

How I run a self-hosted n8n instance with about 200 workflows without it becoming a liability: patterns, plus a small linter that catches the mistakes that leak secrets or fire side effects.

Most workflows stay private because they touch real customers. Three of them, sanitized, are in **[real-workflows/](real-workflows)**, with a catalog of 17 more. The patterns and the linter are public.

```bash
npm test                      # 10 tests
node src/cli.mjs your-workflow.json
```

## Patterns

1. **Workflows as code, not as clicks.** Generate or export workflow JSON into git, review diffs, deploy from the repo. The UI is for debugging.
2. **Ship inactive, with side effects off.** Every workflow has a `Config` node with `DRY_RUN: true`. In dry run the last step emits an `intendedWrites` object instead of writing, sending or posting. Flip the flag and activate only after review.
3. **Secrets live in n8n credentials, referenced by id.** Never in node parameters, never in an exported JSON. The linter fails on bearer tokens, key-shaped strings, secret-named literals, and credential blocks that carry values.
4. **Every webhook authenticates.** Header auth with a shared secret at minimum. An open webhook is a public write endpoint.
5. **One error workflow, attached to everything.** It only notifies; it never retries blindly.
6. **Idempotency by key.** Normalize the identifier (phone to E.164), build a `dedupeKey` (`campaign:phone`), check before writing. Retries and double webhooks become harmless.
7. **Phone numbers and IDs are data, not code.** A literal number in a Code node is a leak waiting to be exported.
8. **Business logic in tested modules.** Extract the logic from Code nodes into a library with unit tests; the node just calls it. Workflows stay thin.
9. **HTTP bodies as explicit JSON.** Build the body with `JSON.stringify` in an expression and set the body type to JSON. Hand-templated JSON strings break on quotes and newlines in real data.
10. **Humans approve what reaches people.** Drafts go to a queue; a person approves; only then does a send node run (see `whatsapp-safe-send`).

## Linter rules

| Rule | Severity |
|---|---|
| hardcoded-secret (token shapes) | error |
| secret-shaped-parameter | error |
| credential-without-id / credential-inline-value | error |
| unauthenticated-webhook | error |
| raw-ip-in-url | error |
| literal-phone-number | warn |
| no-error-workflow, no-dry-run-switch | warn |
| exported-active | warn |
| pin-data-present | warn |

Run it as a pre-commit hook and in CI on every exported workflow. It does not replace a secret scanner; use both.

## Files

- `src/lint.mjs`, `src/cli.mjs` the linter
- `examples/lead-intake.workflow.json` a sanitized example that follows the patterns
- `test/lint.test.mjs`

License: All rights reserved. Published to read and evaluate; see LICENSE.
