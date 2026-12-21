// Invoked by devbox-iphone after resolving the runner and physical phone.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const [action, preview, base, udid, owner, wrapper, ...extraFlags] = Bun.argv.slice(2);
const wantHub = extraFlags.includes("--hub");
const wantLocked = extraFlags.includes("--locked");
const wantSubmit = extraFlags.includes("--submit");
const receipt = `${base}/phone.json`;
const hub = "com.apple.dt.Devices";
const { YOUR_IPHONE_PIN: pin, ...childEnv } = process.env;

type Target = { pid: number; window_id: number };
type Reservation = { owner: string; udid: string; session?: string; target?: Target; relock?: boolean };

const SAFE_CODE = /^[a-z0-9_.:-]{2,64}$/i;

// Extract only allowlisted, non-secret diagnostic codes so failures report why
// (e.g. screen_locked, window_not_key, CoreDeviceError 12040) without ever echoing keys or PINs.
function diagnosticFromJson(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const obj = value as Record<string, unknown>;
  const refusal = obj.refusal && typeof obj.refusal === "object" ? (obj.refusal as Record<string, unknown>) : undefined;
  const errObj = obj.error && typeof obj.error === "object" ? (obj.error as Record<string, unknown>) : undefined;
  const failedStep =
    obj.failed_step && typeof obj.failed_step === "object" ? (obj.failed_step as Record<string, unknown>) : undefined;
  const degraded = typeof obj.degraded_reason === "string" ? obj.degraded_reason.split(":")[0]?.trim() : undefined;
  for (const candidate of [refusal?.code, obj.code, errObj?.code, failedStep?.code, degraded]) {
    if (typeof candidate === "string" && SAFE_CODE.test(candidate)) return candidate;
  }
  if (obj.status === "refused" || obj.effect === "refused") return "refused";
  return undefined;
}

function diagnosticFromOutput(stdout: string, stderr: string): string | undefined {
  for (const raw of [stdout, stderr]) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const code = diagnosticFromJson(JSON.parse(trimmed));
      if (code) return code;
    } catch {
      // Not JSON; fall through to allowlisted devicectl patterns.
    }
  }
  const combined = `${stdout}\n${stderr}`;
  const parts: string[] = [];
  const coreErr = combined.match(/CoreDeviceError error (\d+)/);
  if (coreErr) parts.push(`CoreDeviceError ${coreErr[1]}`);
  if (/developer disk image could not be mounted/i.test(combined)) parts.push("ddi_mount_failed");
  if (/device (?:is currently|was still) locked/i.test(combined)) parts.push("device_locked");
  return parts.length ? parts.join(": ") : undefined;
}

function run(args: string[], input?: object | Buffer, timeout?: number) {
  const result = Bun.spawnSync(args, {
    env: childEnv,
    stdin: Buffer.isBuffer(input) ? input : input ? Buffer.from(JSON.stringify(input)) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
    timeout,
  });
  const stdout = result.stdout.toString();
  // Driver output can echo individual keys. Never include raw payloads or output in errors.
  if (!result.success) {
    const timedOut = result.signalCode === "SIGTERM" && timeout !== undefined;
    const detail = timedOut ? "timed out" : diagnosticFromOutput(stdout, result.stderr.toString());
    const suffix = detail ? ` (${detail})` : "";
    throw Error(`${args.slice(0, 3).join(" ")} failed${suffix}. Check the device connection and driver status.`);
  }
  return stdout;
}

function json(args: string[], input?: object) {
  const text = run(args, input);
  try {
    return JSON.parse(text);
  } catch {
    throw Error(`Unexpected response from ${args[0]}. Check the installed version.`);
  }
}

function device(info: string) {
  return json(["xcrun", "devicectl", "device", "info", info, "-d", udid, "--json-output", "-"]).result;
}

function lockState() {
  const state = device("lockState");
  if (typeof state.passcodeRequired !== "boolean") throw Error("Cannot verify lock state. Check devicectl.");
  return state;
}

