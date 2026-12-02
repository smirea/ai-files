---
name: browser-ops
description: Drive browsers and desktop GUIs efficiently inside agentvm using text-first accessibility trees (T3 preview, agent-browser, cua-driver).
---

# Browser & Desktop Operations

Pick the lightest tool that fits the job. Always prefer accessibility trees and element refs over screenshots.

## 1. T3 Preview (`preview_*` MCP tools)

Use when the user may want to watch live inside T3 Code:
- `preview_open` -> `preview_snapshot` (defaults to text-only `accessibilityTree` with `aria-ref=...`) -> `preview_act` (`locator="aria-ref=..."`).
- Only pass `includeImage: true` on vision models (Amazon Nova 2 Lite / Claude Sonnet 4.6), never on text-only Amazon Ergo.

## 2. `agent-browser` (persistent logged-in sessions)

Use for persistent cookies/logins, multi-tab workflows, or headed desktop browsing:

```bash
# Headed Chromium with persistent profile (uses the Playwright ARM64 Chromium installed on this VM)
agent-browser --profile ~/.local/share/agent-browser/profile --headed open https://example.com
agent-browser snapshot -i          # interactive elements with @e1, @e2 refs
agent-browser click @e1
agent-browser fill @e2 "hello"
agent-browser get text body
agent-browser close

# Alternative: native Firefox 160+ engine (great if a site behaves better in Firefox)
agent-browser --engine firefox --profile ~/.local/share/agent-browser/firefox-profile --headed open https://example.com
```

`AGENT_BROWSER_EXECUTABLE_PATH` is pre-exported in `~/.bashrc` and the T3 service environment so Chromium launches with its full Linux sandbox via `/etc/apparmor.d/playwright-chromium`.

## 3. `cua-driver` (native desktop apps & dialogs)

Use `cua-driver` MCP tools (`list_windows`, `get_window_state`, `click`, `type_text`, `run_steps`) when a workflow touches a native desktop app, file dialog, or non-browser window. Pass `include_screenshot: false` when running on Amazon Ergo.

## 4. Quick Local OCR Fallback

If a canvas or image lacks accessibility text while running on text-only Amazon Ergo:
```bash
agent-browser screenshot /tmp/page.png && tesseract /tmp/page.png stdout 2>/dev/null
```

## 5. CAPTCHAs, 2FA, and Human Verification

Never try to bypass a CAPTCHA or anti-bot gate. Keep the browser window open (T3 Preview or headed desktop browser on VNC `:5900`), tell the user which page is waiting, and continue once they confirm it's cleared.
