# 01 · Central error handler

**One error workflow for the whole instance:** every failure becomes a logged incident, and the on-call person gets one alert per workflow per hour, not a flood.

![overview](poster.png)

> Status: **in production since Oct 2026**, wired as the `errorWorkflow` of the other production workflows (including [02](../02-whatsapp-approved-send)).

## Problem
n8n fails quietly by default. A webhook that breaks at 2 AM shows up only in the execution list, and nobody reads that. Adding an alert node to each workflow duplicates logic and, when an upstream API goes down, sends 200 emails in 10 minutes.

## How it works
![canvas](canvas.png)

_Canvas rendered from the exported `workflow.json` (node positions and connections as in n8n)._

```mermaid
flowchart LR
  A[Any workflow fails] -->|errorWorkflow setting| B(Error Trigger)
  B --> C[Build incident summary<br/>workflow, node, error, execution link]
  C --> D[Log incident<br/>Notion database]
  C --> E{Throttle<br/>1 per workflow per hour}
  E -->|first in the hour| F[Email alert]
  E -->|repeat| G((dropped<br/>still logged))
```

| Node | What it does |
|---|---|
| Error Trigger | Receives every failure from workflows that point to this one in *Settings → Error workflow*. |
| Build incident summary | One line: workflow, failing node, first 120 chars of the error, link to the execution. |
| Log incident | Writes the incident to a Notion database (title, summary, date, health). **Every** failure is logged. |
| Throttle 1/hour per workflow | Keeps the last alert time per workflow id in workflow static data. A repeat within the hour returns no items, so no email. |
| Email alert | One email with the summary and the execution link. |

## Failure handling
- **Alert storms**: throttled per workflow, so one broken API produces one email, while the log still records each failure.
- **The log write fails**: it runs on its own branch, so the alert still goes out.
- **No secrets in alerts**: only the workflow name, node name and a trimmed error message are sent. Payload data is never included.

## Setup
1. Import `workflow.json`.
2. Set the env var `N8N_EDITOR_BASE_URL` (used to build execution links).
3. Replace the `REPLACE_ME` credentials (Notion API, Gmail) and the Notion database id placeholder.
4. In every workflow you want covered: *Settings → Error workflow → this workflow*.

## Outcome
One place to see what broke and when, and alerts that people still read because they don't arrive by the hundred.
