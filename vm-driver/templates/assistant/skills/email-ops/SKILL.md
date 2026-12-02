---
name: email-ops
description: Manage the assistant's independent AgentMail inbox for signups, verification codes, and email workflows.
---

# Email Operations (AgentMail)

You have your own standalone email identity via **AgentMail** (`AGENTMAIL_API_KEY` in `~/assistant/.env`). Both the **`agentmail` CLI** and the **`agentmail` MCP server** are available.

## Common CLI Commands

```bash
set -a; source ~/assistant/.env; set +a

# List existing inboxes
agentmail inboxes list --format json

# Create a new inbox (first time or for a separate purpose)
agentmail inboxes create --format json

# List recent messages / threads in an inbox
agentmail messages list --inbox-id <inbox_id> --format json

# Read a specific message (e.g. extract signup verification link or OTP code)
agentmail messages get --inbox-id <inbox_id> --message-id <message_id> --format json

# Send or reply
agentmail messages send --inbox-id <inbox_id> --to <addr> --subject "<subj>" --text "<body>"
```

Run `agentmail --help` or `agentmail <subcommand> --help` for exact flags if any command syntax changes.

## Rules

- Record your primary inbox address and ID in `memory/sites.md` once created so future sessions reuse the same address instead of spawning duplicates.
- When signing up for a service, store the generated password / API token in `~/assistant/.env`, note the service + env var name in `memory/sites.md`, and commit to local git.
