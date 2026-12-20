---
name: devbox-iphone
description: Unlock, drive, inspect, and lock the dedicated physical iPhone connected to devbox over USB via Apple Device Hub and the signed agent-device runner. Use whenever a task needs the physical iPhone rather than an iOS simulator.
---

# Dedicated devbox iPhone

Run these commands on `devbox`. From another Mac, prefix remote commands with `ssh -o RemoteCommand=none -o RequestTTY=no devbox`. Keep this physical phone connected by USB. Leave simulators to T3's Device panel.

Wrapper script: `~/code/ai-files/skills/devbox-iphone/scripts/devbox-iphone` (run with `--help` for usage, `--dry-run` to preview commands without executing, and `help <command>` for `agent-device` options).

## Start and unlock

```zsh
devbox_iphone=~/code/ai-files/skills/devbox-iphone/scripts/devbox-iphone
phone="$("$devbox_iphone" udid)"
"$devbox_iphone" session list
xcrun devicectl device info lockState -d "$phone"
```

Leave an active session or someone using the phone alone. If the phone is free, open its Apple Device Hub window for unlock and cleanup:

```zsh
open "$(xcrun devicectl device info details -d "$phone" | awk '/Screen Viewing URL:/{print $NF}')"
```

Use the `cua-driver` skill for Apple Device Hub and match the iPhone window to the device above:

1. For a normal lock after first unlock, choose `Controls → Home` to wake the screen and again from the lock screen. Wait for Face ID to finish.
2. Only on the confirmed iOS passcode screen, send the local `YOUR_IPHONE_PIN` (from `~/.env.local`) as individual `press_key` steps in one `run_steps` call targeted to that window. Keep the PIN out of logs, chat, command arguments, and the clipboard.
3. Verify `passcodeRequired` is `false` and check the screen. Stop on failure — never guess or retry a rejected PIN. First unlock after reboot and fresh Trust prompts may need a person.

## Control apps

Use `$devbox_iphone` for `agent-device` with the signed XCTest runner. It selects the physical phone, session, and runner for you. Open the intended bundle ID and use the accessibility tree it returns:

```zsh
"$devbox_iphone" open com.apple.mobiletimer
"$devbox_iphone" press 'label="Stopwatch"' --settle
"$devbox_iphone" snapshot -i
```

- Narrow duplicate labels with `press 'role=button label="Back"' --settle` or use a current `@ref` for ambiguous labels.
- Read the resulting diff or snapshot to confirm the action worked. Use `snapshot` for noninteractive text and `help <command>` for `agent-device` options. Keep secrets out of snapshots, logs, and CLI arguments.
- If XCTest asks to enable UI automation, confirm the exact iOS passcode prompt in Device Hub using the same PIN precautions as unlock. Never enter the phone PIN into an app or Apple Account prompt.
- Use Device Hub for lock controls, protected dialogs, or surfaces XCTest cannot read. Only use coordinates from a fresh screenshot of the matched window, then return to the accessibility tree once the app is accessible.

## Finish

Close your own session and stop the dedicated runner:

```zsh
"$devbox_iphone" close
"$devbox_iphone" daemon stop --clean
```

Even on failure, choose `Controls → Lock` in Device Hub, verify `passcodeRequired: true` with `xcrun devicectl device info lockState -d "$phone"`, then `File → Close` and end your `cua-driver` session.

## Runner maintenance

The private install in `~/.local/share/devbox-iphone/0.22.0` pairs the Bun CLI with external XCTest products and keeps its own daemon state (independent of T3 simulators). Keep both halves on the same version.

- **Phone UDID:** `scripts/devbox-iphone` reads `DEVBOX_IPHONE_UDID` (set in `~/.env.local` on `devbox`) and falls back to auto-detecting the sole wired, paired physical iPhone via `xcrun devicectl list devices`.
- **Certificate renewal (expires June 4, 2027):** renew on a Mac with the Apple Development identity, a profile covering this UDID, and matching Xcode (keep the private key on the signing Mac). Copy the installed `node_modules/agent-device` there, preserving `apple/snapshot-bridge` and `dist/apple`, along with [iphone-display.patch](iphone-display.patch). This iPhone reports two screens even after closing Device Hub; the patch selects XCTest's main display on iPhones and keeps tap receiver checks enabled. From the copied package root run:

```zsh
patch -p1 < ../iphone-display.patch
xcodebuild build-for-testing \
  -project dist/apple/runner/AgentDeviceRunner/AgentDeviceRunner.xcodeproj \
  -scheme AgentDeviceRunner -parallel-testing-enabled NO \
  -destination 'generic/platform=iOS' -derivedDataPath "$PWD/derived" \
  DEVELOPMENT_TEAM=FNYFHG5SV7
```

With no active phone session, stage `derived/Build/Products/*.xctestrun` and both `Debug-iphoneos/*.app` bundles under a new `Products` directory on `devbox` (preserving relative paths), verify both apps with `codesign --verify --deep --strict`, and keep the previous products until the replacement passes an `open`, label `press`, `snapshot`, and `close` on this phone.
