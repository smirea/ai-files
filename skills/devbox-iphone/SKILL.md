---
name: devbox-iphone
description: Unlock, drive, inspect and relock the dedicated physical dev iPhone connected to devbox over USB. Use for real-device app tasks, including app installs and sign-in. Leave simulators to T3’s Device panel.
---

# Dedicated devbox iPhone

Run on `devbox`. From another Mac use `ssh -o RemoteCommand=none -o RequestTTY=no devbox` and set the same unique `DEVBOX_IPHONE_OWNER` for every remote command in the task. Local T3 threads are identified automatically. Leave someone using the phone or an existing session alone.

```zsh
phone=~/code/ai-files/skills/devbox-iphone/scripts/devbox-iphone
"$phone" start
```

Check that `start` succeeded before driving the phone. It reserves the phone and checks the lock state. Because the dev iPhone runs with **Passcode off** (and Automatic Updates on), `start` skips Device Hub by default and drives directly over USB — which also works after iPhone reboots and while `devbox`'s macOS screen is locked. Pass `"$phone" start --hub` when you need a Device Hub window for protected iOS sheets XCTest cannot read. If a passcode is ever re-enabled, `start` opens Device Hub, recognizes the empty iOS keypad locally, and sends the configured PIN once (never guess or retry a rejected PIN).

## Get to the result in few calls

- Open the exact bundle or known deep link directly. For example, `"$phone" open 'https://apps.apple.com/us/app/whoop/id933944389'` goes to the listing. Use the initial accessibility tree it returns.
- Batch predictable actions through the next decision. Use stable labels across screen changes and current refs only on the screen that issued them. Stop on error. Check partial results before retrying anything that may have taken effect.
- For a single action, `"$phone" press 'label="Stopwatch"' --settle` returns the UI diff. Read it first. Only request `snapshot -i` if the next target is missing or settling failed. Use `snapshot` for noninteractive text. Narrow duplicates with a role, e.g. `role=button label="Back"`.
- Wait for the outcome with `wait text "Saved" 5000`, find offscreen controls with `scroll down --until 'label="Privacy & Security"' --max-passes 4`, and inspect prompts with `alert get`. Avoid fixed sleeps, repeated snapshots and blind alert acceptance.

Example from the Settings main screen, with a single check for the destination:

```zsh
"$phone" open com.apple.Preferences
# Once General is available, run both steps in one daemon request.
"$phone" batch --on-error stop --steps '[
  {"command":"press","input":{"selector":"label=\"General\""}},
  {"command":"wait","input":{"kind":"text","text":"About","timeoutMs":5000}}
]'
```

Use `"$phone" help batch` for structured input examples. Keep batches within 60 seconds. Keep secrets out of commands, snapshots, logs and the clipboard.

Use the `cua-driver` skill (read its `RUNTIME.md` / `MACOS.md` and run `cua-driver describe <tool>` before guessing flags or schemas) on the Device Hub window opened by `"$phone" start --hub` for protected dialogs or surfaces XCTest cannot read. Use a fresh matched window image for pixel input, then return to the accessibility tree. For protected text fields in Device Hub, focus the field and pipe the secret over stdin to `"$phone" type-secret [--locked] [--submit]` (`--locked` uses `press_key`'s `locked_input: true` when `devbox`'s macOS console is locked). If XCTest requests UI automation authorization, confirm the exact iOS system prompt before entering the local PIN via stdin; never send it into an app or Apple Account dialog.

## Installing App Store apps

The dev iPhone is configured with Passcode, Face ID and Stolen Device Protection off, Automatic Updates on, Confirm with AssistiveTouch enrolled, Developer UI Automation on, and `Media & Purchases → Password Settings → Free Downloads` set to `Never Require`. Keep AssistiveTouch enabled so the App Store presents an on-screen blue **Install** button instead of a physical Side Button prompt.

1. Start with `"$phone" start --hub`, open the app's App Store URL (`"$phone" open 'https://apps.apple.com/us/app/.../id...'`), switch to `com.apple.AppStore` if needed, and press `role=button label="Get"`.
2. Screenshot the Device Hub window with `cua-driver` and click the blue **Install** button (`delivery_mode: "foreground"` after `bring_to_front`; requires `devbox`'s macOS screen to be unlocked for foreground clicks).
3. If an Apple Account password sheet appears (`bot@stefanmirea.com`), focus the password field in Device Hub and pipe the password portion of `APPLE_ACCOUNT_CREDENTIALS` (from `~/.env.local` / shell env, never in CLI args or logs) to `"$phone" type-secret --submit` (it sends foreground shifted `press_key` steps because background `press_key` drops Shift on Device Hub and `type_text` does not land in protected iOS fields).
4. Wait for the `Open` button in App Store or verify with `"$phone" apps`. Do not use `ipatool` + `devicectl install` for App Store apps (FairPlay-encrypted `.ipa`s crash on launch).

## Finish

After a successful start, always run `"$phone" finish` from the same task, including on app failures. It closes the private runner, relocks if the phone was passcode-locked at `start`, and closes any Device Hub window opened by `start`. If interrupted, resume cleanup from the owning task. Check `"$phone" session list` and `xcrun devicectl device info lockState -d "$("$phone" udid)"` if cleanup fails.

See [runner maintenance](references/runner.md) only for setup, signing, display issues or upgrades.