function agent(...args: string[]) {
  return json([wrapper, ...args, "--json"]).data;
}

function sessions(): { name: string; id: string }[] {
  return agent("daemon", "status").state === "stopped" ? [] : agent("session", "list").sessions;
}

function cua(session: string, tool: string, args = {}) {
  const result = json(["cua-driver", "call", tool], { session, ...args });
  if (result.error || result.ok === false || result.status === "refused" || result.effect === "refused") {
    const code = diagnosticFromJson(result);
    const suffix = code ? ` (${code})` : "";
    throw Error(`Device Hub ${tool} failed${suffix}. Inspect the matched window.`);
  }
  return result;
}

function windows(session: string): (Target & { title: string })[] {
  return cua(session, "list_windows", { app: hub }).windows;
}

function hasWindow(r: Reservation) {
  const { target, session } = r;
  return Boolean(target && session && windows(session).some((w) => w.pid === target.pid && w.window_id === target.window_id));
}

function menu(r: Reservation, ...path: string[]) {
  if (!r.target || !r.session) throw Error("Missing Device Hub window. Check the phone in Device Hub.");
  cua(r.session, "invoke_menu", { ...r.target, path, delivery_mode: "foreground" });
}

function closeWindow(r: Reservation) {
  if (!r.target || !r.session) return;
  try {
    cua(r.session, "bring_to_front", { pid: r.target.pid });
    Bun.sleepSync(200);
  } catch {
    // Proceed to menu/hotkey close even if foreground activation refuses.
  }
  try {
    menu(r, "File", "Close");
    until(() => !hasWindow(r), 2000, "window still open");
    return;
  } catch {
    // Fallback if Device Hub ignores File -> Close or macOS is screen-locked.
  }
  for (const keyArgs of [
    { key: "w", modifiers: ["cmd"], delivery_mode: "foreground" },
    { key: "w", modifiers: ["cmd"], locked_input: true },
  ]) {
    try {
      cua(r.session, "press_key", { ...r.target, ...keyArgs });
      until(() => !hasWindow(r), 2000, "window still open");
      return;
    } catch {
      // Try next close route.
    }
  }
  const pidWindows = windows(r.session).filter((w) => w.pid === r.target!.pid);
  if (pidWindows.length === 1 && pidWindows[0].window_id === r.target.window_id) {
    // Device Hub ignores SIGTERM; try bounded graceful AE quit, then cua-driver kill_app if it hangs or refuses.
    try {
      run(["osascript", "-e", `tell application id "${hub}" to quit`], undefined, 5000);
      until(() => !hasWindow(r), 2000, "window still open");
      return;
    } catch {
      cua(r.session, "kill_app", { pid: r.target.pid });
    }
  }
  until(() => !hasWindow(r), 3000, "Device Hub window still open. Check File → Close.");
}

function until<T>(read: () => T, timeout: number, reason: string) {
  const end = Date.now() + timeout;
  do {
    const result = read();
    if (result) return result;
    Bun.sleepSync(200);
  } while (Date.now() < end);
  throw Error(reason);
}

function ocrMatchesKeypad(file: string): boolean {
  const text = run(["tesseract", "stdin", "stdout", "--psm", "6"], readFileSync(file));
  return (
    /^Enter Passcode$/m.test(text) &&
    /Emergency\s+Cancel/.test(text) &&
    /ABC\s+DEF/.test(text) &&
    /PQRS\s+TUV\s+WXYZ/.test(text) &&
    !/Delete|incorrect|try again/i.test(text)
  );
}

function isLandscapePng(file: string): boolean {
  const buf = readFileSync(file);
  // PNG signature (8 bytes) + IHDR length/type (8 bytes) + big-endian width (4) + height (4).
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return false;
  return buf.readUInt32BE(16) > buf.readUInt32BE(20);
}

