# Real n8n workflows (sanitized)

Three workflows exported from a self-hosted n8n instance I design and run: about 200 workflows across an immigration-services office, a car-hauling dispatch operation and an AI automation agency. They were picked to show **how failures are handled**, not how many nodes fit on a canvas.

| # | Workflow | What it proves | Status |
|---|---|---|---|
| 01 | [Central error handler](01-central-error-handler) | One error workflow for the instance: incident log + throttled alerts | Production |
| 02 | [WhatsApp send with human approval](02-whatsapp-approved-send) | AI drafts, a human approves, and the database enforces 10+ safety gates; atomic claim, no blind retries | Production |
| 03 | [Stripe → accounting, idempotent](03-stripe-to-accounting-idempotent) | Webhook replay safety, re-fetch instead of trusting the payload, fail closed on ambiguity | Staged, not live |

More from the same instance (17 workflows, described without JSON): **[catalog](catalog)**.

## Patterns you'll see across them
- **Explicit outcomes over silent success**: every path ends in a named status with a reason.
- **Idempotency by design**: deterministic keys, atomic state transitions, `WHERE status = ...` guards.
- **No blind retries where a retry is harmful** (messages, payments). A human decides with the logged reason.
- **Alerts without PII**, and execution data not stored where it contains personal data.
- **A central error workflow** wired into every production workflow.

## What was removed
Each export was sanitized before publishing: credentials (replaced with `REPLACE_ME`), webhook paths and ids, hostnames, database/sheet/chat ids, phone numbers, emails, client and company names. Placeholders look like `YOUR-...-HOST` or `REPLACE_WITH_...`. Logic, node structure and SQL are unchanged apart from translated labels.

## How these were built
I design the flows, own the decisions and run them in production. AI coding agents (Claude) helped write and review parts of the code and SQL, the same way I work with clients.

## Linter results (this repo's own `src/cli.mjs`)
| Workflow | Result | Why |
|---|---|---|
| 01 | PASS, 2 warnings | It *is* the error workflow, so it has no error workflow of its own; it only logs and notifies, so there is no dry-run switch. |
| 02 | PASS, 1 warning | The dry-run role is played by a database kill switch (`wa_send_switch`, off by default) instead of a Config node. |
| 03 | **FAIL**, 1 error | `unauthenticated-webhook`: the known gap described in its README (no Stripe signature check yet). Left visible on purpose. |

## Import
n8n → *Workflows → Import from file* → `workflow.json`, then follow the Setup section in each README.
