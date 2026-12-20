# 02 · WhatsApp send: human-approved drafts only, with safety gates

**An AI agent can prepare WhatsApp messages but can never send free text.** It can only point at a draft that a human already reviewed. Then 10+ database checks decide whether the message actually goes out.

![overview](poster.png)

> Status: **in production since Nov 2026.** 23 nodes, Postgres + two WhatsApp providers. Failures go to [01 · Central error handler](../01-central-error-handler).

## Problem
Letting an LLM send WhatsApp messages is a liability. It can message the wrong person, send the same thing twice, reply while the business owner is already talking to that client, or blow past WhatsApp's spam thresholds and get the number banned. Prompt instructions don't prevent any of that. The guarantees have to live outside the model.

## How it works
![canvas](canvas.png)

_Canvas rendered from the exported `workflow.json` (node positions and connections as in n8n)._

```mermaid
flowchart TD
  W[Webhook<br/>header token] --> V[Validate params<br/>draft_id is a UUID, confirm=true]
  M[MCP tool sub-workflow<br/>owner_override forced false] --> V
  V --> C[Atomic claim<br/>kill switch + 30 min TTL<br/>draft to sending]
  C -->|claimed| G[Safety gates SQL]
  C -->|blocked / expired / refused| R[Respond with reason]
  G -->|any gate hit| R
  G -->|passed| P{Provider}
  P -->|A| H[Session health check] -->|logged in| S1[Send] --> L1[Parse + log result]
  H -->|down| D[Mark session down]
  P -->|B| S2[Send] --> L2[Parse + log result]
  L1 --> R
  L2 --> R
  D --> R
  R --> T[Telegram receipt<br/>sent or failed]
```

### The contract
The caller sends only `{ draft_id, confirm }`. The text, recipient and media are read from the `wa_outbox` table, where a person approved them. There is no field for free text.

### Atomic claim
A single SQL statement with three CTEs moves the draft from `draft` to `sending`, so two parallel executions can never both claim it. In the same statement:
- **Kill switch**: if `wa_send_switch.enabled` is false, the draft is marked `blocked / disabled`.
- **TTL**: a draft older than 30 minutes is marked `expired`. An approval doesn't stay valid forever.

### Safety gates (one SQL query; the first hit blocks the send with its reason)
| Reason | Rule |
|---|---|
| `hash_mismatch` | Re-hashes recipient + text (+ media hash, MIME, filename) and compares with the hash stored at approval. Nothing edited after approval goes out. |
| `media_hash_mismatch` / `media_missing` | Re-hashes the media bytes; missing or changed media is refused. |
| `media_type` / `media_needs_openwa` | Only PDF, PNG and JPEG, and only through the provider that supports documents. |
| `group_or_newsletter` / `invalid_number` | No group chats or channels; the number must be 8 to 15 digits. |
| `provider_config_missing` / `not_allowlisted` | The recipient must be on the configured allowlist. |
| `em_dash` | Drafts containing an em dash are refused (a tell-tale of unedited AI text). |
| `repeat` | The same text to the same number in the last 14 days, checked in the outbox **and** in the synced chat history. |
| `owner_active` | The owner wrote in that chat in the last 20 min, so the bot stays out. |
| `owner_active_needs_override` | 20 to 60 min: only an explicit human override lets it through, and the AI path can never set it. |
| `rate_limit` | At most 10 sends per hour and 40 per 24 h. |

## Failure handling
- **No automatic retries, by design.** A retried WhatsApp send can deliver twice. Every non-success is logged with the HTTP status, the provider response and a specific reason (e.g. `openwa_2xx_no_id_check_phone_before_retry`, `stevo_500_possible_logout_rescan_qr`), and a human decides.
- **Success means proof**: HTTP 2xx **and** a provider message id. A 200 with no id counts as failed.
- **Session down**: provider A's session is health-checked before sending. If it's logged out, the draft fails with `session down` instead of disappearing.
- **State machine in the DB**: `draft → sending → sent | failed | blocked | expired`. Every update has `WHERE status = 'sending'`, so a late or duplicate response can't overwrite a final state.
- **Privacy**: n8n execution data is not saved (`saveDataSuccessExecution: none`). Media bytes are deleted from the outbox after a successful send.
- **Who may call it**: the sub-workflow entry only accepts callers from an allowlist (`callerPolicy: workflowsFromAList`).

## Setup
1. Create the tables with [`schema.sql`](schema.sql) (Postgres 13+).
2. Import `workflow.json` and replace every `REPLACE_ME` credential (Postgres, header auth, provider API keys, Telegram).
3. Replace the provider hosts (`YOUR-...-HOST`), the webhook path `*-CHANGE-ME`, `REPLACE_WITH_01_CENTRAL_ERROR_HANDLER_ID` and `REPLACE_WITH_MCP_WORKFLOW_ID`.
4. Fill `wa_provider_config` (owner number, allowlist) and set `wa_send_switch.enabled = true` only when you're ready.

## Outcome
The AI drafts and a person approves. The database, not the prompt, guarantees that nothing unapproved, edited, duplicated or badly timed gets sent.
