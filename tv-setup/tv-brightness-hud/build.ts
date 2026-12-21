#!/usr/bin/env bun
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const HELP = `Build (and optionally ADB-install) the com.stefan.tvbrightness quick settings APK.

Usage:
  ./build.ts --tv-ip <ip> --vetro-token <token> [options]

Options:
  --tv-ip <ip>           Samsung TV LAN IP (default: $SAMSUNG_TV_IP)
  --vetro-port <port>    Vetro HTTP port (default: $SAMSUNG_TV_VETRO_PORT or 8099)
  --vetro-token <token>  Vetro Bearer token (default: $SAMSUNG_TV_VETRO_TOKEN)
  --location <lat,lon>   Approximate solar schedule location (default on install: Google TV)
                         With FANCYLEDS_IP and FANCYLEDS_LOCAL_KEY, enable LED controls.
  --sdk-dir <path>       Android SDK dir (default: $ANDROID_HOME, $ANDROID_SDK_ROOT,
                         ~/Library/Android/sdk, or ~/.cache/tv-setup/android-sdk)
  --download-sdk         Download Android command-line tools, build-tools 34.0.0, and
                         android-34 platform into --sdk-dir if missing
  --install              Install APK on Google TV via ADB and grant overlay + Doze whitelist
  --gtv <ip[:port]>      Google TV ADB target for --install (default: $GTV_IP:$GTV_ADB_PORT)
  --dry-run              Validate inputs and print planned build/install steps without writing
  -h, --help             Show this help
`;

const CMDLINE_TOOLS_URL =
  "https://dl.google.com/android/repository/commandlinetools-mac-11076708_latest.zip";

function fail(message: string, showHelp = false): never {
  console.error(`Error: ${message}`);
  if (showHelp) console.error(`\n${HELP}`);
  process.exit(1);
}

