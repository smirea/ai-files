// Invoked by devbox-iphone after resolving the runner and physical phone.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const [action, preview, base, udid, owner, wrapper] = Bun.argv.slice(2);
const receipt = `${base}/phone.json`;
const hub = "com.apple.dt.Devices";
const { YOUR_IPHONE_PIN: pin, ...childEnv } = process.env;

type Target = { pid: number; window_id: number };
type Reservation = { owner: string; udid: string; session: string; target?: Target };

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
  const target = r.target;
  return target && windows(r.session).some((w) => w.pid === target.pid && w.window_id === target.window_id);
}

function menu(r: Reservation, ...path: string[]) {
  if (!r.target) throw Error("Missing Device Hub window. Check the phone in Device Hub.");
  cua(r.session, "invoke_menu", { ...r.target, path, delivery_mode: "foreground" });
}

function closeWindow(r: Reservation) {
  if (!r.target) return;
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
    // Fallback if Device Hub ignores File -> Close when only one device window exists.
    cua(r.session, "press_key", { ...r.target, key: "w", modifiers: ["cmd"], delivery_mode: "foreground" });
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
  if (!hasWindow(r) || !state.passcodeRequired || !state.unlockedSinceBoot) {
    throw Error("Window or lock state changed. No PIN sent.");
  }
  cua(r.session, "run_steps", {
    ...r.target,
    steps: [...digits].map((key) => ({ tool: "press_key", args: { key } })),
  });
  until(() => !lockState().passcodeRequired, 5000, "Unlock unconfirmed. Do not retry the PIN.");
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
  // A failed XCTest command must never prevent relocking.
  attempt(() => {
    if (!lockState().passcodeRequired) {
      menu(r, "Controls", "Lock");
      until(() => lockState().passcodeRequired, 5000, "Lock unconfirmed. Lock the phone in Device Hub.");
    }
    if (hasWindow(r)) {
      closeWindow(r);
    }
  });
  if (errors.length) throw Error(`${errors.join("\n")}\nCheck the phone and run finish again.`);
  attempt(() => cua(r.session, "end_session"));
  rmSync(receipt);
  console.log("Phone locked and verified. Session closed.");
}

function start() {
  if (existsSync(receipt) || sessions().length)
    throw Error("Phone already in use. Leave the existing session alone.");
  const phone = device("details");
  const { name, screenViewingURL } = phone.deviceProperties;
  if (
    phone.hardwareProperties.deviceType !== "iPhone" ||
    phone.connectionProperties.transportType !== "wired" ||
    phone.connectionProperties.pairingState !== "paired" ||
    !name ||
    !screenViewingURL
  ) {
    throw Error("Connect the paired dev iPhone over USB and check devicectl device info details.");
  }
  const state = lockState();
  if (!Bun.which("cua-driver") || !Bun.which("jq")) throw Error("Install cua-driver and jq on devbox first.");
  if (!state.unlockedSinceBoot) throw Error("First unlock required after reboot. Unlock the phone manually first.");
  if (state.passcodeRequired && (!pin || !/^\d{4,6}$/.test(pin) || !Bun.which("tesseract"))) {
    throw Error("Unlock requires YOUR_IPHONE_PIN in ~/.env.local and tesseract on devbox.");
  }

  const r: Reservation = { owner, udid, session: `iphone-${crypto.randomUUID()}` };
  writeFileSync(receipt, JSON.stringify(r), { flag: "wx", mode: 0o600 });
  try {
    if (windows(r.session).some((w) => w.title === name))
      throw Error("Device Hub already has this phone open. Leave it alone.");
    const { pid } = cua(r.session, "launch_app", { bundle_id: hub, urls: [screenViewingURL] });
    const { window_id } = until(
      () => {
        const matches = windows(r.session).filter((w) => w.pid === pid && w.title === name);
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
      menu(r, "Controls", "Home");
      Bun.sleepSync(800);
      menu(r, "Controls", "Home");
      unlock(r, pin);
    }
    console.log(`Phone ready. Device Hub pid=${pid} window_id=${window_id}. Run finish when done.`);
  } catch (error) {
    if (r.target) finish(r);
    else {
      rmSync(receipt);
      cua(r.session, "end_session");
    }
    throw error;
  }
}

try {
  if (!["start", "finish"].includes(action)) throw Error("Use devbox-iphone start or finish.");
  if (!owner) throw Error("Set DEVBOX_IPHONE_OWNER to the same unique task label for all commands over SSH.");
  if (preview === "1") {
    const busy = existsSync(receipt) || sessions().length > 0;
    console.log(
      `Phone is ${lockState().passcodeRequired ? "locked" : "unlocked"}. ${busy ? "A reservation or runner session exists." : "No current session."}`,
    );
    console.log(
      action === "start"
        ? "Check for active sessions, open the paired phone in Device Hub and unlock once only on a verified keypad."
        : "Check ownership, close the runner, verify the phone is locked and close the owned window.",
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
