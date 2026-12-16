# tv-setup

Reproducible playbook and helper tools for setting up a **rooted offline Samsung Tizen TV** + **Google TV Streamer** (+ optional **offline FancyLEDs HDMI 2.1 Sync Box**).

No secrets or device tokens live in this folder (this repo is public). Runtime IPs and tokens live in `~/code/scripts/.env` / `.env.local` via `env-manager`.

## Architecture

- **Samsung Tizen TV (Vetro + router-blocked offline):** Smart display controller only — frozen firmware, zero ads/telemetry, boots straight to HDMI 1, LAN HTTP/root control on `:8099`.
- **Google TV Streamer (Android TV 14, `armeabi-v7a`):** Media & custom app box — Projectivy native Home, sideloaded ad-free/power apps via ADB, single Google TV remote (IR volume straight to soundbar, Bluetooth ★ button controlling Samsung TV brightness & auto-brightness via our native HUD).
- **FancyLEDs 3-Port HDMI 2.1 Sync Box (optional, router-blocked offline):** Sits between Google TV and TV HDMI 1; controlled 100% locally over Tuya 3.5 LAN (`:6668`).

## Installed Apps & Tools

### Samsung TV

| Tool | Link | Purpose |
| :--- | :--- | :--- |
| **Vetro** (`vetrotvapp.app`) | [andrearicci93/vetro](https://github.com/andrearicci93/vetro) | Self-rooting (`vddebugmenu`), reversible debloater, update blocker, DNS filter, launcher, remapper, SDB relay (`:26201`), LAN API (`:8099`). |
| **Apps2Samsung CLI** | [Apps2Samsung/Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) | Signs (Partner cert) and sideloads `.wgt` packages like Vetro over SDB. |

### Google TV Streamer (`armeabi-v7a`)

| App | Package | Link | Purpose |
| :--- | :--- | :--- | :--- |
| **Projectivy Launcher** | `com.spocky.projengmenu` | [Play Store](https://play.google.com/store/apps/details?id=com.spocky.projengmenu) · [spocky/miproja1](https://github.com/spocky/miproja1) | Clean native `HOME` launcher (stock Google launchers disabled). |
| **SmartTube** (`v30.56+`) | `org.smarttube.stable` | [yuliskov/SmartTube](https://github.com/yuliskov/SmartTube) | Ad-free YouTube + SponsorBlock + DeArrow *(alt: [TizenTube Cobalt](https://github.com/reisxd/TizenTubeCobalt))*. |
| **Wholphin** | `com.github.damontecres.wholphin` | [damontecres/Wholphin](https://github.com/damontecres/Wholphin) | Fast native Jellyfin TV client (ExoPlayer + MPV); replaces `org.jellyfin.androidtv`. |
| **Artemis** | `com.limelight.noir` | [ClassicOldSong/moonlight-android](https://github.com/ClassicOldSong/moonlight-android) | Low-latency Moonlight fork for game streaming *(macOS client: [wjbeckett/artemis](https://github.com/wjbeckett/artemis))*. |
| **Aerial Views** | `com.neilturner.aerialviews` | [theothernt/AerialViews](https://github.com/theothernt/AerialViews) | 4K HDR / Dolby Vision Apple TV screensaver. |
| **Obtainium** | `dev.imranr.obtainium` | [ImranR98/Obtainium](https://github.com/ImranR98/Obtainium) | Auto-tracks GitHub releases for the sideloaded APKs above. |
| **Key Mapper** (`foss`) | `io.github.sds100.keymapper` | [keymapperorg/KeyMapper](https://github.com/keymapperorg/KeyMapper) | Remaps YouTube button → SmartTube and ★ button → TV Brightness HUD. |
| **TV Brightness HUD** | `com.stefan.tvbrightness` | [tv-brightness-hud/](./tv-brightness-hud/) | Our 16 KB native overlay HUD (avoids Android 14 Toast rate-limit/queue lag). |

*Keep official Play Store apps for DRM streaming (Netflix, Disney+, Hulu, Apple TV, Prime Video, Crunchyroll, Nebula, Spotify) to preserve Widevine L1 4K/HDR/Dolby Vision.*

### Built & Local Control Tools

| Tool | Location | Purpose |
| :--- | :--- | :--- |
| **`tv-controller`** | [smirea/scripts `src/tv-controller.ts`](https://github.com/smirea/scripts/blob/master/src/tv-controller.ts) (`~/bin/tv-controller`) | Structured UI inspection & batched multi-step navigation for Google TV (ADB a11y/OCR) and rooted Samsung TV (Vetro OSD + local macOS Vision OCR `tvVisionOcr.swift`, `setting`, `vconf`, `exec`). |
| **`fancyleds`** | [smirea/scripts `src/fancyleds.ts`](https://github.com/smirea/scripts/blob/master/src/fancyleds.ts) (`~/bin/fancyleds`) | Local LAN Tuya 3.5 CLI for the FancyLEDs Sync Box (power, brightness, sync/scene/color, HDMI 1–3, orientation). |
| **`tv-brightness-hud`** | [tv-brightness-hud/](./tv-brightness-hud/) | Source + `./build.ts` for `com.stefan.tvbrightness` overlay pill calling Samsung Vetro `/exec`. |
| **`keymapper-import.ts`** | [keymapper-import.ts](./keymapper-import.ts) | Generates & imports the 3-rule Key Mapper backup over ADB. |
| **`samsung-prelock.ts`** | [samsung-prelock.ts](./samsung-prelock.ts) | RAM-only firmware-update + telemetry pre-lock over `vddebugmenu` before a brief internet unblock. |
| **`gtv-remote`** | [gtv-remote/](./gtv-remote/) | Android TV Remote v2 CLI (`androidtv-remote`) to bootstrap ADB before ADB is enabled. |
| **`tv-camera`** | [tv-camera/](./tv-camera/) | Optional on-demand iPad Safari WebSocket camera relay (`view.sock`) for pre-root/pre-ADB screen viewing. |
| **`adb`** | `brew install android-platform-tools` | Android Debug Bridge over LAN (`:5555`). |

---

## Setup Steps

Replace `<tv-ip>`, `<gtv-ip>`, `<mac-ip>`, `<sync-box-ip>`, and `<jellyfin-ip>` with your LAN IPs.

### 1. Router Prep

1. Reserve static DHCP IPs for the **Samsung TV**, **Google TV**, **Jellyfin server**, and **FancyLEDs Sync Box** (e.g. GFiber → *Network → Advanced network settings → DHCP reservations*).
2. **Block internet access** for the Samsung TV (and later the FancyLEDs Sync Box) in your router.

### 2. Samsung Tizen TV — Root & Debloat (Vetro)

1. **Enable Developer Mode:** Open **Apps** on the TV, enter **`12345`**, toggle **Developer Mode ON**, set **Host PC IP = `<mac-ip>`**, and reboot the TV. Verify with:
   ```sh
   curl -sk "https://<tv-ip>:8002/api/v2/"
   ```
2. **Pre-lock updates in RAM** (Tizen 10 cert install fails offline with `[118, -12]`, so lock updates in RAM before a ~10s internet unblock):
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
   # Temporarily unblock TV in router (~10s), complete one-time Samsung Partner sign-in:
   ./apps2samsung-cli install "Vetro" --tv <tv-ip> --partner --allow-root --launch --plain --login-timeout 300
   ```
4. **Immediately re-block the Samsung TV in your router** *(before rebooting, since the RAM pre-lock clears on reboot)*.
5. **Switch to autonomous boot root:** On the TV (**Apps → `12345` → Developer Mode**), change **Host PC IP** to **`127.0.0.1`** and restart the TV.
6. **Configure Vetro at `http://<tv-ip>:8099`** (pair with the 6-digit TV code, and mint a CLI token into `SAMSUNG_TV_IP` + `SAMSUNG_TV_VETRO_TOKEN` in `~/code/scripts` via `env-manager`):
   - **Essential / Updates:** Block firmware & software updates, disable background app delivery.
   - **Privacy & DNS:** Stop viewing-data collection, disable advertising/tracking, disable remote support, enable full DNS blocklist (33 domains).
   - **Debloat:** Disable Multi View, Ambient/Art, Browser, preloaded streaming apps, and junk apps. **Only use Disable / Quick settings — skip the Uninstall tab and third-party Shards** so *Restore the TV* stays 100% reversible.
   - **Launcher & Power:** Enable Vetro Launcher (`closeIdleHome`), `keyguides`, `quickboot`, and **SDB network relay (`:26201`)**.
   - **Always boot to Google TV (HDMI 1):** Ensure **Anynet+ (HDMI-CEC) = ON** and under **Settings → Advanced Features → Start Screen Option** set *Start with Smart Hub Home*, *Autorun Samsung TV Plus*, and *Multi View* autoruns all **OFF**.
   - **Cold-boot verification:** Unplug TV for 30s (still router-blocked), plug back in, verify `tv-controller -t samsung status` shows root connected.
7. **Optional — Fix misdetected HDMI 1 label/icon** (e.g. if Sync Box makes Samsung auto-detect `Roku`):
   ```sh
   tv-controller -t samsung exec '
     buxton2ctl set-string system db/mbr-daemon/mbr-activity '\''{"activity":[],"activityindex":-1,"device":[],"version":"MBR2021"}'\''
     buxton2ctl set-int32 system db/mbr/activityindex -1
     buxton2ctl set-string system db/source-list/source-name '\''[{"DetectedName":"Chromecast","DeviceType":53,"EditName":"Google TV","EditState":1,"MbrActivityIndex":-2,"OrginalDeviceType":53,"SettingMethod":0,"SourceType":13}]'\''
     buxton2ctl set-string system db/source-service/detection_state_HDMI1 detected
     rm -f /opt/usr/home/owner/apps_rw/com.samsung.tv.csfs/data/.sourceCache
     systemctl restart org.tizen.mbr-daemon.service source-service.service
     pkill -f csfs.dll 2>/dev/null || true
   '
   ```
   *(`EditState: 1` locks it as user-edited so auto-detect won't revert it; preserve any other ports like a soundbar entry from `tv-controller -t samsung vconf get db/source-list/source-name` first.)*

### 3. Google TV Streamer — Bootstrap Remote & ADB

1. Install ADB on your Mac: `brew install android-platform-tools`.
2. *(Optional headless bootstrap)* Pair `gtv-remote`:
   ```sh
   (cd tv-setup/gtv-remote && bun install && ./gtv.ts --host <gtv-ip> pair)
   ```
3. On Google TV: **Settings → System → About → Android TV OS build** (click 7×) → **System → Developer options → USB debugging = ON**.
4. Connect & permanently authorize ADB (accept *Always allow* on TV), then store `GTV_IP` in `~/code/scripts` via `env-manager`:
   ```sh
   adb connect <gtv-ip>:5555
   adb -s <gtv-ip>:5555 devices
   ```

### 4. Google TV — Sideload Apps & System Tweaks

1. Install **Projectivy Launcher** from Play Store, then download the latest **`armeabi-v7a`** release APKs from GitHub and sideload via ADB:
   ```sh
   mkdir -p /tmp/gtv-apks && cd /tmp/gtv-apks
   gh release download -R yuliskov/SmartTube -p "*armeabi-v7a*.apk" --clobber
   gh release download -R damontecres/Wholphin -p "*.apk" --clobber
   gh release download -R ClassicOldSong/moonlight-android -p "*artemis*.apk" --clobber
   gh release download -R theothernt/AerialViews -p "*.apk" --clobber
   gh release download -R ImranR98/Obtainium -p "*armeabi-v7a*.apk" --clobber
   gh release download -R keymapperorg/KeyMapper -p "*foss*.apk" --clobber
   for apk in *.apk; do adb -s <gtv-ip>:5555 install -r "$apk"; done
   ```
   *(Optional: install macOS Artemis from [wjbeckett/artemis](https://github.com/wjbeckett/artemis) releases to `/Applications/Artemis.app`.)*
2. Apply snappiness, native Projectivy Home, Aerial Views screensaver, picture matching, and idle/sleep timeouts (30 min screensaver → 2 hr sleep + CEC `<Standby>` turns off TV & soundbar):
   ```sh
   adb -s <gtv-ip>:5555 shell '
     # 0.5x animations
     settings put global window_animation_scale 0.5
     settings put global transition_animation_scale 0.5
     settings put global animator_duration_scale 0.5

     # Native Projectivy HOME (100% reversible via `pm enable`)
     pm disable-user --user 0 com.google.android.apps.tv.launcherx
     pm disable-user --user 0 com.google.android.tvlauncher
     cmd package set-home-activity com.spocky.projengmenu/.ui.home.MainActivity

     # Aerial Views screensaver (revert to Google Photos: com.google.android.apps.tv.dreamx/.service.Backdrop)
     settings put secure screensaver_enabled 1
     settings put secure screensaver_components com.neilturner.aerialviews/.ui.screensaver.DreamActivity

     # Picture matching: Match content dynamic range (2) + Seamless frame rate (1)
     settings put global hdr_conversion_mode 2
     settings put secure match_content_frame_rate 1

     # 30m screensaver, 2h sleep (CEC Standby turns off TV + soundbar)
     settings put system screen_off_timeout 1800000
     settings put secure sleep_timeout 7200000

     # Obtainium APK install permission
     appops set dev.imranr.obtainium REQUEST_INSTALL_PACKAGES allow
   '
   ```
3. **Fix SmartTube wake-lock bug (critical for sleep/screensaver):** Open SmartTube and set **Settings → General → Misc → Disable screensaver = OFF** and **Settings → General → Screen dimming → Screen dimming timeout = Never** (or run via `tv-controller nav`). Otherwise SmartTube holds `FLAG_KEEP_SCREEN_ON` indefinitely while idle.
4. **First-run app setup:**
   - **Wholphin:** connect to `http://<jellyfin-ip>:8096` via Quick Connect, then uninstall stock Jellyfin (`adb -s <gtv-ip>:5555 uninstall org.jellyfin.androidtv`).
   - **SmartTube:** sign in to Google (optionally disable stock YouTube: `pm disable-user --user 0 com.google.android.youtube.tv`).
   - **Artemis:** pair with host PC (uninstall old Moonlight `com.limelight` if present).
   - **Obtainium:** track `yuliskov/SmartTube`, `damontecres/Wholphin`, `ClassicOldSong/moonlight-android`, `theothernt/AerialViews`, `keymapperorg/KeyMapper`, `ImranR98/Obtainium`.

### 5. Google TV Remote — Fix Volume Lag & Wire Brightness HUD

1. **Fix volume lag:** **Settings → Remotes & Accessories → Set up remote buttons → Volume control → Samsung Soundbar (IR)** (replaces laggy HDMI-CEC volume).
2. **Unlock ★ Star button for Bluetooth Key Mapper:** **Set up remote buttons → Customizable button** → switch off *Device input (Samsung TV IR)* to an App shortcut (e.g. *Projectivy Launcher*) and click **Create shortcut** so pressing ★ sends Bluetooth `KEYCODE_MACRO_1` (`313`).
   *(Re-disable `launcherx` if Google's button setup UI re-enabled it.)*
3. **Build & install `com.stefan.tvbrightness` HUD** (uses `env-manager` values from `~/code/scripts` or explicit flags; add `--download-sdk` on first run if Android SDK 34 isn't installed):
   ```sh
   (cd ~/code/scripts && env-manager run -- \
     ~/code/ai-files/tv-setup/tv-brightness-hud/build.ts --download-sdk --install)
   ```
4. **Enable Key Mapper permissions & import the 3 rules** (YouTube → SmartTube, ★ short press → cycle TV brightness `5%/20%/40%/60%/80%/100%`, ★ long press → toggle Samsung Eco Sensor auto-brightness):
   ```sh
   ./tv-setup/keymapper-import.ts --gtv <gtv-ip>:5555 --enable-permissions
   ```

### 6. FancyLEDs 3-Port HDMI 2.1 Sync Box (Optional, Offline LAN)

1. **Physical install gotchas:**
   - Start the USB-C end of the LED strip at a **bottom corner (left or right) going UP** — the FPGA has no pixel-0 offset setting, only a Left/Right mirror flip.
   - Always plug the **LED USB-C cable in first** and **power last** (or the strip won't initialize).
2. **Extract the Tuya 3.5 `localKey` once:** Pair the Sync Box in **Smart Life** (the OEM Fancyleds app hides Tuya's QR scanner), pull its 16-char `localKey` via Tuya QR login / Device Sharing SDK, and save `FANCYLEDS_IP`, `FANCYLEDS_DEVICE_ID`, and `FANCYLEDS_LOCAL_KEY` into `~/code/scripts` via `env-manager` (`env-manager up`).
3. **Take it completely offline:** Block `<sync-box-ip>` in your router, verify `fancyleds status` works over LAN, and uninstall the phone app — **never tap "Remove Device" in Smart Life first** (that factory-resets the box and rotates `localKey`).

---

## Day-to-Day Control Commands

```sh
# Structured UI inspection & batched multi-step navigation (no screenshots in context)
tv-controller status --all
tv-controller inspect                                                  # Google TV a11y tree
tv-controller nav --from settings "System" "Shut-Off Timer"
tv-controller -t samsung nav --from settings "Picture" "Expert Settings"
tv-controller -t samsung hdmi 1
tv-controller -t samsung setting list                                  # Vetro direct TV settings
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
