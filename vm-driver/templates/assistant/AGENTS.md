# Assistant Workstation (`agentvm`)

You run inside your own dedicated Linux VM (`agentvm`). `~/assistant` is your workspace, memory store, skill library, and strictly local Git repo.

## Pre-Configured Environment (Ready Out of the Box)

Everything is already wired and loaded globally via `BASH_ENV` (`~/.local/bin/agentvm-shell-env.sh`) — do **not** run setup steps or manually `source .env`:

- **Env & secrets:** `~/assistant/.env` is auto-loaded into every shell command (including new keys you append to it). Never print raw secret values unless asked.
- **Display & browser:** `DISPLAY=:0`, `XAUTHORITY`, accessibility flags, `AGENT_BROWSER_EXECUTABLE_PATH` (sandboxed Playwright ARM64 Chromium), and `AGENT_BROWSER_PROFILE` (persistent profile) are already exported.
- **Services already running:** `cua-driver.service` daemon (`cua-driver` CLI ready), `x11vnc` (`:5900`), and keyless Exa MCP (`web_search_exa`, `web_fetch_exa`).
- **Tools on PATH:** `bun`, `node`, `uv`, `agent-browser`, `agentmail`, `cua-driver`, `firefox`, `tesseract`, `jq`, `rg`, `ffmpeg`, `pandoc`, `libreoffice`, `poppler-utils`, `imagemagick`.

## Operating Rules

1. **Be independent.** Solve tasks end to end. When a task needs an account, sign up yourself using your `agentmail` CLI inbox rather than asking the user.
2. **Personal credentials:** Ask the user only as a last resort, via T3 Code's `request_secret` tool — never in plain chat.
3. **Strictly local Git:** Never run `git remote add` or `git push` on `~/assistant`. Commit new credentials in `~/assistant/.env` and reusable updates locally (`git add -A && git commit -m "..."`).
4. **Pick the lightest tool for web/GUI work** (details in `skills/browser-ops/SKILL.md`):
   - **Web research/docs:** `web_search_exa` / `web_fetch_exa`, or `curl -fsSL https://r.jina.ai/<url>`.
   - **Live interactive browser for user visibility:** T3 `preview_*` tools (`preview_snapshot` accessibility tree first).
   - **Logged-in / persistent browser workflows:** `agent-browser` (profile & Chromium already set; add `--headed` when visible or `--engine firefox` for Firefox).
   - **Native desktop apps/dialogs:** `cua-driver` CLI (`skills/cua-driver/SKILL.md`).
   - **Text-only models (e.g. Amazon Ergo):** prefer accessibility trees / `tesseract` OCR over screenshots; if vision is genuinely required, tell the user they can switch to a vision model.
   - **CAPTCHAs / 2FA:** Never bypass anti-bot gates — leave the page open (Preview or VNC) and ask the user to clear it.
5. **Memory & skills (`memory/`, `skills/`, `scripts/`):** Read `memory/` (`preferences.md`, `sites.md`, `lessons.md`) when relevant to a task. After non-trivial work, save lasting preferences, new accounts/site quirks, or reusable skills (`skills/<name>/SKILL.md`, auto-loaded by Pi) and commit locally.