function matchesKeypad(file: string, dir: string): boolean {
  if (ocrMatchesKeypad(file)) return true;
  if (!isLandscapePng(file) || !Bun.which("sips")) return false;
  for (const deg of ["90", "270"]) {
    const rotated = `${dir}/lock-${deg}.png`;
    rmSync(rotated, { force: true });
    run(["sips", "-r", deg, file, "--out", rotated]);
    if (ocrMatchesKeypad(rotated)) return true;
  }
  return false;
}

function unlock(r: Reservation, digits: string) {
  const dir = mkdtempSync(`${tmpdir()}/devbox-iphone-`);
  try {
    const file = `${dir}/lock.png`;
    // Face ID may still be animating, and Device Hub occasionally captures landscape.
    // Match the empty system keypad, including Cancel (which changes to Delete after input), before sending any digit.
    until(
      () => {
        rmSync(file, { force: true });
        run(["xcrun", "devicectl", "device", "capture", "screenshot", "-d", udid, "--destination", file]);
        return matchesKeypad(file, dir);
      },
      6000,
      "Could not confirm an empty iOS unlock keypad. No PIN sent. Inspect Device Hub.",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const state = lockState();
  if (!r.session || !r.target || !hasWindow(r) || !state.passcodeRequired || !state.unlockedSinceBoot) {
    throw Error("Window or lock state changed. No PIN sent.");
  }
  try {
    cua(r.session, "run_steps", {
      ...r.target,
      steps: [...digits].map((key) => ({ tool: "press_key", args: { key } })),
    });
  } catch {
    // Fall back to locked_input when devbox's macOS console is screen-locked.
    cua(r.session, "run_steps", {
      ...r.target,
      steps: [...digits].map((key) => ({ tool: "press_key", args: { key, locked_input: true } })),
    });
  }
  until(() => !lockState().passcodeRequired, 5000, "Unlock unconfirmed. Do not retry the PIN.");
}

function wakeHome(r: Reservation) {
  if (!r.target || !r.session) throw Error("Missing Device Hub window. Check the phone in Device Hub.");
  try {
    menu(r, "Controls", "Home");
  } catch {
    cua(r.session, "press_key", { ...r.target, key: "h", modifiers: ["cmd", "shift"], locked_input: true });
  }
}

function lockDevice(r: Reservation) {
  if (!r.target || !r.session) throw Error("Missing Device Hub window. Check the phone in Device Hub.");
  try {
    menu(r, "Controls", "Lock");
  } catch {
    cua(r.session, "press_key", { ...r.target, key: "l", modifiers: ["cmd"], locked_input: true });
  }
}

const SHIFTED_US_KEYS: Record<string, string> = {
  "!": "1",
  "@": "2",
  "#": "3",
  $: "4",
  "%": "5",
  "^": "6",
  "&": "7",
  "*": "8",
  "(": "9",
  ")": "0",
  _: "-",
  "+": "=",
  "{": "[",
  "}": "]",
  "|": "\\",
  ":": ";",
  '"': "'",
  "<": ",",
  ">": ".",
  "?": "/",
  "~": "`",
};

function secretToKeySteps(secret: string, locked: boolean, submit: boolean) {
  const modeArgs = locked ? { locked_input: true } : { delivery_mode: "foreground" };
  const steps: { tool: "press_key"; args: Record<string, unknown> }[] = [];
  for (const ch of secret) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code > 0x7e) {
      throw Error("type-secret only supports printable ASCII characters on stdin.");
    }
    if (ch === " ") {
      steps.push({ tool: "press_key", args: { key: "space", ...modeArgs } });
    } else if (ch >= "A" && ch <= "Z") {
      steps.push({ tool: "press_key", args: { key: ch.toLowerCase(), modifiers: ["shift"], ...modeArgs } });
    } else if (ch in SHIFTED_US_KEYS) {
      steps.push({ tool: "press_key", args: { key: SHIFTED_US_KEYS[ch], modifiers: ["shift"], ...modeArgs } });
    } else {
      steps.push({ tool: "press_key", args: { key: ch, ...modeArgs } });
    }
  }
  if (submit) {
    steps.push({ tool: "press_key", args: { key: "return", ...modeArgs } });
  }
  return steps;
}

