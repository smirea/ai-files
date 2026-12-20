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

Check that `start` succeeded before driving the phone. It reserves the phone, opens the matching Device Hub window and checks the lock state. For a normal lock it recognizes the empty iOS keypad locally and sends the configured PIN once. Never guess or retry a rejected PIN. First unlock after reboot and fresh Trust prompts may need a person.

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

Use the `cua-driver` skill on the exact Device Hub window reported by `start` for protected dialogs or surfaces XCTest cannot read. Use a fresh matched window image for pixel input, then return to the accessibility tree. If XCTest requests UI automation authorization, confirm the exact iOS system prompt before entering the local PIN via stdin in one targeted `run_steps` call. Never send it into an app or Apple Account dialog.

## Finish

After a successful start, always run `"$phone" finish` from the same task, including on app failures. It closes the private runner, verifies the phone is locked and closes its Device Hub window. If interrupted, resume cleanup from the owning task. Check `"$phone" session list` and `xcrun devicectl device info lockState -d "$("$phone" udid)"` if cleanup fails.

See [runner maintenance](references/runner.md) only for setup, signing, display issues or upgrades.
