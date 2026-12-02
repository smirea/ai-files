# vm-driver

Reproducible setup and control kit for `agentvm` — a persistent, isolated Ubuntu 24.04 ARM64 workstation controlled from macOS via **T3 Code Linked Environments** and driven internally by **OpenCode** on **Amazon Bedrock (ZDR)**.

No secrets live in this folder (this repo is public). Credentials are generated on your Mac into `~/.config/vm-driver/vm.env` and injected over SSH into `agentvm:~/assistant/.env`, where they stay inside the VM's local-only Git repo.

## Architecture

- **Containment (`--net-softnet`):** Full public internet access inside the VM, home LAN / peer Macs blocked at the host by Tart's `softnet`, zero shared Mac folders, zero personal SSH/GitHub/`env-manager` access, clipboard kept enabled via VNC.
- **Control plane from Mac:**
  - `com.stefan.agentvm-tunnel` maintains both `http://127.0.0.1:13773 -> agentvm:3773` (T3 control plane) and reverse tunnel `agentvm:11234 -> Mac:11234` (local LM Studio provider) across VM DHCP IP changes, without poking any holes in `--net-softnet`.
  - `com.stefan.agentvm-lmstudio-proxy` runs a loopback-only allowlisting proxy ([lmstudio-proxy.ts](./lmstudio-proxy.ts)) in front of Mac LM Studio (`127.0.0.1:1234`): exposes only inference (`/v1/chat/completions`, `/v1/responses`, `/v1/messages`) and sanitized tool-capable model lists (`/v1/models`, `/api/v1/models`), blocks `/api/*` management/download/Mac-MCP endpoints (`403`), JIT-loads models via `lms load --context-length 65536 --ttl 1200` (64k context for OpenCode + MCP tools, 20m idle unload), caps concurrency (`2`), and provides a virtual `lmstudio/active` alias (preferring loaded models with `>=32k` context).
  - `setup.ts` and `agentvm relink` auto-link both the **T3 Linked Environment** (for agents) and the **T3 Code Desktop app** (`t3code://pair` over `127.0.0.1:13773`) whenever either isn't already linked.
  - `com.stefan.agentvm-relink` silently renews the Linked Environment in the background before its 30-day expiry.
  - `agentvm` CLI (linked to `~/bin/agentvm`) provides SSH, one-shot `agentvm run`, `agentvm vnc`, and explicit `push`/`pull`.
- **Harness inside VM:** **T3 Code + OpenCode only** (no personal Claude/Codex/Grok subscriptions).
- **Providers inside VM:**
  - **Scoped ZDR Bedrock models:** Dedicated IAM user `agentvm-bedrock` with a Bedrock API key allowed to invoke *only* 3 ZDR-native models — leaving the rest of your AWS account unrestricted on `inherit`:
    - **Amazon Ergo** (`global.amazon.ergo-1.0`, default fast text/tree driver)
    - **Amazon Nova 2 Lite** (`global.amazon.nova-2-lite-v1:0`, cheap fast vision)
    - **Claude Sonnet 4.6** (`global.anthropic.claude-sonnet-4-6`, strong visual GUI driver)
    - Guarded by a **$50/mo AWS Budget** with an 80% email alert and an automatic `APPLY_IAM_POLICY` Deny cutoff at 100%.
  - **Local Mac LM Studio (`lmstudio/*`):** Auto-discovers all tool-capable LLMs downloaded in LM Studio on your Mac via OpenCode's native `lmstudio` provider (`http://127.0.0.1:11234/v1`) plus `lmstudio/active` (tracks whichever model you currently have loaded in LM Studio).
- **Self-evolving workspace (`~/assistant/`):** Local-only Git repo (no remotes) registered as the VM's default T3 project. Holds `AGENTS.md`, `memory/`, `skills/` (loaded by OpenCode), `scripts/`, and `.env` (tracked locally for history).
- **Browser, desktop & email stack:** T3 built-in `preview_*`, `agent-browser` (persistent Chromium + Firefox profiles), `cua-driver` (telemetry off), `tesseract` local OCR, and **AgentMail** (`agentmail` CLI + MCP).
- **Daily unattended auto-updates (`agentvm-update.timer`):** Runs `agentvm-update` daily inside the VM (`Persistent=true`, catches up on wake) with zero prompts — updates APT (`full-upgrade` + `autoremove`, including Firefox & Node.js), Snap, Bun + all global Bun packages (`opencode`, `agent-browser`, `agentmail-cli`, etc.), `uv` + all `uv` tools, Playwright ARM64 Chromium (via stable `~/.local/bin/agentvm-chromium` symlink), `cua-driver` (keeping telemetry off), and `t3` (`t3 update --yes`).

## First-Time Setup

1. Install Tart's `softnet` isolator and grant SUID once so `launchd` can run `--net-softnet`:
   ```bash
   brew tap openai/tools
   brew trust --formula openai/tools/softnet
   brew install softnet
   SOFTNET_BIN="$(readlink -f "$(which softnet)")"
   sudo chown root "$SOFTNET_BIN" && sudo chmod +s "$SOFTNET_BIN"
   ```

2. Create the scoped Bedrock IAM user, API key, and $50 auto-Deny budget:
   ```bash
   aws login --profile personal
   ./vm-driver/aws-setup.ts --profile personal --region us-west-2 --budget-usd 50 --alert-email you@example.com
   ```

3. Add your AgentMail API key to `~/.config/vm-driver/vm.env`:
   ```bash
   echo 'AGENTMAIL_API_KEY=am_us_...' >> ~/.config/vm-driver/vm.env
   ```

4. Provision `agentvm`, switch it to `--net-softnet`, inject `~/assistant/.env`, and link it to T3 Code:
   ```bash
   ./vm-driver/setup.ts
   ```

## Daily Commands

```bash
agentvm status          # VM + tunnel launchd status
agentvm vnc             # Open Screen Sharing (copy/paste, manual logins, CAPTCHAs/2FA)
agentvm ssh             # Shell into the VM
agentvm run "..."       # One-shot OpenCode run inside ~/assistant
agentvm pull <vm> <mac> # Explicitly copy a file out of the VM
agentvm push <mac> <vm> # Explicitly copy a file into the VM
agentvm relink          # Link/renew agentvm in T3 Code (Linked Environment + Desktop app; add --force to re-pair)
agentvm update          # Trigger the unattended VM tool updater immediately (or `agentvm update --log`)
```

Re-running `./vm-driver/setup.ts` anytime updates tools and configs without overwriting evolved files in `~/assistant/memory/`, `~/assistant/skills/`, `~/assistant/AGENTS.md`, or self-created keys in `~/assistant/.env`.
