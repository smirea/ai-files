#!/usr/bin/env bun
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const HELP = `Generate and import the 3-rule Key Mapper config onto Google TV via ADB.

Rules:
  1. YouTube button (KEYCODE_BUTTON_3 / 190)       -> Launch SmartTube (org.smarttube.stable)
  2. Star button short press (KEYCODE_MACRO_1 / 313) -> Cycle TV Brightness HUD (com.stefan.tvbrightness.CYCLE)
  3. Star button long press (KEYCODE_MACRO_1 / 313)  -> Toggle Auto Brightness HUD (com.stefan.tvbrightness.TOGGLE_AUTO)

Usage:
  ./keymapper-import.ts --gtv <ip[:port]> [options]

Options:
  --gtv <ip[:port]>     Google TV ADB target (default: $GTV_IP:$GTV_ADB_PORT)
  --out <path>          Write keymaps.zip to <path> and exit without pushing via ADB
  --enable-permissions  Also enable Key Mapper accessibility alongside Projectivy, grant
                        SYSTEM_ALERT_WINDOW, and whitelist Key Mapper from Doze
  --dry-run             Print the generated data.json and planned ADB steps without executing
  -h, --help            Show this help
`;

function fail(message: string, showHelp = false): never {
  console.error(`Error: ${message}`);
  if (showHelp) console.error(`\n${HELP}`);
  process.exit(1);
}

function run(cmd: string[], cwd?: string) {
  const res = Bun.spawnSync(cmd, { cwd, stdout: "inherit", stderr: "inherit" });
  if (res.exitCode !== 0) {
    fail(`Command failed (${res.exitCode}): ${cmd.join(" ")}`);
  }
}

function buildBackup() {
  return {
    keymap_db_version: 25,
    app_version: 298,
    keymap_list: [
      {
        id: 1,
        name: "YouTube Button -> SmartTube",
        uid: "11111111-1111-4111-8111-111111111111",
        isEnabled: true,
        flags: 0,
        constraintList: [],
        constraintMode: 0,
        constraintGroups: [],
        trigger: {
          keys: [
            {
              keyCode: 190,
              deviceId: "io.github.sds100.keymapper.ANY_DEVICE",
              clickType: 0,
              flags: 0,
              uid: crypto.randomUUID(),
            },
          ],
          extras: [],
          mode: 2,
          flags: 0,
        },
        actionList: [
          {
            type: "APP",
            data: "org.smarttube.stable",
            extras: [{ id: "extra_app_name", data: "SmartTube" }],
            flags: 0,
            uid: crypto.randomUUID(),
          },
        ],
      },
      {
        id: 2,
        name: "Star Button -> Cycle TV Brightness HUD (5%-100%)",
        uid: "22222222-2222-4222-8222-222222222222",
        isEnabled: true,
        flags: 0,
        constraintList: [],
        constraintMode: 0,
        constraintGroups: [],
        trigger: {
          keys: [
            {
              keyCode: 313,
              deviceId: "io.github.sds100.keymapper.ANY_DEVICE",
              clickType: 0,
              flags: 0,
              uid: crypto.randomUUID(),
            },
          ],
          extras: [],
          mode: 2,
          flags: 0,
        },
        actionList: [
          {
            type: "INTENT",
            data: "#Intent;action=com.stefan.tvbrightness.CYCLE;package=com.stefan.tvbrightness;component=com.stefan.tvbrightness/.CommandReceiver;end",
            extras: [
              { id: "extra_intent_description", data: "Cycle TV Brightness HUD" },
              { id: "extra_intent_target", data: "BROADCAST_RECEIVER" },
              { id: "extra_intent_extras", data: "[]" },
            ],
            flags: 0,
            uid: crypto.randomUUID(),
          },
        ],
      },
      {
        id: 3,
        name: "Star Long Press -> Toggle TV Auto Brightness HUD",
        uid: "33333333-3333-4333-8333-333333333333",
        isEnabled: true,
        flags: 0,
        constraintList: [],
        constraintMode: 0,
        constraintGroups: [],
        trigger: {
          keys: [
            {
              keyCode: 313,
              deviceId: "io.github.sds100.keymapper.ANY_DEVICE",
              clickType: 1,
              flags: 0,
              uid: crypto.randomUUID(),
            },
          ],
          extras: [],
          mode: 2,
          flags: 0,
        },
        actionList: [
          {
            type: "INTENT",
            data: "#Intent;action=com.stefan.tvbrightness.TOGGLE_AUTO;package=com.stefan.tvbrightness;component=com.stefan.tvbrightness/.CommandReceiver;end",
            extras: [
              { id: "extra_intent_description", data: "Toggle TV Auto Brightness HUD" },
              { id: "extra_intent_target", data: "BROADCAST_RECEIVER" },
              { id: "extra_intent_extras", data: "[]" },
            ],
            flags: 0,
            uid: crypto.randomUUID(),
          },
        ],
      },
    ],
  };
}

