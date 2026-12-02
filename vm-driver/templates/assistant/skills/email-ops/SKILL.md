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

Run `agentmail --help` or `agentmail <subcommand> --help` for full flags. Store any newly created service credentials in `~/assistant/.env` (automatically loaded in subsequent shell calls).