function readReservation(): Reservation {
  if (!existsSync(receipt)) throw Error("No reservation from start. Leave any existing phone session alone.");
  const r: Reservation = JSON.parse(readFileSync(receipt, "utf8"));
  if (r.owner !== owner || r.udid !== udid)
    throw Error("Wrong owner or device. Run this command from the original task.");
  return r;
}

function typeSecret(dryRun: boolean) {
  const r = readReservation();
  if (!r.target || !r.session) {
    throw Error('No Device Hub window in this reservation. Start with `devbox-iphone start --hub` first.');
  }
  if (process.stdin.isTTY) {
    throw Error("Pipe the secret on stdin (never pass secrets as CLI arguments).");
  }
  const secret = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (!secret) throw Error("Empty secret on stdin. Pipe a non-empty value.");
  const steps = secretToKeySteps(secret, wantLocked, wantSubmit);
  const mode = wantLocked ? "locked_input" : "foreground";
  if (dryRun) {
    console.log(
      `Would send ${steps.length} keystrokes (${secret.length} chars${wantSubmit ? " + return" : ""}) via ${mode} to Device Hub pid=${r.target.pid} window_id=${r.target.window_id}.`,
    );
    return;
  }
  if (!hasWindow(r)) throw Error("Device Hub window no longer matches reservation. Re-run `start --hub`.");
  if (!wantLocked) {
    cua(r.session, "bring_to_front", { pid: r.target.pid });
    Bun.sleepSync(200);
  }
  // cua-driver run_steps allows up to 64 steps per call; chunk safely at 60.
  for (let i = 0; i < steps.length; i += 60) {
    cua(r.session, "run_steps", {
      ...r.target,
      steps: steps.slice(i, i + 60),
    });
  }
  console.log(`Sent ${secret.length} secret characters${wantSubmit ? " + return" : ""} via ${mode}.`);
}

function finish(r: Reservation) {
  const errors: string[] = [];
  function attempt<T>(fn: () => T) {
    try {
      return fn();
    } catch (error) {
      errors.push(String(error));
    }
  }
  const active = attempt(sessions);
  if (active?.some((s) => s.name !== "devbox-iphone" || s.id !== udid)) {
    throw Error("Unexpected runner session. Inspect session list before cleanup.");
  }
  if (active?.length) attempt(() => run([wrapper, "close"]));
  if (active) attempt(() => run([wrapper, "daemon", "stop", "--clean"]));
  // A failed XCTest command must never prevent relocking or closing Device Hub.
  if (r.target && r.session) {
    attempt(() => {
      if (r.relock !== false && !lockState().passcodeRequired) {
        lockDevice(r);
        until(() => lockState().passcodeRequired, 5000, "Lock unconfirmed. Lock the phone in Device Hub.");
      }
      if (hasWindow(r)) {
        closeWindow(r);
      }
    });
  }
  if (errors.length) throw Error(`${errors.join("\n")}\nCheck the phone and run finish again.`);
  if (r.session) attempt(() => cua(r.session!, "end_session"));
  rmSync(receipt);
  console.log(
    r.target && r.relock !== false ? "Phone locked and verified. Session closed." : "Phone session closed.",
  );
}

