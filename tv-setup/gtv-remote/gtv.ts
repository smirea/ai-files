#!/usr/bin/env bun
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

const ALIASES: Record<string, string> = {
  up: "KEYCODE_DPAD_UP",
  down: "KEYCODE_DPAD_DOWN",
  left: "KEYCODE_DPAD_LEFT",
  right: "KEYCODE_DPAD_RIGHT",
  ok: "KEYCODE_DPAD_CENTER",
  center: "KEYCODE_DPAD_CENTER",
  enter: "KEYCODE_ENTER",
  back: "KEYCODE_BACK",
  home: "KEYCODE_HOME",
  power: "KEYCODE_POWER",
  settings: "KEYCODE_SETTINGS",
  menu: "KEYCODE_MENU",
  volup: "KEYCODE_VOLUME_UP",
  voldown: "KEYCODE_VOLUME_DOWN",
  mute: "KEYCODE_VOLUME_MUTE",
  play: "KEYCODE_MEDIA_PLAY_PAUSE",
  pause: "KEYCODE_MEDIA_PLAY_PAUSE",
};

const HELP = `Android TV Remote v2 CLI (useful for bootstrapping ADB over LAN before ADB is enabled).

Usage:
  ./gtv.ts [--host <ip>] [--cert <path>] <pair | status | app <uri> | <key> [key ...]>

Options:
  --host <ip>    Google TV LAN IP (default: $GTV_HOST or $GTV_IP)
  --cert <path>  Pairing certificate path (default: ./cert.json)
  -h, --help     Show this help

Keys:
  ${Object.keys(ALIASES).join(", ")}, or any Android KEYCODE_*
`;

function fail(message: string, showHelp = false): never {
  console.error(`Error: ${message}`);
  if (showHelp) console.error(`\n${HELP}`);
  process.exit(1);
}

const rawArgs = Bun.argv.slice(2);
let host = (process.env.GTV_HOST || process.env.GTV_IP || "").trim();
let certPath = path.join(import.meta.dir, "cert.json");
const positional: string[] = [];

for (let i = 0; i < rawArgs.length; i++) {
  const arg = rawArgs[i]!;
  if (arg === "-h" || arg === "--help") {
    console.log(HELP);
    process.exit(0);
  }
  if (arg === "--host") {
    host = (rawArgs[++i] || "").trim();
    continue;
  }
  if (arg === "--cert") {
    const val = rawArgs[++i];
    if (!val) fail("Missing value for --cert", true);
    certPath = path.resolve(val);
    continue;
  }
  if (arg.startsWith("-")) {
    fail(`Unknown option: ${arg}`, true);
  }
  positional.push(arg);
}

if (!positional.length) {
  fail("Missing command.", true);
}
if (!host) {
  fail("Missing Google TV IP. Pass --host <ip> or set GTV_HOST (or GTV_IP).", true);
}

const cmd = positional[0]!;

let AndroidRemote: typeof import("androidtv-remote").AndroidRemote;
let RemoteDirection: typeof import("androidtv-remote").RemoteDirection;
let RemoteKeyCode: typeof import("androidtv-remote").RemoteKeyCode;
try {
  ({ AndroidRemote, RemoteDirection, RemoteKeyCode } = await import("androidtv-remote"));
} catch {
  fail(`Missing dependency "androidtv-remote". Run: (cd ${import.meta.dir} && bun install)`);
}

if (cmd === "pair") {
  const remote = new AndroidRemote(host, {
    pairing_port: 6467,
    remote_port: 6466,
    service_name: "Mac Remote",
    cert: {},
  });
  remote.on("secret", () => {
    console.log("WAITING_FOR_CODE");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question("Enter pairing code shown on TV: ", (code) => {
      rl.close();
      remote.sendCode(code.trim().toUpperCase());
    });
  });
  remote.on("ready", () => {
    const cert = remote.getCertificate();
    writeFileSync(certPath, JSON.stringify(cert, null, 2), { mode: 0o600 });
    chmodSync(certPath, 0o600);
    console.log("PAIRED_OK", certPath);
    try {
      remote.stop();
    } catch {}
    process.exit(0);
  });
  remote.on("error", (e: unknown) => {
    console.error("PAIR_ERROR:", e);
  });
  await remote.start();
  await Bun.sleep(120_000);
  process.exit(1);
}

if (!existsSync(certPath)) {
  fail(`Not paired yet (${certPath} missing). Run: ./gtv.ts --host ${host} pair`);
}

const cert = JSON.parse(readFileSync(certPath, "utf8"));
const remote = new AndroidRemote(host, {
  pairing_port: 6467,
  remote_port: 6466,
  service_name: "Mac Remote",
  cert,
});

const state: Record<string, unknown> = {};
remote.on("powered", (v: unknown) => {
  state.powered = v;
});
remote.on("volume", (v: unknown) => {
  state.volume = v;
});
remote.on("current_app", (v: unknown) => {
  state.current_app = v;
});
remote.on("unpaired", () => {
  fail(`Remote was unpaired by TV. Run: ./gtv.ts --host ${host} pair`);
});

const timer = setTimeout(() => {
  fail(`Timed out connecting to Google TV at ${host}`);
}, 10_000);

remote.on("ready", async () => {
  clearTimeout(timer);
  await Bun.sleep(250);
  if (cmd === "status") {
    console.log(JSON.stringify({ host, ...state }));
  } else if (cmd === "app") {
    const uri = positional[1];
    if (!uri) fail("Missing app URI (e.g. ./gtv.ts app https://www.youtube.com)", true);
    remote.sendAppLink(uri);
    console.log("Launched", uri);
    await Bun.sleep(400);
  } else {
    for (const raw of positional) {
      const keyName = ALIASES[raw.toLowerCase()] ?? raw.toUpperCase();
      const code = (RemoteKeyCode as Record<string, number>)[keyName];
      if (code === undefined) {
        fail(`Unknown key "${raw}" (resolved: ${keyName})`, true);
      }
      remote.sendKey(code, RemoteDirection.SHORT);
      console.log("Sent", raw, `(${keyName})`);
      await Bun.sleep(raw === "ok" || raw === "back" || raw === "home" || raw === "settings" ? 500 : 280);
    }
  }
  try {
    remote.stop();
  } catch {}
  process.exit(0);
});

await remote.start();
