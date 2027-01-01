# vm-driver

Reproducible setup and control kit for `agentvm`, a persistent Ubuntu 24.04 ARM64 workstation linked to T3 Code on macOS. By default, fresh VMs install **Pi** only (`--pi-only`); pass `--all-harnesses` to also install and enable **Codex, Grok Build, Claude Code and Antigravity** (rerunning setup preserves whichever harness mode the VM already uses). Pi remains the default for new VMs and for `agentvm run`.

No secrets live in this folder (this repo is public). Credentials are generated on your Mac into `~/.config/vm-driver/vm.env` and injected over SSH into `agentvm:~/assistant/.env`, where they stay inside the VM's local-only Git repo.

## Harnesses

In T3 Code, open **Settings → Providers**, select the VM and sign in to each provider you want to use. Setup keeps the Mac's personal logins off the VM. Running setup again preserves VM sign-ins, custom provider instances and your default model.

| Provider | VM command | How T3 connects |
| --- | --- | --- |
| Codex | `codex` | Uses the VM's Codex CLI login. Bun manages `@openai/codex`. |
| Grok Build | `grok` | T3 uses its bundled SDK under the driver ID `cursor`. Its login is separate from the Grok CLI. |
| Claude Code | `claude` | Uses the VM's Claude Code login. |
| Antigravity | `agy` | T3 runs `agy acp` with its own sign-in. |
| Pi | `pi` | Uses the scoped Bedrock credentials or the Mac's local models described below. |

The daily updater runs `grok update`, `claude update` and `agy update` when installed, alongside the Bun updates for Pi (and Codex if installed). Pass `--pi-only` to strip/disable the extra harnesses on a VM, or `--all-harnesses` to enable all five.

## Architecture

- **Network access** — Tart's `--net-softnet` allows public internet access. The [launch agent](templates/com.stefan.agentvm.plist.tmpl) adds `--net-softnet-allow=192.168.1.0/24` so the VM can reach devices on the home LAN, including peer Macs. The rule applies on any network using that subnet. It forwards no ports to the VM.
- **Host isolation** — No shared Mac folders or personal SSH, GitHub, or `env-manager` credentials. VNC clipboard sharing stays enabled.
- **Control plane from Mac:**
  - `com.stefan.agentvm-tunnel` maintains both `http://127.0.0.1:13773 -> agentvm:3773` (T3 control plane) and reverse tunnel `agentvm:11234 -> Mac:11234` (local LM Studio provider) across VM DHCP IP changes, without poking any holes in `--net-softnet`.
  - `com.stefan.agentvm-lmstudio-proxy` runs a loopback-only multi-engine allowlisting proxy ([lmstudio-proxy.ts](./lmstudio-proxy.ts)) on `127.0.0.1:11234`: exposes only inference (`/v1/chat/completions`, `/v1/responses`, `/v1/messages`) and sanitized tool-capable model lists (`/v1/models`, `/api/v1/models`), blocks management/MCP endpoints (`403`), and routes each local model to its fastest native backend on Apple Silicon:
    - **`mlx-serve`** (`:11235`, managed JIT + idle TTL): models in `~/models/` (`Qwen3.8-Flash-Next` with `--lm-head-mxfp8`, `--prefix-cache-mem 8GB`, `--prefix-cache-entries 16`, `--prefix-cache-disk 20GB`, 200k ctx; `Inkling-2-Mini` with native `inkling2` Metal plugin and 128k ctx).
    - **`oMLX`** (`:11236`, managed JIT + idle TTL): MXFP4 Qwen3.5/3.6 models (`Ornith-1.5-35B-A3B` with BF16 custom Metal kernels, 8 GB hot prefix cache + 32 GB SSD spillover, unlocked clean `reasoning_effort: "none"`).
    - **LM Studio** (`:1234`, optional): remaining tool-capable LM Studio models via `lms load --parallel 1`.
    - **Co-residency (`AGENTVM_LOCAL_MEM_BUDGET_GIB=98`):** keeps `Qwen3.8-Flash-Next` (~70 GiB) + `Ornith-1.5-35B` (~19 GiB) co-resident simultaneously with zero reload overhead, evicting LRU idle backends only when a load exceeds budget; serializes inference (`maxConcurrent=1`), provides `lmstudio/active`, translates reasoning budgets per backend (`reasoning_budget` / `thinking_budget` / `thinking_budget_tokens`), and watches `~/models` + LM Studio's models folder via FSEvents to auto-sync Pi's `models.json` on both the Mac host and `agentvm`.
  - `setup.ts` and `agentvm relink` auto-link both the **T3 Linked Environment** (for agents) and the **T3 Code Desktop app** (`t3code://pair` over `127.0.0.1:13773`) whenever either isn't already linked.
  - **Phones & other devices (tailnet only):** `agentvm serve` publishes the same tunnel through the Mac's Tailscale Serve at `https://<mac>.ts.net:8443`, reachable only inside your tailnet, with no public relay and no change to `--net-softnet`. `agentvm pair` mints a 15-minute pairing link + QR to add agentvm in the T3 Code mobile app. T3 Connect is deliberately not used: its relay is T3's hosted service (baked into the build), and it would give the VM a public endpoint.
  - `com.stefan.agentvm-relink` silently renews the Linked Environment in the background before its 30-day expiry.
  - `agentvm` CLI (linked to `~/bin/agentvm`) provides SSH, one-shot `agentvm run`, `agentvm vnc`, `agentvm sync-models`, and explicit `push`/`pull`.
