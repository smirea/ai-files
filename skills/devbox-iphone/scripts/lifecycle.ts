// Invoked by devbox-iphone after resolving the runner and physical phone.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const [action, preview, base, udid, owner, wrapper, hubFlag = ""] = Bun.argv.slice(2);
const wantHub = hubFlag === "--hub";
const receipt = `${base}/phone.json`;
const hub = "com.apple.dt.Devices";
const { YOUR_IPHONE_PIN: pin, ...childEnv } = process.env;

type Target = { pid: number; window_id: number };
type Reservation = { owner: string; udid: string; session?: string; target?: Target; relock?: boolean };

function run(args: string[], input?: object) {
  const result = Bun.spawnSync(args, {
    env: childEnv,
    stdin: Buffer.isBuffer(input) ? input : input ? Buffer.from(JSON.stringify(input)) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  // Driver output can echo individual keys. Never include the payload or output in errors.
  if (!result.success)
    throw Error(`${args.slice(0, 3).join(" ")} failed. Check the device connection and driver status.`);
  return result.stdout.toString();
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
  if (result.error || result.ok === false) throw Error(`Device Hub ${tool} failed. Inspect the matched window.`);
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
    try {
      cua(r.session, "press_key", { ...r.target, key: "w", modifiers: ["cmd"], delivery_mode: "foreground" });
      until(() => !hasWindow(r), 2000, "window still open");
      return;
    } catch {
      const pidWindows = windows(r.session).filter((w) => w.pid === r.target!.pid);
      if (pidWindows.length === 1 && pidWindows[0].window_id === r.target.window_id) {
        // Device Hub ignores SIGTERM; graceful AE quit closes our sole window even while macOS is locked.
        run(["osascript", "-e", `tell application id "${hub}" to quit`]);
      }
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

function unlock(r: Reservation, digits: string) {
  const dir = mkdtempSync(`${tmpdir()}/devbox-iphone-`);
  try {
    const file = `${dir}/lock.png`;
    // Face ID may still be animating. Match the empty system keypad, including
    // Cancel (which changes to Delete after input), before sending any digit.
    until(
      () => {
        rmSync(file, { force: true });
        run(["xcrun", "devicectl", "device", "capture", "screenshot", "-d", udid, "--destination", file]);
        const text = run(["tesseract", "stdin", "stdout", "--psm", "6"], readFileSync(file));
        return (
          /^Enter Passcode$/m.test(text) &&
          /Emergency\s+Cancel/.test(text) &&
          /ABC\s+DEF/.test(text) &&
          /PQRS\s+TUV\s+WXYZ/.test(text) &&
          !/Delete|incorrect|try again/i.test(text)
        );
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
        menu(r, "Controls", "Lock");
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
  if (!["start", "finish"].includes(action)) throw Error("Use devbox-iphone start or finish.");
  if (!owner) throw Error("Set DEVBOX_IPHONE_OWNER to the same unique task label for all commands over SSH.");
  if (preview === "1") {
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
    if (!existsSync(receipt)) throw Error("No reservation from start. Leave any existing phone session alone.");
    const r: Reservation = JSON.parse(readFileSync(receipt, "utf8"));
    if (r.owner !== owner || r.udid !== udid)
      throw Error("Wrong owner or device. Run finish from the original task.");
    finish(r);
  }
} catch (error) {
  console.error(
    "devbox-iphone:",
    error instanceof Error ? error.message : "Check the private runner and Device Hub.",
  );
  process.exitCode = 1;
}