function run(cmd: string[], opts: { cwd?: string; env?: Record<string, string | undefined>; stdin?: string } = {}) {
  const res = Bun.spawnSync(cmd, {
    cwd: opts.cwd,
    env: { ...process.env, ...opts.env },
    stdin: opts.stdin !== undefined ? Buffer.from(opts.stdin) : "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  if (res.exitCode !== 0) {
    fail(`Command failed (${res.exitCode}): ${cmd.join(" ")}`);
  }
}

function findJavaHome(): string {
  if (process.env.JAVA_HOME && existsSync(path.join(process.env.JAVA_HOME, "bin", "javac"))) {
    return process.env.JAVA_HOME;
  }
  const jh = Bun.spawnSync(["/usr/libexec/java_home"], { stdout: "pipe", stderr: "pipe" });
  const detected = jh.stdout.toString().trim();
  if (jh.exitCode === 0 && detected && existsSync(path.join(detected, "bin", "javac"))) {
    return detected;
  }
  const brewJdk = "/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home";
  if (existsSync(path.join(brewJdk, "bin", "javac"))) {
    return brewJdk;
  }
  fail("No JDK found (need javac and keytool). Install with: brew install openjdk");
}

function resolveSdkDir(override?: string): string {
  const candidates = [
    override,
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    path.join(os.homedir(), "Library", "Android", "sdk"),
    path.join(os.homedir(), ".cache", "tv-setup", "android-sdk"),
  ].filter((v): v is string => Boolean(v));

  for (const dir of candidates) {
    if (existsSync(path.join(dir, "build-tools", "34.0.0", "d8")) && existsSync(path.join(dir, "platforms", "android-34", "android.jar"))) {
      return dir;
    }
  }
  return override || path.join(os.homedir(), ".cache", "tv-setup", "android-sdk");
}

function escapeJavaString(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

let parsed;
try {
  parsed = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      "tv-ip": { type: "string" },
      "vetro-port": { type: "string" },
      "vetro-token": { type: "string" },
      location: { type: "string" },
      "sdk-dir": { type: "string" },
      "download-sdk": { type: "boolean", default: false },
      install: { type: "boolean", default: false },
      gtv: { type: "string" },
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

const tvIp = (flags["tv-ip"] || process.env.SAMSUNG_TV_IP || "").trim();
const vetroPort = (flags["vetro-port"] || process.env.SAMSUNG_TV_VETRO_PORT || "8099").trim();
const vetroToken = (flags["vetro-token"] || process.env.SAMSUNG_TV_VETRO_TOKEN || "").trim();

if (!tvIp) {
  fail("Missing Samsung TV IP. Pass --tv-ip <ip> or set SAMSUNG_TV_IP (e.g. via env-manager).", true);
}
if (!/^\d+$/.test(vetroPort)) {
  fail(`Invalid --vetro-port "${vetroPort}". Expected an integer port (default 8099).`, true);
}
if (!vetroToken) {
  fail("Missing Vetro token. Pass --vetro-token <token> or set SAMSUNG_TV_VETRO_TOKEN (e.g. via env-manager).", true);
}

const gtvTargetRaw = (flags.gtv || process.env.GTV_IP || "").trim();
const gtvPort = (process.env.GTV_ADB_PORT || "5555").trim();
const gtvTarget = gtvTargetRaw
  ? gtvTargetRaw.includes(":")
    ? gtvTargetRaw
    : `${gtvTargetRaw}:${gtvPort}`
  : "";

if (flags.install && !gtvTarget) {
  fail("Missing Google TV target for --install. Pass --gtv <ip[:port]> or set GTV_IP.", true);
}

const ledIp = process.env.FANCYLEDS_IP?.trim() || "";
const ledKey = process.env.FANCYLEDS_LOCAL_KEY?.trim() || "";
if (ledKey && (!ledIp || !/^[ -~]{16}$/.test(ledKey))) {
  fail("Set FANCYLEDS_IP and a 16-byte ASCII FANCYLEDS_LOCAL_KEY in env-manager.");
}
let location = flags.location;
if (ledKey && !location && flags.install) {
  if (!flags["dry-run"]) run(["adb", "connect", gtvTarget]);
  const res = Bun.spawnSync(["adb", "-s", gtvTarget, "shell", "dumpsys location"]);
  location = res.stdout.toString().match(/last location=Location\[\w+ (-?[\d.]+,-?[\d.]+)/)?.[1];
}
const [lat, lon] = (location || "0,0").split(",").map(Number);
if ((ledKey || location !== undefined) && (!location || !/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(location)
    || Math.abs(lat) > 65 || Math.abs(lon) > 180)) {
  fail("For sunrise and sunset, pass --location <latitude,longitude> within 65 degrees of the equator.");
}

const appDir = import.meta.dir;
const sdkDir = resolveSdkDir(flags["sdk-dir"]);
const buildTools = path.join(sdkDir, "build-tools", "34.0.0");
const androidJar = path.join(sdkDir, "platforms", "android-34", "android.jar");
const apkOut = path.join(appDir, "build", "tv-brightness-hud.apk");
const vetroUrl = `http://${tvIp}:${vetroPort}/exec`;

if (flags["dry-run"]) {
  console.log("Dry run — no files or device settings changed:");
  console.log(`  Vetro URL:   ${vetroUrl}`);
  console.log(`  Vetro token: <set, ${vetroToken.length} chars>`);
  console.log(`  FancyLEDs:   ${ledKey ? "configured with solar schedule" : "disabled"}`);
  console.log(`  SDK dir:     ${sdkDir} (ready=${existsSync(path.join(buildTools, "d8")) && existsSync(androidJar)})`);
  console.log(`  Output APK:  ${apkOut}`);
  if (flags.install) {
    console.log(`  ADB target:  ${gtvTarget} (install + overlay/wake/usage appops + Doze whitelist)`);
  }
  process.exit(0);
}

const javaHome = findJavaHome();
const envWithJava = {
  JAVA_HOME: javaHome,
  PATH: `${path.join(javaHome, "bin")}:${process.env.PATH || ""}`,
};

if (!existsSync(path.join(buildTools, "d8")) || !existsSync(androidJar)) {
  if (!flags["download-sdk"]) {
    fail(
      `Android SDK build-tools 34.0.0 / android-34 not found in ${sdkDir}. Rerun with --download-sdk (or pass --sdk-dir).`,
    );
  }
  console.log(`Downloading Android command-line tools into ${sdkDir}...`);
  const cmdlineRoot = path.join(sdkDir, "cmdline-tools");
  mkdirSync(cmdlineRoot, { recursive: true });
  const zipPath = path.join(sdkDir, "cmdline-tools.zip");
  run(["curl", "-fsSL", CMDLINE_TOOLS_URL, "-o", zipPath]);
  run(["unzip", "-q", "-o", zipPath, "-d", cmdlineRoot]);
  const extracted = path.join(cmdlineRoot, "cmdline-tools");
  const latest = path.join(cmdlineRoot, "latest");
  if (existsSync(latest)) rmSync(latest, { recursive: true, force: true });
  if (existsSync(extracted)) {
    run(["mv", extracted, latest]);
  }
  rmSync(zipPath, { force: true });

  const sdkmanager = path.join(latest, "bin", "sdkmanager");
  run([sdkmanager, `--sdk_root=${sdkDir}`, "--licenses"], {
    env: envWithJava,
    stdin: "y\n".repeat(20),
  });
  run([sdkmanager, `--sdk_root=${sdkDir}`, "build-tools;34.0.0", "platforms;android-34"], {
    env: envWithJava,
  });
}

const srcPkgDir = path.join(appDir, "src", "com", "stefan", "tvbrightness");
const configJavaPath = path.join(srcPkgDir, "Config.java");
const configJava = `package com.stefan.tvbrightness;

final class Config {
    static final String VETRO_URL = "${escapeJavaString(vetroUrl)}";
    static final String VETRO_TOKEN = "${escapeJavaString(vetroToken)}";

    static final String LED_IP = "${escapeJavaString(ledIp)}";
    static final String LED_KEY = "${escapeJavaString(ledKey)}";
    static final double LAT = ${lat.toFixed(1)};
    static final double LON = ${lon.toFixed(1)};

    private Config() {}
}
`;
writeFileSync(configJavaPath, configJava, { mode: 0o600 });

const buildDir = path.join(appDir, "build");
const classesDir = path.join(buildDir, "classes");
const dexDir = path.join(buildDir, "dex");
rmSync(buildDir, { recursive: true, force: true });
mkdirSync(buildDir, { mode: 0o700 });
mkdirSync(classesDir, { recursive: true });
mkdirSync(dexDir, { recursive: true });

run(
  [
    "javac",
    // D8 34 crashes on unnamed synthetic constructor parameters from recent javac.
    "-parameters",
    "--release",
    "8",
    "-cp",
    androidJar,
    "-d",
    classesDir,
    ...Array.from(new Bun.Glob("*.java").scanSync(srcPkgDir), name => path.join(srcPkgDir, name)),
  ],
  { env: envWithJava },
);

const classFiles = Array.from(new Bun.Glob("*.class").scanSync(path.join(classesDir, "com", "stefan", "tvbrightness"))).map(
  (name) => path.join(classesDir, "com", "stefan", "tvbrightness", name),
);

run([path.join(buildTools, "d8"), "--min-api", "28", "--lib", androidJar, "--output", dexDir, ...classFiles], {
  env: envWithJava,
});

const unsignedApk = path.join(buildDir, "unsigned.apk");
const alignedApk = path.join(buildDir, "aligned.apk");
run([path.join(buildTools, "aapt2"), "link", "-I", androidJar, "--manifest", path.join(appDir, "AndroidManifest.xml"), "-o", unsignedApk]);
run(["zip", "-q", unsignedApk, "classes.dex"], { cwd: dexDir });
run([path.join(buildTools, "zipalign"), "-f", "4", unsignedApk, alignedApk]);

const keystorePath = path.join(appDir, "debug.keystore");
if (!existsSync(keystorePath)) {
  run(
    [
      "keytool",
      "-genkeypair",
      "-v",
      "-keystore",
      keystorePath,
      "-storepass",
      "android",
      "-alias",
      "androiddebugkey",
      "-keypass",
      "android",
      "-keyalg",
      "RSA",
      "-keysize",
      "2048",
      "-validity",
      "10000",
      "-dname",
      "CN=TVBrightnessHUD,O=TVSetup,C=US",
    ],
    { env: envWithJava },
  );
}

run(
  [
    path.join(buildTools, "apksigner"),
    "sign",
    "--ks",
    keystorePath,
    "--ks-pass",
    "pass:android",
    "--ks-key-alias",
    "androiddebugkey",
    "--key-pass",
    "pass:android",
    "--out",
    apkOut,
    alignedApk,
  ],
  { env: envWithJava },
);
run([path.join(buildTools, "apksigner"), "verify", apkOut], { env: envWithJava });

console.log(`Built APK: ${apkOut}`);

if (flags.install) {
  run(["adb", "connect", gtvTarget]);
  run(["adb", "-s", gtvTarget, "install", "--no-incremental", "-r", apkOut]);
  run([
    "adb",
    "-s",
    gtvTarget,
    "shell",
    "appops set com.stefan.tvbrightness SYSTEM_ALERT_WINDOW allow"
      + " && appops set com.stefan.tvbrightness TURN_SCREEN_ON allow"
      + " && appops set com.stefan.tvbrightness GET_USAGE_STATS allow"
      + " && dumpsys deviceidle whitelist +com.stefan.tvbrightness",
  ]);
  run(["adb", "-s", gtvTarget, "shell",
    "am broadcast -n com.stefan.tvbrightness/.CommandReceiver -a com.stefan.tvbrightness.START"]);
  console.log(`Installed and granted overlay, cast-wake appops, and Doze whitelist on ${gtvTarget}.`);
}