- **T3 Code and Pi** start with `read`, `bash`, `edit`, `write` and `tool_search`. Use `tool_search("web")` to load `web_search` and `web_fetch`. Keep `web_*` in the launch arguments because listing the names individually makes Pi load them immediately. [lazy-context.ts](templates/pi-extensions/lazy-context.ts) keeps Pi’s skill descriptions, documentation index and T3 instructions out of the initial request. Search for `skills`, `pi docs` or `t3` to load them. T3 discovery exposes the five delegation and thread tools allowed by the VM launch arguments. The extension uses the current branch’s discovery history when resuming a session.
  - Pi keeps 12,000 recent tokens when compacting and reserves 20,000 tokens in each model’s context window. On Qwen3.8 Flash Next, compaction starts above 180,000 tokens.
  - `pi-loop-police` interrupts reasoning and tool loops. `scoped-bedrock.ts` hides Bedrock models outside the allowed catalog.
- **Providers inside VM:**
  - **Scoped ZDR Bedrock models:** Dedicated IAM user `agentvm-bedrock` with a Bedrock API key allowed to invoke *only* 3 ZDR-native models — leaving the rest of your AWS account unrestricted on `inherit`:
    - **Amazon Ergo** (`global.amazon.ergo-1.0`, default fast text/tree driver)
    - **Amazon Nova 2 Lite** (`global.amazon.nova-2-lite-v1:0`, cheap fast vision)
    - **Claude Sonnet 4.6** (`global.anthropic.claude-sonnet-4-6`, strong visual GUI driver)
    - Guarded by a **$50/mo AWS Budget** with an 80% email alert and an automatic `APPLY_IAM_POLICY` Deny cutoff at 100%.
  - **Local Mac LM Studio (`lmstudio/*`):** Auto-synced into `~/.pi/agent/models.json` via `agentvm-sync-pi-models` (triggered automatically by `lmstudio-proxy.ts` when LM Studio models change, plus `agentvm sync-models` on demand), including `lmstudio/active` (`lm_active`). Reasoning models expose T3 Code's full thinking dropdown: `off` sends `reasoning_effort: "none"`, on/off models map `minimal` / `low` / `medium` / `high` to `thinking_budget_tokens` (`256` / `512` / `1536` / `4096`) via per-model `samplingParamsByThinkingLevel` (leaving Bedrock's global thinking budgets untouched) and `xhigh` to uncapped (`null`), while `lmstudio-proxy.ts` clamps budgets to preserve answer room when `max_tokens` is tight and strips reasoning params if `active` points at a non-reasoning model. Standing naming rule: `<model>_<mem>gb_<tag>` (model family/version, binary GiB size, short meaningful identifier).
