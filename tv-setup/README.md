# tv-setup

Fast, zero-iPad setup playbook and automation scripts for a **rooted offline Samsung Tizen TV** + **Google TV Streamer** (+ optional **offline FancyLEDs HDMI 2.1 Sync Box**).

No secrets or device tokens live in this folder (this repo is public). Store runtime IPs and tokens in `~/code/scripts/.env` / `.env.local` via `env-manager`.

## Architecture

- **Samsung Tizen TV (Vetro + router-blocked offline):** Smart display controller only — frozen firmware, zero ads/telemetry, boots straight to HDMI 1, LAN HTTP/root control on `:8099`.
- **Google TV Streamer (Android TV 14):** Media & custom app box — Projectivy native Home, sideloaded ad-free/power apps via ADB, single Google TV remote (IR volume straight to soundbar, Bluetooth ★ button opening local Samsung and FancyLEDs controls).
- **FancyLEDs 3-Port HDMI 2.1 Sync Box (optional, router-blocked offline):** Sits between Google TV and HDMI 1; controlled locally over Tuya 3.5 LAN (`:6668`).

## What Your Hands Actually Touch (~2 minutes, no iPad needed)

1. **Router:** Pin static DHCP IPs for the Samsung TV, Google TV, Jellyfin server, and Sync Box; block internet on the Samsung TV (and later Sync Box).
2. **Samsung remote:** **Apps → `12345` → Developer Mode ON → Host PC IP = `<mac-ip>`** (reboot); then after Vetro installs & TV is re-blocked, flip Host PC IP → **`127.0.0.1`** (reboot) and read the 6-digit Vetro pairing code off the TV.
3. **Google TV remote:** **Settings → System → About → Android TV OS build ×7 → Developer options → USB debugging ON → Always allow**; install **Projectivy Launcher** from Play Store; sign into SmartTube and Wholphin on first launch.

Everything else runs straight from your Mac via the scripts below and `tv-controller` (a11y tree on Google TV, native Vetro OSD + local macOS Vision OCR on Samsung — zero screenshots or iPad camera).

---

## Installed Apps & Tools

### Samsung TV

