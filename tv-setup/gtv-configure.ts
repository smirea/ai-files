#!/usr/bin/env bun
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const HELP = `Configure a freshly ADB-authorized Google TV Streamer (armeabi-v7a) using ADB + tv-controller.

What it does:
  1. Downloads & sideloads latest GitHub APKs (SmartTube, Wholphin, Artemis, Aerial Views,
     Obtainium, Key Mapper) via gh + adb install -r
  2. Applies Android TV settings:
     - 0.5x window/transition/animator scales
     - Disables stock Google TV launchers (launcherx, tvlauncher) & sets Projectivy as HOME
     - Sets Aerial Views as the system screensaver
     - Enables Match content dynamic range (2) + Seamless frame rate (1)
     - Sets 30m screensaver (1800000 ms) and 2h sleep (7200000 ms, triggers CEC Standby)
     - Grants Obtainium REQUEST_INSTALL_PACKAGES
  3. Uses tv-controller (a11y tree, no screenshots) to fix SmartTube's wake-lock bug:
     Disable screensaver -> OFF, Screen dimming timeout -> Never

Usage:
  ./gtv-configure.ts --gtv <ip[:port]> [options]

Options:
  --gtv <ip[:port]>    Google TV ADB target (default: $GTV_IP:$GTV_ADB_PORT)
  --skip-apks          Skip downloading and installing GitHub APKs
  --skip-smarttube     Skip SmartTube wake-lock menu fix via tv-controller
  --skip-launcher      Keep stock Google TV launcher enabled (do not disable launcherx)
  --dry-run            Print planned APK downloads, ADB settings, and tv-controller steps
  -h, --help           Show this help
`;

function buildApkSpecs(abi: string): ReadonlyArray<{ name: string; repo: string; pattern: string }> {
  return [
    { name: "SmartTube", repo: "yuliskov/SmartTube", pattern: `SmartTube_stable_*_${abi}.apk` },
    { name: "Wholphin", repo: "damontecres/Wholphin", pattern: `Wholphin-${abi}.apk` },
    { name: "Artemis", repo: "ClassicOldSong/moonlight-android", pattern: "artemis-nonRoot*.apk" },
    { name: "Aerial Views", repo: "theothernt/AerialViews", pattern: "aerial-views-*.apk" },
    { name: "Obtainium", repo: "ImranR98/Obtainium", pattern: `app-${abi}-release.apk` },
    { name: "Key Mapper", repo: "keymapperorg/KeyMapper", pattern: "keymapper-*-foss.apk" },
  ];
}

function fail(message: string, showHelp = false): never {
  console.error(`Error: ${message}`);
  if (showHelp) console.error(`\n${HELP}`);
  process.exit(1);
}

function run(cmd: string[], env?: Record<string, string | undefined>, capture = false): string {
  const res = Bun.spawnSync(cmd, {
    env: { ...process.env, ...env },
    stdout: capture ? "pipe" : "inherit",
    stderr: capture ? "pipe" : "inherit",
  });
  if (res.exitCode !== 0) {
    const errText = capture ? res.stderr.toString().trim() : "";
    fail(`Command failed (${res.exitCode}): ${cmd.join(" ")}${errText ? `\n${errText}` : ""}`);
  }
  return capture ? res.stdout.toString() : "";
}

let parsed;
try {
  parsed = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      gtv: { type: "string" },
      "skip-apks": { type: "boolean", default: false },
      "skip-smarttube": { type: "boolean", default: false },
      "skip-launcher": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
    allowPositionals: false,
  });
} catch (err) {
  fail(err instanceof Error ? err.message : String(err), true);
}

const flags = parsed.values;
if (flags.help) {
  console.log(HELP);
  process.exit(0);
}

const gtvRaw = (flags.gtv || process.env.GTV_IP || "").trim();
const defaultPort = (process.env.GTV_ADB_PORT || "5555").trim();
if (!gtvRaw) {
  fail("Missing Google TV target. Pass --gtv <ip[:port]> or set GTV_IP.", true);
}

