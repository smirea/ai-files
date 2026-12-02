---
name: browser-ops
description: Drive browsers and desktop GUIs efficiently inside agentvm using web search/fetch, accessibility trees (T3 preview, agent-browser), and cua-driver CLI.
---

# Browser & Desktop Operations

Pick the lightest tool that fits the job. `DISPLAY=:0`, `AGENT_BROWSER_EXECUTABLE_PATH`, and `AGENT_BROWSER_PROFILE` are already exported in every shell, and `cua-driver.service` is already running.

## 1. Web Search & Page Fetch (Keyless)

- Use `web_search_exa` and `web_fetch_exa` for web research and docs without launching a browser.
- For clean Markdown conversion of any public URL from shell: `curl -fsSL "https://r.jina.ai/<url>"`.

## 2. T3 Preview (`preview_*` MCP tools)

Use when the user should watch live in T3 Code:
- `preview_open` -> `preview_snapshot` (compact `accessibilityTree` with `aria-ref=...`) -> `preview_act` (`locator="aria-ref=..."`).
- Only pass `includeImage: true` on vision-capable models.

## 3. `agent-browser` (persistent logged-in sessions)

Persistent Chromium profile and sandboxed ARM64 Chromium path are already configured via env:

```bash
agent-browser --headed open https://example.com
agent-browser snapshot -i          # interactive elements with @e1, @e2 refs
agent-browser click @e1
agent-browser fill @e2 "hello"
agent-browser get text body
agent-browser close

# Native Firefox engine (when a site behaves better in Firefox)
agent-browser --engine firefox --profile ~/.local/share/agent-browser/firefox-profile --headed open https://example.com
```

## 4. `cua-driver` CLI (native desktop apps & dialogs)

Use the `cua-driver` CLI (`cua-driver call ...`, read `skills/cua-driver/SKILL.md`) for native desktop apps or OS dialogs. Pass `include_screenshot: false` on text-only models.

## 5. Quick Local OCR Fallback

If a canvas or image lacks accessibility text on a text-only model:
```bash
agent-browser screenshot /tmp/page.png && tesseract /tmp/page.png stdout 2>/dev/null
```

## 6. CAPTCHAs, 2FA, and Human Verification

Never bypass anti-bot gates. Leave the page open (T3 Preview or VNC `:5900`), tell the user which window is waiting, and continue once they clear it.
