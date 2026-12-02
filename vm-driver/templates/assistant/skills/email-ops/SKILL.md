---
name: email-ops
description: Manage the assistant's independent AgentMail inbox for signups, verification codes, and email workflows.
---

# Email Operations (AgentMail)

`AGENTMAIL_API_KEY` is already loaded in every shell command from `~/assistant/.env`. Use the `agentmail` CLI directly:

```bash
# List existing inboxes
agentmail inboxes list --format json

# Create a new inbox
agentmail inboxes create --format json

# List recent messages / threads in an inbox
agentmail messages list --inbox-id <inbox_id> --format json

# Read a specific message (verification link, OTP, etc.)
agentmail messages get --inbox-id <inbox_id> --message-id <message_id> --format json

# Send or reply
agentmail messages send --inbox-id <inbox_id> --to <addr> --subject "<subj>" --text "<body>"
```

Run `agentmail --help` or `agentmail <subcommand> --help` for full flags.

## Rules

- Record your primary inbox address and ID in `memory/sites.md` once created so future sessions reuse it.
- Store any service passwords or API tokens from signups in `~/assistant/.env` (automatically loaded in subsequent shell calls), note the variable name in `memory/sites.md`, and commit to local git.
