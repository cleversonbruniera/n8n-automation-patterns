# Catalog: more workflows from the same instance

The 3 workflows in the root folder are the deep dives. This page is the breadth: other workflows from the same self-hosted n8n instance (about 200 in total), grouped by the problem they solve. **No JSON here on purpose.** Each export needs a careful manual scrub, so only the deep dives are published as files. Any of these can be walked through on a call.

Status: **P** = in production, **D** = built, not active.

## Reliability and monitoring
| Workflow | What it does | Pattern | Status |
|---|---|---|---|
| Monitor-of-the-monitor heartbeat | Every 5 min pushes a heartbeat to the uptime monitor and checks that its UI answers. Alerts only after 2 consecutive failures, max 1 alert per hour. | Dead-man switch with debounce + cooldown in workflow static data | P |
| Background worker heartbeat + dead-man | Workers POST a heartbeat (secret header checked by hash, 401 otherwise) and the state is upserted to a data table. Every 10 min: alert if a worker is silent > 30 min or reports DEGRADED, plus a "back to normal" message when it recovers. | Push heartbeat + scheduled dead-man, recovery notices | P |
| Message-ingest dead-man switch | Alerts when the WhatsApp ingest stops writing new messages. | Dead-man on data freshness | P |
| Daily version & change detector | SSH (forced command) snapshot of every container, grouped by compose project; detects image changes and host reboots, compares with the latest upstream GitHub release and writes a change log to Notion. Fails closed if Notion returns an error body. | Inventory + change log, paginated API reads, idempotent reboot rows (boot_id) | P |
| Weekly backups report | Weekly check of the backup jobs. | Scheduled audit | P |
| Weekly Postgres report | Weekly database health check. | Scheduled audit | P |
| Monthly cost report | Monthly infrastructure and SaaS cost roll-up. | Scheduled reporting | P |

## Spend and budget guardrails
| Workflow | What it does | Pattern | Status |
|---|---|---|---|
| Credit reconciliation watchdog | Every 6 h compares the data provider's *used credits* (free account endpoint) with the internal spend ledger for the current quota cycle. Any drift = someone spent outside the approved path, so it alerts. | Ledger vs source-of-truth reconciliation | P |
| Budget-capped contact lookup (MCP tool) | Lets an AI agent look up contacts with a hard cap of 3 credits per call, per-bucket budgets and a cache checked first. No sending, no purchases. | Tool-level budget enforcement for agents | P |

## AI agents with guardrails (MCP)
| Workflow | What it does | Pattern | Status |
|---|---|---|---|
| Task-queue writer for agents | Agents can create, claim, update and reassign tasks in one table and nothing else. Kill switch, `writes_enabled` flag, caps and an audit trail. | Narrow write surface + kill switch | P |
| Opportunity store | Append-only upsert/list with a dedup key (`source:external_ref`). Records only; never sends, submits or spends. | Idempotent append-only store | P |
| WhatsApp draft creator | Creates a draft (text + optional PDF/PNG/JPEG) in the outbox used by [02](../02-whatsapp-approved-send). Never sends. | Draft/approve split | P |

## Data enrichment
| Workflow | What it does | Pattern | Status |
|---|---|---|---|
| Voice-note transcription | Every minute takes up to 5 untranscribed voice notes, sends them to Whisper (Groq), writes the transcript back and deletes the stored audio base64 once transcribed. Errors are recorded per row, never retried in a loop. | Small-batch queue in Postgres, data minimization | P |
| Image description | Describes incoming images with a vision model and stores the text next to the message. | Async enrichment | P |

## Email deliverability and compliance
| Workflow | What it does | Pattern | Status |
|---|---|---|---|
| Bounce ingest to suppression list | Every 2 h reads bounce notices (read-only), hashes the failed address (sha256 of the lowercased address) and upserts it to the suppression list. The address itself is never stored. | Privacy-preserving suppression | P |
| Opt-out + kill switch for outreach | Opt-out handling and a global stop for outbound sales messages. | Compliance switch | P |

## Integrations
| Workflow | What it does | Pattern | Status |
|---|---|---|---|
| Help desk → SMS bridge | Replies written in a help-desk inbox go out as SMS through the telephony provider. | Channel bridge | P |
| Voice receptionist booking API (demo) | Backend for an AI voice receptionist: one endpoint returns open slots, another books the appointment and returns a confirmation code. | Tool endpoints for a voice agent | P (demo) |
| Lead intake v2 | Web lead → Postgres dedupe → 200 to the form → CRM pipeline → Telegram notice without PII. | Respond fast, process after; dedupe first | D |