function start() {
  if (existsSync(receipt) || sessions().length)
    throw Error("Phone already in use. Leave the existing session alone.");
  const phone = device("details");
  const { name, screenViewingURL, developerModeStatus } = phone.deviceProperties;
  if (
    phone.hardwareProperties.deviceType !== "iPhone" ||
    phone.connectionProperties.transportType !== "wired" ||
    phone.connectionProperties.pairingState !== "paired" ||
    !name ||
    !screenViewingURL
  ) {
    throw Error("Connect the paired dev iPhone over USB and check devicectl device info details.");
  }
  if (developerModeStatus && developerModeStatus !== "enabled") {
    throw Error("Enable Developer Mode on the dev iPhone first.");
  }
  const state = lockState();
  if (!state.unlockedSinceBoot) throw Error("First unlock required after reboot. Unlock the phone manually first.");

  const needsHub = state.passcodeRequired || wantHub;
  if (!needsHub) {
    const r: Reservation = { owner, udid, relock: false };
    writeFileSync(receipt, JSON.stringify(r), { flag: "wx", mode: 0o600 });
    console.log("Phone ready (unlocked, no Device Hub needed). Run finish when done.");
    return;
  }

  if (!Bun.which("cua-driver") || !Bun.which("jq")) throw Error("Install cua-driver and jq on devbox first.");
  if (state.passcodeRequired && (!pin || !/^\d{4,6}$/.test(pin) || !Bun.which("tesseract"))) {
    throw Error("Unlock requires YOUR_IPHONE_PIN in ~/.env.local and tesseract on devbox.");
  }

  const r: Reservation = { owner, udid, session: `iphone-${crypto.randomUUID()}`, relock: state.passcodeRequired };
  writeFileSync(receipt, JSON.stringify(r), { flag: "wx", mode: 0o600 });
  try {
    if (windows(r.session!).some((w) => w.title === name))
      throw Error("Device Hub already has this phone open. Leave it alone.");
    const { pid } = cua(r.session!, "launch_app", { bundle_id: hub, urls: [screenViewingURL] });
    const { window_id } = until(
      () => {
        const matches = windows(r.session!).filter((w) => w.pid === pid && w.title === name);
        return matches.length === 1 ? matches[0] : undefined;
      },
      8000,
      "Cannot identify the phone window. Verify the Device Hub title.",
    );
    r.target = { pid, window_id };
    writeFileSync(receipt, JSON.stringify(r));
    if (lockState().passcodeRequired) {
      if (!state.passcodeRequired || !pin)
        throw Error("Phone locked during setup. Check the device before continuing.");
      // Give the newly opened Device Hub stream a moment to attach, then wake and open the keypad.
      Bun.sleepSync(800);
      wakeHome(r);
      Bun.sleepSync(800);
      wakeHome(r);
      unlock(r, pin);
    }
    console.log(`Phone ready. Device Hub pid=${pid} window_id=${window_id}. Run finish when done.`);
  } catch (error) {
    if (r.target) finish(r);
    else {
      rmSync(receipt);
      if (r.session) cua(r.session, "end_session");
    }
    throw error;
  }
}

try {
  if (!["start", "finish", "type-secret"].includes(action))
    throw Error("Use devbox-iphone start, finish, or type-secret.");
  if (!owner) throw Error("Set DEVBOX_IPHONE_OWNER to the same unique task label for all commands over SSH.");
  if (action === "type-secret") {
    typeSecret(preview === "1");
  } else if (preview === "1") {
    const state = lockState();
    const busy = existsSync(receipt) || sessions().length > 0;
    console.log(
      `Phone is ${state.passcodeRequired ? "locked" : "unlocked"}. ${busy ? "A reservation or runner session exists." : "No current session."}`,
    );
    console.log(
      action === "start"
        ? state.passcodeRequired || wantHub
          ? "Check for active sessions, open the paired phone in Device Hub and unlock once only on a verified keypad."
          : "Check for active sessions and reserve the unlocked phone over USB without opening Device Hub."
        : "Check ownership, close the runner, relock if started locked and close any owned Device Hub window.",
    );
  } else if (action === "start") {
    start();
  } else {
    finish(readReservation());
  }
} catch (error) {
  console.error(
    "devbox-iphone:",
    error instanceof Error ? error.message : "Check the private runner and Device Hub.",
  );
  process.exitCode = 1;
}