let parsed;
try {
  parsed = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      gtv: { type: "string" },
      out: { type: "string" },
      "enable-permissions": { type: "boolean", default: false },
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
const gtvPort = (process.env.GTV_ADB_PORT || "5555").trim();
const gtvTarget = gtvRaw ? (gtvRaw.includes(":") ? gtvRaw : `${gtvRaw}:${gtvPort}`) : "";

if (!flags.out && !gtvTarget) {
  fail("Missing Google TV target. Pass --gtv <ip[:port]>, set GTV_IP, or pass --out <path>.", true);
}

const backupJson = JSON.stringify(buildBackup(), null, 2);

if (flags["dry-run"]) {
  console.log(backupJson);
  console.log("\nDry run — no files written or ADB commands executed.");
  if (flags.out) console.log(`  Would write: ${path.resolve(flags.out)}`);
  if (!flags.out) console.log(`  Would push and import via ADB on ${gtvTarget}`);
  if (flags["enable-permissions"]) {
    console.log("  Would enable Key Mapper + Projectivy accessibility services, SYSTEM_ALERT_WINDOW, and Doze whitelist.");
  }
  process.exit(0);
}

const tmpDir = mkdtempSync(path.join(os.tmpdir(), "keymapper-import-"));
try {
  writeFileSync(path.join(tmpDir, "data.json"), backupJson);
  const zipPath = flags.out ? path.resolve(flags.out) : path.join(tmpDir, "keymaps.zip");
  run(["zip", "-q", "-j", zipPath, path.join(tmpDir, "data.json")]);

  if (flags.out) {
    console.log(`Wrote ${zipPath}`);
    process.exit(0);
  }

  run(["adb", "connect", gtvTarget]);
  if (flags["enable-permissions"]) {
    run([
      "adb",
      "-s",
      gtvTarget,
      "shell",
      [
        'settings put secure enabled_accessibility_services "com.spocky.projengmenu/com.spocky.projengmenu.services.ProjectivyAccessibilityService:io.github.sds100.keymapper/io.github.sds100.keymapper.system.accessibility.MyAccessibilityService"',
        "appops set io.github.sds100.keymapper SYSTEM_ALERT_WINDOW allow",
        "dumpsys deviceidle whitelist +io.github.sds100.keymapper",
      ].join(" && "),
    ]);
  }

  run(["adb", "-s", gtvTarget, "push", zipPath, "/sdcard/Download/keymaps.zip"]);
  run([
    "adb",
    "-s",
    gtvTarget,
    "shell",
    [
      'am start -n io.github.sds100.keymapper/.base.backup.RestoreKeyMapsActivity -a android.intent.action.VIEW -d "file:///sdcard/Download/keymaps.zip"',
      "sleep 1.8",
      // 1920x1080 dialog confirm button coordinates on Google TV Streamer.
      "input tap 1200 652",
      "sleep 1.5",
      "input keyevent 4",
      "rm -f /sdcard/Download/keymaps.zip",
    ].join(" && "),
  ]);
  console.log(`Imported 3-rule Key Mapper config on ${gtvTarget}.`);
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