| Tool | Link | Purpose |
| :--- | :--- | :--- |
| **Vetro** (`vetrotvapp.app`) | [andrearicci93/vetro](https://github.com/andrearicci93/vetro) | Self-rooting (`vddebugmenu`), reversible debloater, update blocker, DNS filter, launcher, SDB relay (`:26201`), LAN API (`:8099`). |
| **Apps2Samsung CLI** | [Apps2Samsung/Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) | Signs (Partner cert) and sideloads `.wgt` packages like Vetro over SDB. |

### Google TV Streamer

| App | Package | Link | Purpose |
| :--- | :--- | :--- | :--- |
| **Projectivy Launcher** | `com.spocky.projengmenu` | [Play Store](https://play.google.com/store/apps/details?id=com.spocky.projengmenu) · [spocky/miproja1](https://github.com/spocky/miproja1) | Clean native `HOME` launcher (stock Google launchers disabled). |
| **SmartTube** (`v30.56+`) | `org.smarttube.stable` | [yuliskov/SmartTube](https://github.com/yuliskov/SmartTube) | Ad-free YouTube + SponsorBlock + DeArrow *(alt: [TizenTube Cobalt](https://github.com/reisxd/TizenTubeCobalt))*. |
| **Wholphin** | `com.github.damontecres.wholphin` | [damontecres/Wholphin](https://github.com/damontecres/Wholphin) | Fast native Jellyfin TV client (ExoPlayer + MPV); replaces `org.jellyfin.androidtv`. |
| **Artemis** | `com.limelight.noir` | [ClassicOldSong/moonlight-android](https://github.com/ClassicOldSong/moonlight-android) | Low-latency Moonlight fork client *(pairs with [Sunshine](https://github.com/SunshineStream/Sunshine) on macOS or Apollo on Windows; [wjbeckett/artemis](https://github.com/wjbeckett/artemis) is only needed as a macOS client for streaming a Windows PC to your Mac)*. |
| **Aerial Views** | `com.neilturner.aerialviews` | [theothernt/AerialViews](https://github.com/theothernt/AerialViews) | 4K HDR / Dolby Vision Apple TV screensaver. |
| **Obtainium** | `dev.imranr.obtainium` | [ImranR98/Obtainium](https://github.com/ImranR98/Obtainium) | Auto-tracks GitHub releases for the sideloaded APKs above. |
| **Key Mapper** (`foss`) | `io.github.sds100.keymapper` | [keymapperorg/KeyMapper](https://github.com/keymapperorg/KeyMapper) | Remaps YouTube button → SmartTube and ★ button → TV quick settings. |
| **TV Quick Settings** | `com.stefan.tvbrightness` | [tv-brightness-hud/](./tv-brightness-hud/) | Remote-controlled overlay, offline solar schedule, and SmartTube cast wake from screensaver/sleep. |

*Keep official Play Store apps for DRM streaming (Netflix, Disney+, Hulu, Apple TV, Prime Video, Crunchyroll, Nebula, Spotify) to preserve Widevine L1 4K/HDR/Dolby Vision.*

### macOS Host (Mac → TV Streaming)

| Tool | Link | Purpose |
| :--- | :--- | :--- |
| **Sunshine** (`Sunshine.app`) | [SunshineStream/Sunshine](https://github.com/SunshineStream/Sunshine) | macOS streaming host for Google TV **Artemis** (HEVC VideoToolbox + native macOS System Audio Tap, no virtual audio driver; Apollo is Windows-only). |

### Built Tools

| Tool | Location | Purpose |
| :--- | :--- | :--- |
| **`tv-controller`** | [smirea/scripts `src/tv-controller.ts`](https://github.com/smirea/scripts/blob/master/src/tv-controller.ts) (`~/bin/tv-controller`) | Structured UI inspection & batched multi-step navigation for Google TV (ADB a11y/OCR) and rooted Samsung TV (Vetro OSD + local Vision OCR, `setting`, `vconf`, `exec`). |
| **`fancyleds`** | [smirea/scripts `src/fancyleds.ts`](https://github.com/smirea/scripts/blob/master/src/fancyleds.ts) (`~/bin/fancyleds`) | Local LAN Tuya 3.5 CLI for the FancyLEDs Sync Box (zero cloud app). |
| **`samsung-prelock.ts`** | [samsung-prelock.ts](./samsung-prelock.ts) | RAM-only firmware-update + telemetry pre-lock over `vddebugmenu` before a ~10s internet unblock. |
| **`samsung-configure.ts`** | [samsung-configure.ts](./samsung-configure.ts) | Pairs Vetro + applies update lock, 33-domain DNS blocklist, launcher, reversible debloat, CEC/startup defaults, screensaver & input auto-detection lock, `tv-power-guard` plugin, and optional HDMI 1 label fix. |
| **`tv-power-guard`** | [vetro-plugins/tv-power-guard/](./vetro-plugins/tv-power-guard/) | Local Vetro plugin: re-applies `org.tizen.device-detector-service` mask and screensaver disable on boot; powers off after 90s HDMI 1 no-signal or 30m idle outside Google TV. |
| **`gtv-configure.ts`** | [gtv-configure.ts](./gtv-configure.ts) | Auto-detects ABI, sideloads all 6 GitHub APKs, applies ADB tweaks/picture matching/sleep timers, and fixes SmartTube's wake-lock bug via `tv-controller`. |
| **`tv-brightness-hud`** | [tv-brightness-hud/](./tv-brightness-hud/) | Source + `./build.ts` for `com.stefan.tvbrightness` overlay with Samsung Vetro and Tuya 3.5 LAN control. |
| **`keymapper-import.ts`** | [keymapper-import.ts](./keymapper-import.ts) | Grants Key Mapper permissions and imports the 3-rule backup over ADB. |
| **`adb`** | `brew install android-platform-tools` | Android Debug Bridge over LAN (`:5555`). |

---

## Setup Steps

Replace `<tv-ip>`, `<gtv-ip>`, `<mac-ip>`, and `<sync-box-ip>` with your reserved LAN IPs.

### 1. Samsung Tizen TV — Root & Configure

1. **Enable Developer Mode** with the Samsung remote (**Apps → `12345` → Developer Mode ON → Host PC IP = `<mac-ip>`**, reboot). Verify:
   ```sh
   curl -sk "https://<tv-ip>:8002/api/v2/"
   ```
2. **Pre-lock updates in RAM** (Tizen 10 cert install fails offline with `[118, -12]`, so mask updates in RAM before a ~10s router unblock):
   ```sh
   git clone --depth 1 https://github.com/andrearicci93/vetro /tmp/vetro
   ./tv-setup/samsung-prelock.ts --tv <tv-ip> --vetro-dir /tmp/vetro
   ```
   Confirm `FW_SUMMARY|masked=17/17|active=0` and `STANDALONE_EXISTS|no`.
3. **Install Vetro via `apps2samsung-cli`:**
   ```sh
   mkdir -p /tmp/a2s && cd /tmp/a2s
   gh release download -R Apps2Samsung/Apps2Samsung -p "Apps2Samsung.Cli-*-osx-arm64.tar.gz" --clobber
   tar -xzf Apps2Samsung.Cli-*-osx-arm64.tar.gz
   # Unblock TV in router (~10s), complete one-time Samsung Partner sign-in:
   ./apps2samsung-cli install "Vetro" --tv <tv-ip> --partner --allow-root --launch --plain --login-timeout 300
   ```
   *Apps2Samsung writes an unencrypted `.a2scert` backup (private `.p12` keys + `password.txt`) into `~/Documents/Apps2Samsung/`. Back it up in `env-manager` (`SAMSUNG_A2S_CERT_B64` in `~/code/scripts`, never in a public git repo) and `trash ~/Documents/Apps2Samsung`. To restore on another Mac for an existing TV:*
   ```sh
   (cd ~/code/scripts && env-manager run --env local -- sh -c '
     TMP=$(mktemp -d) && printf "%s" "$SAMSUNG_A2S_CERT_B64" | base64 -d > "$TMP/cert.a2scert" &&
     mkdir -p "$HOME/Library/Application Support/Apps2Samsung" &&
     unzip -qo "$TMP/cert.a2scert" -d "$HOME/Library/Application Support/Apps2Samsung" &&
     rm -rf "$TMP"
   ')
   ```
4. **Immediately re-block the TV in your router** *(before rebooting, since the RAM pre-lock clears on reboot)*.
5. **Switch to boot root:** On the TV (**Apps → `12345` → Developer Mode**), change **Host PC IP** to **`127.0.0.1`** and reboot.
6. **Pair & apply full Vetro config in one command** (reads the 6-digit code shown on TV, prints the token to save in `~/code/scripts` via `env-manager`, and applies update lock, full 33-domain DNS blocklist, SDB relay `:26201`, Vetro Launcher + `closeIdleHome`, reversible Disable-only debloat — zero uninstalls — CEC/startup defaults, Samsung screensaver OFF, input auto-detection disabled, and the local `tv-power-guard` Vetro plugin; add `--fix-hdmi1-label` if a Sync Box makes Samsung misdetect HDMI 1 as Roku):
   ```sh
   ./tv-setup/samsung-configure.ts --tv-ip <tv-ip> --pair --fix-hdmi1-label
   ```
   Save `SAMSUNG_TV_IP` and the printed `SAMSUNG_TV_VETRO_TOKEN` in `~/code/scripts` via `env-manager`, then do one **cold-boot check** (unplug TV 30s while router-blocked, replug, verify `tv-controller -t samsung status`).

### 2. Google TV Streamer — ADB, Apps, Tweaks & SmartTube Fix

1. Install ADB (`brew install android-platform-tools`), enable **Developer options → USB debugging** on Google TV, install **Projectivy Launcher** from Play Store, and accept *Always allow* on:
   ```sh
   adb connect <gtv-ip>:5555
   ```
   Save `GTV_IP` in `~/code/scripts` via `env-manager`.
2. **Run the one-shot Google TV configurator** (downloads & installs all 6 ABI-matched APKs, sets `0.5x` animations, disables stock launchers for native Projectivy `HOME`, activates Aerial Views screensaver, sets Match content dynamic range + Seamless frame rate, sets 30m screensaver / 2h sleep + CEC Standby, grants Obtainium install permission, and uses `tv-controller` to turn off SmartTube's wake-lock defaults):
   ```sh
   ./tv-setup/gtv-configure.ts --gtv <gtv-ip>:5555
   ```
3. **First-run app logins:** Connect **Wholphin** to Jellyfin via Quick Connect (then `adb -s <gtv-ip>:5555 uninstall org.jellyfin.androidtv`), sign into **SmartTube**, and add the 6 GitHub URLs in **Obtainium**.

### 3. Mac → TV Streaming — Sunshine Host & Headless Artemis Pairing

Both macOS `Artemis.app` and Google TV `Artemis` are **clients**, and Apollo is Windows-only. To stream from your Mac to Google TV, install **Sunshine** on macOS and pair it with Artemis on Google TV:

1. **Install Sunshine (Apple Silicon), set local Web UI creds, and add to Login Items:**
   ```sh
   TMP=$(mktemp -d)
   gh release download -R SunshineStream/Sunshine -p "Sunshine-macOS-arm64.dmg" -D "$TMP"
   hdiutil attach "$TMP/Sunshine-macOS-arm64.dmg" -nobrowse -quiet -mountpoint "$TMP/mnt"
   rm -rf /Applications/Sunshine.app && cp -R "$TMP/mnt/Sunshine.app" /Applications/Sunshine.app
   hdiutil detach "$TMP/mnt" -quiet && rm -rf "$TMP"
   xattr -dr com.apple.quarantine /Applications/Sunshine.app

   PASS=$(openssl rand -base64 12 | tr -dc 'A-Za-z0-9' | head -c 14)
   /Applications/Sunshine.app/Contents/MacOS/Sunshine --creds "$USER" "$PASS"
   mkdir -p ~/.config/sunshine && printf '%s\n' "$PASS" > ~/.config/sunshine/.web_password && chmod 600 ~/.config/sunshine/.web_password
   osascript -e 'tell application "System Events" to make login item at end with properties {path:"/Applications/Sunshine.app", hidden:true}'
   open -a /Applications/Sunshine.app
   ```
   *(Signed by LizardByte LLC so macOS Firewall allows it automatically. Hardware `hevc_videotoolbox` + native macOS System Audio Tap work out of the box; grant **System Settings → Privacy & Security → Accessibility** if you also want keyboard/mouse input from TV → Mac.)*
2. **Pair Google TV Artemis headlessly via `tv-controller` + Sunshine API** (no manual PIN typing):
   ```sh
   tv-controller open artemis
   tv-controller inspect --parser ocr --raw          # find your Mac tile coords [x1,y1,x2,y2]
   tv-controller exec "input tap <x> <y>"            # opens 4-digit Pairing PIN dialog
   tv-controller inspect --parser ocr                # read the 4-digit PIN

   PASS=$(cat ~/.config/sunshine/.web_password)
   PAIR_ID=$(curl -skS -u "$USER:$PASS" https://localhost:47990/api/pin | jq -r '.pairings[0].id')
   curl -skS -u "$USER:$PASS" -X POST https://localhost:47990/api/pin \
     -H "Content-Type: application/json" \
     -d "{\"pairing_id\":\"$PAIR_ID\",\"pin\":\"<4-digit-pin>\",\"name\":\"Google TV Streamer\"}"
   ```

### 4. Google TV Remote — Fix Volume Lag & Wire Quick Settings

1. **Drive Google TV remote button settings via `tv-controller`** (zero screenshots, pure a11y):
   ```sh
   tv-controller nav --from settings "Remotes & Accessories" "Set up remote buttons"
   ```
   - **Volume control → Samsung Soundbar (IR)** (fixes laggy HDMI-CEC volume).
   - **Customizable button (★) → App shortcut** (e.g. *Projectivy Launcher*, and confirm **Create shortcut**) so ★ sends Bluetooth `KEYCODE_MACRO_1` (`313`) instead of TV IR. *(Re-run `adb -s <gtv-ip>:5555 shell pm disable-user --user 0 com.google.android.apps.tv.launcherx` if Google's wizard re-enabled it.)*
2. **Build & install `com.stefan.tvbrightness`** (add `--download-sdk` if Android SDK 34 isn't cached yet):
   ```sh
   (cd ~/code/scripts && env-manager run -- \
     ~/code/ai-files/tv-setup/tv-brightness-hud/build.ts --download-sdk --install)
   ```
3. **On first setup only, import Key Mapper's 3 rules & enable permissions.** Existing brightness bindings work unchanged.
   ```sh
   ./tv-setup/keymapper-import.ts --gtv <gtv-ip>:5555 --enable-permissions
   ```

For LED controls, complete section 5 before building. The build reads the local key and box IP from the scripts environment. With no key the menu controls just the Samsung and holding ★ toggles auto brightness. With a key, the installer rounds the Streamer's last known location to 0.1° for offline sunrise and sunset calculations. Supply `--location <latitude>,<longitude>` if location is unavailable or building without `--install`. Keep the generated APK and Config.java private and preserve the ignored `debug.keystore` for upgrades.

**Using the remote**

- Press ★ to open or close the overlay. Up/down selects a row, left/right adjusts it, OK toggles a switch or opens LED backlight, and Back returns one level. The panel closes after 10 idle seconds.
- The Samsung panel and LED strip have independent brightness controls. Selecting a sync speed switches the box to HDMI sync. Hold ★ anywhere to toggle LED power.
- Enable **Daytime auto-off** under LED backlight to turn the strip off at sunrise and on at sunset. Adjust sunset by up to two hours in five-minute steps, or press OK on the offset to reset it. Changing the schedule immediately reapplies it. Manual power changes from the menu or ★ last until the next scheduled event.
- Android schedules the next event and checks the current period again on boot, clock changes and wake. The included foreground service listens for wake events and also wakes the TV / dismisses Aerial Views when SmartTube receives a YouTube DIAL cast. No Mac or internet connection is required after setup. If the panel shows Offline, check LAN connectivity and press OK to retry.

### 5. FancyLEDs 3-Port HDMI 2.1 Sync Box (Optional, Offline LAN)

1. **Physical install:** Start the USB-C end of the LED strip at a **bottom corner (left or right) going UP** (FPGA has no pixel-0 offset), and always plug **LED USB-C in before power last**.
2. **Pull Tuya 3.5 `localKey` once:** Pair in **Smart Life** (the OEM Fancyleds app strips the QR scanner), pull the 16-char `localKey` via Tuya QR login / Device Sharing SDK, and save `FANCYLEDS_IP`, `FANCYLEDS_DEVICE_ID`, and `FANCYLEDS_LOCAL_KEY` in `~/code/scripts` via `env-manager`.
3. **Take it offline:** Block `<sync-box-ip>` in your router, configure via `fancyleds`, and uninstall the phone app — **never tap "Remove Device" in Smart Life first** (that factory-resets the box and rotates `localKey`).

---

## Day-to-Day Control

```sh
# Google TV & Samsung TV (structured text/JSON, no screenshots)
tv-controller status --all
tv-controller inspect
tv-controller nav --from settings "System" "Shut-Off Timer"
tv-controller -t samsung nav --from settings "Picture" "Expert Settings"
tv-controller -t samsung hdmi 1
tv-controller -t samsung setting list
tv-controller -t samsung vconf get db/source-list/source-name
tv-controller exec "dumpsys power | grep -A 5 'Wake Locks:'"

# Local offline FancyLEDs control
fancyleds status
fancyleds on | off | toggle
fancyleds brightness 80
fancyleds sync medium --diffusion 50 --saturation middle
fancyleds scene rainbow
fancyleds color '#ff6600' --brightness 60
fancyleds hdmi 1
fancyleds orientation left
```

## Optional Headless Fallbacks (For Posterity)

Not needed if you're in front of the TV during the ~2-minute bootstrap above; kept here if you ever have to drive an unconfigured TV remotely without walking over:
- **[gtv-remote/](./gtv-remote/)** — Android TV Remote v2 CLI (`androidtv-remote`) for sending keys before ADB is enabled.
- **[tv-camera/](./tv-camera/)** — On-demand iPad Safari WebSocket camera relay (`view.sock`) for viewing screens before Vetro/ADB is up.
