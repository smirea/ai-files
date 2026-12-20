# Runner maintenance

The private install in `~/.local/share/devbox-iphone/0.22.0` pairs the Bun CLI with external XCTest products and keeps its own daemon state (independent of T3 simulators). Keep both halves on the same version.

- **Phone UDID:** `scripts/devbox-iphone` reads `DEVBOX_IPHONE_UDID` (set in `~/.env.local` on `devbox`) and falls back to auto-detecting the sole wired, paired physical iPhone via `xcrun devicectl list devices`.
- **Certificate renewal (expires June 4, 2027):** renew on a Mac with the Apple Development identity, a profile covering this UDID, and matching Xcode (keep the private key on the signing Mac). Copy the installed `node_modules/agent-device` there, preserving `apple/snapshot-bridge` and `dist/apple`, along with [iphone-display.patch](../iphone-display.patch). This iPhone reports two screens even after closing Device Hub; the patch selects XCTest's main display on iPhones and keeps tap receiver checks enabled. From the copied package root run:

```zsh
patch -p1 < ../iphone-display.patch
xcodebuild build-for-testing \
  -project dist/apple/runner/AgentDeviceRunner/AgentDeviceRunner.xcodeproj \
  -scheme AgentDeviceRunner -parallel-testing-enabled NO \
  -destination 'generic/platform=iOS' -derivedDataPath "$PWD/derived" \
  DEVELOPMENT_TEAM=FNYFHG5SV7
```

With no active phone session, stage `derived/Build/Products/*.xctestrun` and both `Debug-iphoneos/*.app` bundles under a new `Products` directory on `devbox` (preserving relative paths), verify both apps with `codesign --verify --deep --strict`, and keep the previous products until the replacement passes an `open`, label `press`, `snapshot`, and `close` on this phone.
