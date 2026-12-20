# 03 · Stripe `invoice.paid` → accounting payment (idempotent) + team note

**When a Stripe invoice is paid, the payment is recorded in the accounting system exactly once,** even when Stripe retries the webhook. The account manager then gets a private note on the customer's support conversation.

![overview](poster.png)

> Status: **built and staged, not live yet.** 32 nodes. It hasn't processed real payments; read it as a design sample, not a production track record. Failures go to [01 · Central error handler](../01-central-error-handler).

## Problem
Stripe delivers webhooks *at least once*. A naive "on invoice.paid → create payment" flow doubles revenue in the books on every retry, trusts a payload anyone can POST, and fails silently when the customer doesn't exist yet in the accounting system.

## How it works
![canvas](canvas.png)

_Canvas rendered from the exported `workflow.json` (node positions and connections as in n8n)._

```mermaid
flowchart TD
  A[Stripe webhook] --> B[Parse event<br/>keep only the invoice id]
  B -->|not invoice.paid| Z[Result: ignored]
  B --> C[Re-fetch invoice from Stripe API<br/>restricted key]
  C --> D[Validate<br/>id match, paid, livemode, USD, amount > 0]
  D -->|invalid| Z2[Result: failed + reason]
  D --> E[Find accounting invoice by Stripe id<br/>Find payment by Stripe id]
  E --> F{Decide}
  F -->|payment exists or invoice paid| Y[Result: dup / no-op]
  F -->|invoice found, amount matches| P[Record payment<br/>paymentReceiveNo = STRIPE-in_id]
  F -->|no invoice| G[Find or create customer by email] --> H[Create invoice] --> P
  F -->|ambiguous / mismatch| Z2
  P --> R[Result: ok]
  R --> N[Find support conversation<br/>metadata or latest by contact]
  N --> O[Private note to the team<br/>nothing sent to the customer]
  Z2 --> T[Telegram alert, no PII]
```

## Design decisions
- **The payload is only a hint.** The workflow keeps the invoice id (regex `^in_[A-Za-z0-9]+$`) and re-reads the invoice from the Stripe API. A forged POST can at most trigger a read of a real invoice.
- **Idempotency key = Stripe invoice id.** Before writing anything it searches the accounting system for a payment *and* an invoice carrying that id. The payment number is deterministic (`STRIPE-<in_id>`), so the next replay finds it and turns into a no-op.
- **Fail closed on ambiguity.** More than one matching invoice, or an amount that doesn't match the open balance: it stops and alerts instead of guessing.
- **Single exit.** Every branch ends in one `Result` node with `ok | dup | ignored | failed` plus a reason, which makes executions easy to audit.
- **No PII in alerts.** The Telegram alerts carry the status, reason and invoice id only. The customer note lives in the private team note, and the customer is never messaged.

## Known gap (honest note)
The webhook does **not** verify `Stripe-Signature` yet. The re-fetch-and-validate step limits the damage (a forged event can't invent an amount), but adding signature verification is the first thing to do before going live.

## Setup
1. Import `workflow.json`. Replace each `REPLACE_ME` credential: Stripe (restricted key, read invoices), the accounting API token and org header, the support desk API token and Telegram.
2. Replace `YOUR-BIGCAPITAL-HOST`, `YOUR_BIGCAPITAL_ORG_ID`, `YOUR-CHATWOOT-HOST` and `YOUR_ACCOUNT_ID`, and set the env vars `ACCOUNTING_DEPOSIT_ACCOUNT_ID` and `ALERT_TELEGRAM_CHAT_ID`.
3. Point a Stripe webhook (event `invoice.paid`) to the `*-CHANGE-ME` path.
4. Test in Stripe test mode with the `livemode` check relaxed, then replay the same event twice: the second run must end as `dup`.

Stack: Stripe · Bigcapital (open-source accounting) · Chatwoot · Telegram.
