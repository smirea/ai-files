---
name: browser-ops
description: Drive browsers and desktop GUIs efficiently inside agentvm using web search/fetch, agent-browser accessibility trees, and cua-driver CLI.
---

# Browser & Desktop Operations

Pick the lightest tool that fits the job. `DISPLAY=:0`, `AGENT_BROWSER_EXECUTABLE_PATH`, and `AGENT_BROWSER_PROFILE` are already exported in every shell, and `cua-driver.service` is already running.

**Bot-protected sites (DataDome/Cloudflare/Kasada etc.): use `zsb`, not raw `agent-browser`.**
`zsb` hardens launch flags, pins per-domain persistent profiles (reputation), enforces one-Chrome-at-a-time and a per-domain rate limit, normalizes the display, and its clicks/types go through Bezier-trjectory trusted input (`zin`).

```bash
zsb open https://site.com/         # hardened launch + warmup; prints session name
zsb clickel "button:text"          # resolve CSS selector -> trajectory click
zsb click <x> <y> [--xtest]        # viewport-px click; --xtest = real X cursor events
zsb type <sel> "text"              # randomized per-key delay
zsb ab snapshot -i -c              # passthrough for everything else
```
Reputation-pinned domains live in `~/.config/zsb/sessions.map`. Fingerprint self-check probes: `~/assistant/scripts/fp/`. Full findings: `~/assistant/research/vm-anti-detection.md`.

## 1. Web Search & Page Fetch (Keyless)

- For public research, load both tools with `tool_search("web")`. Use `web_search` with a query (default 3 results, max 5). Use `web_fetch` with a URL and pass the returned cursor only if you need more text. Firecrawl and its automatic fallback Exa receive public queries or URLs only. Keep private data out of both.
- For clean Markdown conversion of any public URL from shell: `curl -fsSL "https://r.jina.ai/<url>"`.

## 2. `agent-browser` (persistent logged-in sessions)

Persistent Chromium profile and sandboxed ARM64 Chromium path are already configured via env. Batch sequential steps cleanly in one shell command when practical:

```bash
agent-browser --headed open https://example.com
agent-browser snapshot -i -c       # compact interactive elements with @e1, @e2 refs (add -d/-s or --delta on large pages)
agent-browser click @e1
agent-browser fill @e2 "hello"
agent-browser get text body
agent-browser close

# Native Firefox engine (when a site behaves better in Firefox)
agent-browser --engine firefox --profile ~/.local/share/agent-browser/firefox-profile --headed open https://example.com
```

## 3. `cua-driver` CLI (native desktop apps & dialogs)

Use the `cua-driver` CLI (`cua-driver call ...`, read `skills/cua-driver/SKILL.md`) for native desktop apps or OS dialogs. Pass `include_screenshot: false` on text-only models.

## 4. Quick Local OCR Fallback

If a canvas or image lacks accessibility text on a text-only model:
```bash
agent-browser screenshot /tmp/page.png && tesseract /tmp/page.png stdout 2>/dev/null
```

## 5. Bot challenges, 2FA, and verification gates

Handle these yourself first — do not stop at the first challenge and do not offload it to the user by default:

- Retry with a different engine or browser (`--engine firefox`, a headed session on VNC `:5900`), and reuse the persistent profile that already holds cookies/reputation instead of a fresh one.
- Behave like a human: `type --delay 40–60`, pauses between actions, no instant form fills or click storms — ML scoring weighs mouse/scroll/timing traces.
- On bot-protected sites, use the hardened launcher and trajectory input (`zsb` / `zin`) instead of raw `agent-browser`.
- Only involve the user as a genuine last resort (something physically tied to their personal account), and keep working on everything else meanwhile.