- **Workspace and global instructions** — `~/assistant` is the default T3 project and a local-only Git repo. Its `CLAUDE.md` points to `AGENTS.md`. Setup links its skills into `~/.agents/skills`, `~/.claude/skills` and `~/.gemini/config/skills`. The [VM instructions](templates/global-AGENTS.md) live in a managed `<!-- vm-driver:start -->`…`<!-- vm-driver:end -->` block inside `~/.pi/agent/AGENTS.md` (with links at `~/AGENTS.md`, `~/.codex/AGENTS.md`, `~/.grok/AGENTS.md`, `~/.claude/CLAUDE.md` and `~/.gemini/GEMINI.md`) so rerunning setup updates the shared base while preserving VM-local sections placed outside the markers. Existing custom files and skill directories are preserved.
- **Public web research** uses [web.ts](templates/pi-extensions/web.ts). It sends a query or URL to Firecrawl on demand and tries Exa on errors, timeouts or empty results. Both hosted endpoints work without credentials and can rate-limit requests. Keep private data out of queries and URLs. Search returns three distinct links with short snippets by default (up to five). Page reads request about 4,000 characters at a time. Pass the same URL and returned cursor to continue with the same provider. If a continuation fails, retry without the cursor to allow fallback.
- **Browser, desktop & email stack:** T3 built-in `preview_*`, `agent-browser` (persistent Chromium + Firefox profiles), `cua-driver` CLI (telemetry off), `tesseract` local OCR, and **AgentMail** (`agentmail` CLI).
- **Daily unattended auto-updates (`agentvm-update.timer`):** Runs `agentvm-update` daily inside the VM (`Persistent=true`, catches up on wake) with zero prompts — updates APT (`full-upgrade` + `autoremove`, including Firefox & Node.js), Snap, Bun + all global Bun packages (`pi`, `agent-browser`, `agentmail-cli`, etc.), `uv` + all `uv` tools, Playwright ARM64 Chromium (started by `~/.local/bin/agentvm-chromium`, which picks the newest and switches off its leaking toolbar), `cua-driver` (keeping telemetry off), `t3` (`t3 update --yes`), and Pi model catalogs.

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
   For an additional named VM (e.g. on a Mac without local MLX models), clone `ghcr.io/cirruslabs/ubuntu:24.04` first and pass `--name` and dedicated ports:
   ```bash
   tart clone ghcr.io/cirruslabs/ubuntu:24.04 agentvm-myproj
   tart set agentvm-myproj --cpu 4 --memory 4096 --disk-size 50 --display 1440x900
   ./vm-driver/setup.ts --name agentvm-myproj --user stefan --t3-port 13774 --tailnet-port 8444 --skip-lmstudio
   ```

## Screen Sharing

On the Mac hosting the VM, run these commands in a private terminal. For a named VM, use its command in place of `agentvm`.

```bash
agentvm vnc-password
agentvm vnc
```

Paste the eight-character password into Screen Sharing, select **Remember password**, and sign in. After that, just run `agentvm vnc`. SSH keys authenticate the command that retrieves the password. Screen Sharing uses the separate VNC password.

From another Mac with SSH access over Tailscale, set both the host and the Linux username for the two commands. For example, in a subshell:

```bash
(
  export AGENTVM_HOST=agentvm-myproj AGENTVM_USER=stefan
  agentvm vnc-password
  agentvm vnc
)
```

Setup generates a password once per VM in `~/.vnc/agentvm-password` (mode 600). Keep it out of logs and git. If an older desktop hangs at **Connecting**, rerun setup with the original VM options. It upgrades the original passwordless x11vnc service and leaves custom services alone. For a custom service, use its existing password.

## Daily Commands

```bash
agentvm status          # VM + tunnel launchd status
agentvm vnc             # Open Screen Sharing (copy/paste, manual logins, interactive desktop)
agentvm ssh             # Shell into the VM
agentvm run "..."       # One-shot Pi run inside ~/assistant (pass --model lmstudio/active to use Mac LM Studio)
agentvm sync-models     # Sync Mac LM Studio models into Pi's models.json immediately
agentvm pull <vm> <mac> # Explicitly copy a file out of the VM
agentvm push <mac> <vm> # Explicitly copy a file into the VM
agentvm forward 9222 9222 # Reach a port inside the VM on the Mac's 127.0.0.1 until stopped (e.g. a browser's DevTools)
agentvm pair            # Pairing link + QR to add agentvm to T3 Code on your phone (over Tailscale)
agentvm relink          # Link/renew agentvm in T3 Code (Linked Environment + Desktop app; add --force to re-pair)
agentvm update          # Trigger the unattended VM tool updater immediately (or `agentvm update --log`)
```

Re-running `./vm-driver/setup.ts` anytime updates tools and configs without overwriting files in `~/assistant/` or self-created keys in `~/assistant/.env`.