const [gtvHost, gtvPort] = gtvRaw.includes(":") ? gtvRaw.split(":", 2) : [gtvRaw, defaultPort];
if (!gtvHost || !gtvPort) {
  fail(`Invalid --gtv "${gtvRaw}". Expected <ip> or <ip>:<port>.`, true);
}
const gtvTarget = `${gtvHost}:${gtvPort}`;
const tvEnv = { GTV_IP: gtvHost, GTV_ADB_PORT: gtvPort };

const adbSettings = [
  "settings put global window_animation_scale 0.5",
  "settings put global transition_animation_scale 0.5",
  "settings put global animator_duration_scale 0.5",
  ...(flags["skip-launcher"]
    ? []
    : [
        "pm disable-user --user 0 com.google.android.apps.tv.launcherx",
        "pm disable-user --user 0 com.google.android.tvlauncher",
        "cmd package set-home-activity com.spocky.projengmenu/.ui.home.MainActivity 2>/dev/null || true",
      ]),
  "settings put secure screensaver_enabled 1",
  "settings put secure screensaver_components com.neilturner.aerialviews/.ui.screensaver.DreamActivity",
  "settings put global hdr_conversion_mode 2",
  "settings put secure match_content_frame_rate 1",
  "settings put system screen_off_timeout 1800000",
  "settings put secure sleep_timeout 7200000",
  "appops set dev.imranr.obtainium REQUEST_INSTALL_PACKAGES allow",
  "appops set org.smarttube.stable SYSTEM_ALERT_WINDOW allow",
  "dumpsys deviceidle whitelist +org.smarttube.stable",
];

if (flags["dry-run"]) {
  console.log(
    JSON.stringify(
      {
        dryRun: true,
        gtvTarget,
        apks: flags["skip-apks"] ? [] : buildApkSpecs("armeabi-v7a"),
        adbSettings,
        fixSmartTubeWakeLock: !flags["skip-smarttube"],
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

run(["adb", "connect", gtvTarget]);

if (!flags["skip-apks"]) {
  const abi = run(["adb", "-s", gtvTarget, "shell", "getprop", "ro.product.cpu.abi"], undefined, true).trim() || "armeabi-v7a";
  console.log(`Detected Google TV ABI: ${abi}`);
  const apkSpecs = buildApkSpecs(abi);
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "gtv-apks-"));
  try {
    for (const apk of apkSpecs) {
      console.log(`Downloading ${apk.name} (${apk.repo} -> ${apk.pattern})...`);
      const pkgDir = path.join(tmpDir, apk.name.toLowerCase().replaceAll(/\s+/g, "-"));
      run(["gh", "release", "download", "-R", apk.repo, "-p", apk.pattern, "-D", pkgDir, "--clobber"]);
      const files = readdirSync(pkgDir).filter((f) => f.endsWith(".apk")).sort();
      if (!files.length) {
        fail(`No APK matched "${apk.pattern}" in ${apk.repo}. Check the latest release asset names.`);
      }
      const apkFile = path.join(pkgDir, files[0]!);
      console.log(`Installing ${apk.name} (${files[0]})...`);
      run(["adb", "-s", gtvTarget, "install", "-r", apkFile]);
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

console.log("Applying Android TV system tweaks...");
run(["adb", "-s", gtvTarget, "shell", adbSettings.join(" && ")]);

if (!flags["skip-smarttube"]) {
  console.log("Fixing SmartTube wake-lock settings via tv-controller...");
  run(["tv-controller", "open", "smarttube"], tvEnv);
  await Bun.sleep(1500);

  const miscOut = run(
    ["tv-controller", "nav", "Settings", "General", "Misc", "Disable screensaver", "--no-select-last"],
    tvEnv,
    true,
  );
  if (/\* .*Disable screensaver.*\[ON\]/i.test(miscOut)) {
    run(["tv-controller", "keys", "ok"], tvEnv);
    console.log("SmartTube: toggled 'Disable screensaver' -> OFF");
  } else {
    console.log("SmartTube: 'Disable screensaver' is already OFF");
  }

  run(["tv-controller", "keys", "back"], tvEnv);
  run(["tv-controller", "nav", "Screen dimming", "Screen dimming timeout", "Never"], tvEnv);
  run(["tv-controller", "keys", "home"], tvEnv);
  console.log("SmartTube: set 'Screen dimming timeout' -> Never");
}

console.log(`Done configuring Google TV at ${gtvTarget}.`);
