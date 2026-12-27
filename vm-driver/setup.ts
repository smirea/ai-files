#!/usr/bin/env bun
/**
 * Idempotent end-to-end setup for the isolated agentvm workstation from macOS:
 *  1. Verifies Tart & softnet (including SUID bit on softnet so launchd can run --net-softnet).
 *  2. Links ~/bin/agentvm -> vm-driver/agentvm and installs Mac launchd services
 *     (agentvm under --net-softnet, SSH localhost tunnel :13773, daily T3 auto-relink).
 *  3. Provisions T3 Code with Pi, Codex, Grok Build, Claude Code and Antigravity,
 *     plus the ~/assistant local-only git workspace.
 *  4. Merges VM credentials from --env-file (default ~/.config/vm-driver/vm.env) into
 *     ~/assistant/.env inside the VM (preserving any keys the assistant created itself)
 *     and commits them to the VM's local git history.
 *  5. Links agentvm into this Mac's T3 Code over http://127.0.0.1:13773.
 *  6. Publishes that tunnel tailnet-only via Tailscale Serve (:8443) so phones can pair (`agentvm pair`).
 */
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  lstatSync,
  readlinkSync,
  unlinkSync,
  symlinkSync,
  statSync,
} from "node:fs";
import path from "node:path";
import os from "node:os";

interface Args {
  name: string;
  user: string;
  t3Port: number;
  tailnetPort: number;
  envFile: string;
  skipRestart: boolean;
  skipProvision: boolean;
  skipLink: boolean;
  skipLmstudio: boolean;
  harnesses: "auto" | "pi" | "all";
  dryRun: boolean;
}

const REPO_DIR = path.resolve(import.meta.dir, "..");
const VM_DRIVER_DIR = import.meta.dir;
const HOME = os.homedir();
const UID = process.getuid?.() ?? 501;

function usage(): string {
  return `usage: setup.ts [options]

Options:
  --name <vm>          Tart VM name (default: agentvm; creates ~/bin/<vm> and com.stefan.<vm>* services)
  --user <user>        Linux user inside the VM (default: admin)
  --t3-port <port>     Localhost SSH tunnel port for T3 Code (default: 13773)
  --tailnet-port <p>   Tailscale Serve HTTPS port for phone pairing (default: 8443)
  --env-file <path>    Local secrets file to push into VM's ~/assistant/.env
                       (default: ~/.config/vm-driver/vm.env; never committed to ai-files)
  --skip-lmstudio      Do not run Mac LM Studio proxy or reverse-tunnel :11234
  --pi-only            Install and enable only Pi (remove/disable Codex, Grok Build, Claude Code, Antigravity)
  --all-harnesses      Install and enable Pi, Codex, Grok Build, Claude Code, and Antigravity
  --skip-restart       Do not restart the Tart VM launchd job when updating the plist
  --skip-provision     Skip running provision-vm.sh inside the VM
  --skip-link          Skip linking the VM to this Mac's T3 Code
  --dry-run            Show planned steps without making changes
  -h, --help           Show this help`;
}

function parsePort(flag: string, value: string): number {
  const n = Number.parseInt(value, 10);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) {
    throw new Error(`Invalid port for ${flag}: ${value}`);
  }
  return n;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    name: "agentvm",
    user: "admin",
    t3Port: 13773,
    tailnetPort: 8443,
    envFile: path.join(HOME, ".config", "vm-driver", "vm.env"),
    skipRestart: false,
    skipProvision: false,
    skipLink: false,
    skipLmstudio: false,
    harnesses: "auto",
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (!v) throw new Error(`Missing value for ${a}\n\n${usage()}`);
      return v;
    };
    if (a === "-h" || a === "--help") {
      console.log(usage());
      process.exit(0);
    } else if (a === "--name") {
      args.name = value();
      if (!/^[a-z0-9][a-z0-9-]*$/.test(args.name)) {
        throw new Error(`Invalid VM name "${args.name}" (use lowercase letters, digits, hyphens)`);
      }
    } else if (a === "--user") {
      args.user = value();
      if (!/^[a-z_][a-z0-9_-]*$/.test(args.user)) {
        throw new Error(`Invalid Linux user "${args.user}"`);
      }
    } else if (a === "--t3-port") args.t3Port = parsePort(a, value());
    else if (a === "--tailnet-port") args.tailnetPort = parsePort(a, value());
    else if (a === "--env-file") args.envFile = value();
    else if (a === "--skip-lmstudio") args.skipLmstudio = true;
    else if (a === "--pi-only") {
      if (args.harnesses === "all") throw new Error("Cannot pass both --pi-only and --all-harnesses");
      args.harnesses = "pi";
    } else if (a === "--all-harnesses") {
      if (args.harnesses === "pi") throw new Error("Cannot pass both --pi-only and --all-harnesses");
      args.harnesses = "all";
    } else if (a === "--skip-restart") args.skipRestart = true;
    else if (a === "--skip-provision") args.skipProvision = true;
    else if (a === "--skip-link") args.skipLink = true;
    else if (a === "--dry-run") args.dryRun = true;
    else throw new Error(`Unknown option: ${a}\n\n${usage()}`);
  }
  return args;
}

function run(cmd: string[], opts: { allowFail?: boolean; stdin?: string; env?: Record<string, string | undefined> } = {}) {
  const proc = Bun.spawnSync(cmd, {
    stdout: "pipe",
    stderr: "pipe",
    stdin: opts.stdin !== undefined ? new TextEncoder().encode(opts.stdin) : undefined,
    env: opts.env,
  });
  const stdout = proc.stdout.toString();
  const stderr = proc.stderr.toString();
  if (proc.exitCode !== 0 && !opts.allowFail) {
    throw new Error(`${cmd.join(" ")} failed (exit ${proc.exitCode}):\n${stderr || stdout}`);
  }
  return { ok: proc.exitCode === 0, stdout, stderr };
}

function resolveTartBin(): string {
  for (const candidate of [
    "/Applications/tart.app/Contents/MacOS/tart",
    "/opt/homebrew/opt/tart/libexec/tart.app/Contents/MacOS/tart",
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return run(["which", "tart"]).stdout.trim();
}

function resolveSshKey(): string {
  const key = [
    process.env.AGENTVM_KEY,
    path.join(HOME, ".ssh", "id_rsa_ai"),
    path.join(HOME, ".ssh", "id_ed25519"),
    path.join(HOME, ".ssh", "id_rsa"),
  ].find((k) => k && existsSync(k));
  if (!key) throw new Error("No readable SSH key found (set AGENTVM_KEY)");
  return key;
}

function tartVmState(vmName: string): string | null {
  const out = run(["tart", "list", "--source", "local"]).stdout;
  for (const line of out.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols[0] === "local" && cols[1] === vmName) {
      return cols[cols.length - 1] ?? null;
    }
  }
  return null;
}

function checkSoftnet(): { binary: string; suidOk: boolean } {
  const which = run(["which", "softnet"], { allowFail: true });
  if (!which.ok) {
    throw new Error(
      "softnet is not installed. Run:\n  brew tap openai/tools && brew trust --formula openai/tools/softnet && brew install softnet",
    );
  }
  const linkPath = which.stdout.trim();
  const realPath = run(["readlink", "-f", linkPath]).stdout.trim();
  const st = statSync(realPath);
  const suidOk = st.uid === 0 && (st.mode & 0o4000) !== 0;
  return { binary: realPath, suidOk };
}

function buildPlistEnvVars(entries: Record<string, string>): string {
  return Object.entries(entries)
    .map(([k, v]) => `    <key>${k}</key><string>${v}</string>\n`)
    .join("");
}

function renderTemplate(tmplPath: string, vars: Record<string, string>): string {
  let content = readFileSync(tmplPath, "utf8")
    .replaceAll("__HOME__", HOME)
    .replaceAll("__REPO__", REPO_DIR);
  for (const [k, v] of Object.entries(vars)) {
    content = content.replaceAll(k, v);
  }
  return content;
}

function installPlist(tmplName: string, label: string, vars: Record<string, string>, dryRun: boolean): boolean {
  const src = path.join(VM_DRIVER_DIR, "templates", tmplName);
  const dst = path.join(HOME, "Library", "LaunchAgents", `${label}.plist`);
  const content = renderTemplate(src, { __LABEL__: label, ...vars });
  const changed = !existsSync(dst) || readFileSync(dst, "utf8") !== content;
  if (dryRun) {
    console.log(`[dry-run] ${changed ? "write" : "unchanged"} ${dst}`);
    return changed;
  }
  mkdirSync(path.dirname(dst), { recursive: true });
  if (changed) {
    writeFileSync(dst, content, "utf8");
    console.log(`updated ${dst}`);
  } else {
    console.log(`ok      ${dst}`);
  }
  return changed;
}

function reloadLaunchAgent(label: string, dryRun: boolean, opts: { kickstart?: boolean } = {}) {
  const plist = path.join(HOME, "Library", "LaunchAgents", `${label}.plist`);
  if (dryRun) {
    console.log(`[dry-run] reload launchd ${label}`);
    return;
  }
  run(["launchctl", "bootout", `gui/${UID}/${label}`], { allowFail: true });
  // launchctl bootout tears down KeepAlive jobs asynchronously; wait before bootstrapping.
  for (let i = 0; i < 20; i++) {
    if (!run(["launchctl", "print", `gui/${UID}/${label}`], { allowFail: true }).ok) break;
    Bun.sleepSync(250);
  }
  let bootstrapped = false;
  for (let i = 0; i < 6; i++) {
    if (run(["launchctl", "bootstrap", `gui/${UID}`, plist], { allowFail: true }).ok) {
      bootstrapped = true;
      break;
    }
    Bun.sleepSync(500);
  }
  if (!bootstrapped) {
    run(["launchctl", "bootstrap", `gui/${UID}`, plist]);
  }
  if (opts.kickstart === true) {
    run(["launchctl", "kickstart", `gui/${UID}/${label}`], { allowFail: true });
  }
  console.log(`loaded  ${label}`);
}

function parseEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1);
  }
  return out;
}

function ensureSshKeyAuthorizedViaTartExec(vmName: string, keyPath: string): boolean {
  const pubKeys = new Set<string>();
  for (const candidate of [
    `${keyPath}.pub`,
    path.join(HOME, ".ssh", "id_rsa_ai.pub"),
    path.join(HOME, ".ssh", "id_ed25519.pub"),
    path.join(HOME, ".ssh", "id_rsa.pub"),
    path.join(HOME, ".ssh", "authorized_keys"),
  ]) {
    if (!existsSync(candidate)) continue;
    for (const raw of readFileSync(candidate, "utf8").split(/\r?\n/)) {
      const line = raw.trim();
      if (line && !line.startsWith("#")) pubKeys.add(line);
    }
  }
  if (pubKeys.size === 0) return false;
  const res = run(
    [
      "tart",
      "exec",
      "-i",
      vmName,
      "bash",
      "-c",
      'mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && while IFS= read -r key; do [ -n "$key" ] || continue; grep -qxF "$key" ~/.ssh/authorized_keys || printf "%s\\n" "$key" >> ~/.ssh/authorized_keys; done',
    ],
    { allowFail: true, stdin: `${[...pubKeys].join("\n")}\n` },
  );
  return res.ok;
}

async function waitForVmSsh(agentvmCli: string, vmName: string, vmEnv: Record<string, string | undefined>, keyPath: string) {
  let bootstrappedKey = false;
  for (let i = 0; i < 45; i++) {
    const res = run([agentvmCli, "ssh", "true"], { allowFail: true, env: vmEnv });
    if (res.ok) return;
    if (!bootstrappedKey && i >= 2 && ensureSshKeyAuthorizedViaTartExec(vmName, keyPath)) {
      bootstrappedKey = true;
      console.log(`ok      authorized ${keyPath}.pub in ${vmName} via tart exec`);
      const retry = run([agentvmCli, "ssh", "true"], { allowFail: true, env: vmEnv });
      if (retry.ok) return;
    }
    await Bun.sleep(2000);
  }
  throw new Error(`Timed out waiting for SSH on ${vmName}. Check ~/Library/Logs/${vmName}.log`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const agentvmCli = path.join(VM_DRIVER_DIR, "agentvm");
  const vmLabel = `com.stefan.${args.name}`;
  const tunnelLabel = `com.stefan.${args.name}-tunnel`;
  const relinkLabel = `com.stefan.${args.name}-relink`;
  const knownHostsPath = path.join(HOME, ".ssh", `known_hosts_${args.name}`);
  const vmEnv: Record<string, string | undefined> = {
    ...process.env,
    AGENTVM_NAME: args.name,
    AGENTVM_USER: args.user,
    AGENTVM_T3_PORT: String(args.t3Port),
    AGENTVM_TAILNET_PORT: String(args.tailnetPort),
    AGENTVM_KNOWN_HOSTS: knownHostsPath,
    AGENTVM_LAUNCHD_LABEL: vmLabel,
    AGENTVM_TUNNEL_LABEL: tunnelLabel,
    ...(args.skipLmstudio ? { AGENTVM_LMSTUDIO_PROXY_PORT: "" } : {}),
  };

  // 1. Check prerequisites
  for (const bin of ["tart", "t3", "ssh", "scp", "jq"]) {
    if (!run(["which", bin], { allowFail: true }).ok) {
      throw new Error(`Missing required Mac binary on PATH: ${bin}`);
    }
  }
  if (!tartVmState(args.name)) {
    throw new Error(
      `Tart VM "${args.name}" does not exist. Clone one first, e.g.:\n` +
        `  tart clone ghcr.io/cirruslabs/ubuntu:24.04 ${args.name} && tart set ${args.name} --cpu 4 --memory 4096 --disk-size 50 --display 1440x900`,
    );
  }
  const tartBin = resolveTartBin();
  const sshKey = resolveSshKey();
  const softnet = checkSoftnet();
  if (!softnet.suidOk) {
    throw new Error(
      `softnet needs root ownership and SUID bit so launchd can run --net-softnet without a password:\n` +
        `  sudo chown root "${softnet.binary}" && sudo chmod +s "${softnet.binary}"`,
    );
  }
  console.log(`ok      softnet SUID (${softnet.binary})`);

  // 2. Link ~/bin/<name> (direct symlink for default agentvm, wrapper script for named/custom instances)
  const binPath = path.join(HOME, "bin", args.name);
  const isDefaultCli =
    args.name === "agentvm" &&
    args.user === "admin" &&
    args.t3Port === 13773 &&
    args.tailnetPort === 8443 &&
    !args.skipLmstudio;
  if (args.dryRun) {
    console.log(`[dry-run] install ${binPath} (${isDefaultCli ? `symlink -> ${agentvmCli}` : "wrapper"})`);
  } else {
    mkdirSync(path.dirname(binPath), { recursive: true });
    if (isDefaultCli) {
      let needLink = true;
      try {
        const st = lstatSync(binPath);
        if (st.isSymbolicLink() && readlinkSync(binPath) === agentvmCli) {
          needLink = false;
        } else {
          unlinkSync(binPath);
        }
      } catch {}
      if (needLink) {
        symlinkSync(agentvmCli, binPath);
        console.log(`linked  ${binPath} -> ${agentvmCli}`);
      } else {
        console.log(`ok      ${binPath}`);
      }
    } else {
      const lines = [
        "#!/usr/bin/env bash",
        `export AGENTVM_NAME=${JSON.stringify(args.name)}`,
        ...(args.user !== "admin" ? [`export AGENTVM_USER=${JSON.stringify(args.user)}`] : []),
        `export AGENTVM_T3_PORT=${JSON.stringify(String(args.t3Port))}`,
        `export AGENTVM_TAILNET_PORT=${JSON.stringify(String(args.tailnetPort))}`,
        ...(args.skipLmstudio ? ['export AGENTVM_LMSTUDIO_PROXY_PORT=""'] : []),
        `exec ${JSON.stringify(agentvmCli)} "$@"`,
        "",
      ];
      const wrapper = lines.join("\n");
      let changed = true;
      try {
        const st = lstatSync(binPath);
        if (!st.isSymbolicLink() && readFileSync(binPath, "utf8") === wrapper) {
          changed = false;
        } else if (st.isSymbolicLink()) {
          unlinkSync(binPath);
        }
      } catch {}
      if (changed) {
        writeFileSync(binPath, wrapper, { mode: 0o755 });
        chmodSync(binPath, 0o755);
        console.log(`updated ${binPath}`);
      } else {
        console.log(`ok      ${binPath}`);
      }
    }
  }

  // 3. Install Mac launchd plists
  const tunnelEnvOverrides: Record<string, string> = {};
  const relinkEnvOverrides: Record<string, string> = {};
  if (args.name !== "agentvm") {
    tunnelEnvOverrides.AGENTVM_NAME = args.name;
    relinkEnvOverrides.AGENTVM_NAME = args.name;
  }
  if (args.user !== "admin") {
    tunnelEnvOverrides.AGENTVM_USER = args.user;
    relinkEnvOverrides.AGENTVM_USER = args.user;
  }
  if (args.t3Port !== 13773) {
    tunnelEnvOverrides.AGENTVM_T3_PORT = String(args.t3Port);
    relinkEnvOverrides.AGENTVM_T3_PORT = String(args.t3Port);
  }
  if (args.skipLmstudio) {
    tunnelEnvOverrides.AGENTVM_LMSTUDIO_PROXY_PORT = "";
  }

  const vmPlistChanged = installPlist(
    "com.stefan.agentvm.plist.tmpl",
    vmLabel,
    { __TART_BIN__: tartBin, __VM_NAME__: args.name, __LOG_PREFIX__: args.name },
    args.dryRun,
  );
  const lmProxyPlistChanged = args.skipLmstudio
    ? false
    : installPlist(
        "com.stefan.agentvm-lmstudio-proxy.plist.tmpl",
        "com.stefan.agentvm-lmstudio-proxy",
        {},
        args.dryRun,
      );
  const tunnelPlistChanged = installPlist(
    "com.stefan.agentvm-tunnel.plist.tmpl",
    tunnelLabel,
    { __ENV_VARS__: buildPlistEnvVars(tunnelEnvOverrides), __LOG_PREFIX__: args.name },
    args.dryRun,
  );
  const relinkPlistChanged = installPlist(
    "com.stefan.agentvm-relink.plist.tmpl",
    relinkLabel,
    { __ENV_VARS__: buildPlistEnvVars(relinkEnvOverrides), __LOG_PREFIX__: args.name },
    args.dryRun,
  );

  if (vmPlistChanged && !args.skipRestart) {
    if (args.dryRun) {
      console.log(`[dry-run] power off ${args.name} and reload ${vmLabel} with --net-softnet`);
    } else {
      console.log(`Restarting ${args.name} to apply updated Tart launchd flags (--net-softnet)...`);
      if (tartVmState(args.name) === "running") {
        const poweroff = run([agentvmCli, "ssh", "sudo systemctl poweroff"], { allowFail: true, env: vmEnv });
        if (!poweroff.ok) {
          run(["tart", "stop", args.name], { allowFail: true });
        }
        for (let i = 0; i < 20; i++) {
          if (tartVmState(args.name) === "stopped") break;
          await Bun.sleep(1500);
        }
      }
      reloadLaunchAgent(vmLabel, false);
      await waitForVmSsh(agentvmCli, args.name, vmEnv, sshKey);
    }
  } else if (!args.dryRun) {
    if (tartVmState(args.name) !== "running") {
      reloadLaunchAgent(vmLabel, false);
    }
    await waitForVmSsh(agentvmCli, args.name, vmEnv, sshKey);
  }

  // 4. Provision VM over SSH
  if (!args.skipProvision) {
    if (args.dryRun) {
      const modeDesc =
        args.harnesses === "pi"
          ? "Pi only"
          : args.harnesses === "all"
            ? "Pi, Codex, Grok Build, Claude Code and Antigravity"
            : "existing harnesses (or Pi only if fresh)";
      console.log(`[dry-run] provision ${args.name} with T3 Code and ${modeDesc}`);
    } else {
      console.log(`Staging templates & provision-vm.sh into ${args.name}...`);
      const tar = Bun.spawnSync(["tar", "-czf", "-", "-C", VM_DRIVER_DIR, "provision-vm.sh", "templates"], {
        env: { ...process.env, COPYFILE_DISABLE: "1" },
        stdout: "pipe",
        stderr: "pipe",
      });
      if (tar.exitCode !== 0) throw new Error(`tar failed: ${tar.stderr.toString()}`);

      const ip = run([agentvmCli, "ip"], { env: vmEnv }).stdout.trim();
      const stageProc = Bun.spawnSync(
        [
          "ssh",
          "-o",
          "StrictHostKeyChecking=accept-new",
          "-o",
          `UserKnownHostsFile=${knownHostsPath}`,
          "-o",
          "LogLevel=ERROR",
          "-o",
          "BatchMode=yes",
          "-i",
          sshKey,
          `${args.user}@${ip}`,
          "rm -rf /tmp/vm-driver-stage && mkdir -p /tmp/vm-driver-stage && tar -xzf - -C /tmp/vm-driver-stage",
        ],
        { stdin: tar.stdout, stdout: "pipe", stderr: "pipe" },
      );
      if (stageProc.exitCode !== 0) {
        throw new Error(`Failed staging files to VM: ${stageProc.stderr.toString()}`);
      }

      const prov = Bun.spawnSync(
        [
          agentvmCli,
          "ssh",
          `AGENTVM_NAME=${args.name} AGENTVM_HARNESSES=${args.harnesses} bash /tmp/vm-driver-stage/provision-vm.sh /tmp/vm-driver-stage && rm -rf /tmp/vm-driver-stage`,
        ],
        {
          stdout: "inherit",
          stderr: "inherit",
          env: vmEnv,
        },
      );
      if (prov.exitCode !== 0) {
        throw new Error(`provision-vm.sh failed with exit code ${prov.exitCode}`);
      }
    }
  }

  // 5. Inject managed credentials into VM ~/assistant/.env (preserving assistant's own keys)
  if (existsSync(args.envFile)) {
    const vars = parseEnvFile(args.envFile);
    const managedKeys = ["AWS_REGION", "AWS_BEARER_TOKEN_BEDROCK", "AGENTMAIL_API_KEY"];
    const payload: Record<string, string> = {};
    for (const k of managedKeys) {
      if (vars[k]) payload[k] = vars[k];
    }

    const modelOverrides: Record<string, string> = {};
    for (const k of ["AGENTVM_MODEL_ERGO", "AGENTVM_MODEL_NOVA", "AGENTVM_MODEL_SONNET"]) {
      if (vars[k]) modelOverrides[k] = vars[k];
    }

    if (args.dryRun) {
      console.log(`[dry-run] merge keys [${Object.keys(payload).join(", ")}] into ${args.name}:~/assistant/.env`);
    } else if (Object.keys(payload).length > 0) {
      const mergeScript = `
const fs = require("fs");
const envPath = process.env.HOME + "/assistant/.env";
const updates = JSON.parse(fs.readFileSync(0, "utf8"));
const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8").split(/\\r?\\n/) : [];
const seen = new Set();
const out = [];
for (const line of existing) {
  const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=/);
  if (m && Object.prototype.hasOwnProperty.call(updates, m[1])) {
    out.push(m[1] + "=" + updates[m[1]]);
    seen.add(m[1]);
  } else if (line !== "" || out.length > 0) {
    out.push(line);
  }
}
for (const [k, v] of Object.entries(updates)) {
  if (!seen.has(k)) out.push(k + "=" + v);
}
fs.writeFileSync(envPath, out.join("\\n").replace(/\\n+$/, "") + "\\n", { mode: 0o600 });
fs.chmodSync(envPath, 0o600);
`;
      const ip = run([agentvmCli, "ip"], { env: vmEnv }).stdout.trim();
      const mergeB64 = Buffer.from(mergeScript, "utf8").toString("base64");
      const injectProc = Bun.spawnSync(
        [
          "ssh",
          "-o",
          "StrictHostKeyChecking=accept-new",
          "-o",
          `UserKnownHostsFile=${knownHostsPath}`,
          "-o",
          "LogLevel=ERROR",
          "-o",
          "BatchMode=yes",
          "-i",
          sshKey,
          `${args.user}@${ip}`,
          `node -e "eval(Buffer.from('${mergeB64}','base64').toString('utf8'))"`,
        ],
        { stdin: new TextEncoder().encode(JSON.stringify(payload)), stdout: "pipe", stderr: "pipe" },
      );
      if (injectProc.exitCode !== 0) {
        throw new Error(`Failed injecting .env into VM: ${injectProc.stderr.toString()}`);
      }

      if (Object.keys(modelOverrides).length > 0) {
        const updateModelsScript = `
const fs = require("fs");
const ov = JSON.parse(fs.readFileSync(0, "utf8"));
const replacements = [
  ["global.amazon.ergo-1.0", ov.AGENTVM_MODEL_ERGO],
  ["global.amazon.nova-2-lite-v1:0", ov.AGENTVM_MODEL_NOVA],
  ["global.anthropic.claude-sonnet-4-6", ov.AGENTVM_MODEL_SONNET],
].filter(([, to]) => Boolean(to));
for (const p of [
  process.env.HOME + "/.pi/agent/settings.json",
  process.env.HOME + "/.pi/agent/models.json",
  process.env.HOME + "/.t3/userdata/settings.json",
]) {
  if (!fs.existsSync(p)) continue;
  let txt = fs.readFileSync(p, "utf8");
  for (const [from, to] of replacements) {
    if (from !== to) txt = txt.split(from).join(to);
  }
  fs.writeFileSync(p, txt, "utf8");
}
`;
        const updateB64 = Buffer.from(updateModelsScript, "utf8").toString("base64");
        run(
          [
            "ssh",
            "-o",
            "StrictHostKeyChecking=accept-new",
            "-o",
            `UserKnownHostsFile=${knownHostsPath}`,
            "-o",
            "LogLevel=ERROR",
            "-o",
            "BatchMode=yes",
            "-i",
            sshKey,
            `${args.user}@${ip}`,
            `node -e "eval(Buffer.from('${updateB64}','base64').toString('utf8'))"`,
          ],
          { stdin: JSON.stringify(modelOverrides) },
        );
      }

      run(
        [
          agentvmCli,
          "ssh",
          'cd ~/assistant && git add .env && (git diff --cached --quiet || git commit -m "chore: update managed VM credentials") && systemctl --user restart t3code.service',
        ],
        { env: vmEnv },
      );
      console.log(`Injected [${Object.keys(payload).join(", ")}] into ${args.name}:~/assistant/.env and restarted t3code.service`);
    }
  } else {
    console.log(`note    ${args.envFile} not found — skipped credential injection (run aws-setup.ts first)`);
  }

  // 6. Start/reload Mac LM Studio proxy (unless skipped) + SSH tunnel, link into Mac T3 Code,
  //    then register the background relink launchd job so it never races with foreground linking.
  if (!args.skipLmstudio) {
    const lmProxyLoaded = run(["launchctl", "print", `gui/${UID}/com.stefan.agentvm-lmstudio-proxy`], { allowFail: true }).ok;
    if (lmProxyPlistChanged || !lmProxyLoaded) {
      reloadLaunchAgent("com.stefan.agentvm-lmstudio-proxy", args.dryRun);
    }
  }

  const tunnelLoaded = run(["launchctl", "print", `gui/${UID}/${tunnelLabel}`], { allowFail: true }).ok;
  const forwardUp = () => run(["curl", "-fsS", "-m", "2", `http://127.0.0.1:${args.t3Port}/`], { allowFail: true }).ok;
  const reverseUp = () =>
    run([agentvmCli, "ssh", "curl -fsS -m 2 http://127.0.0.1:11234/health >/dev/null"], { allowFail: true, env: vmEnv }).ok;
  const reverseTunnelUp = args.skipLmstudio || args.dryRun || reverseUp();
  const forwardTunnelUp = args.dryRun || forwardUp();

  if (tunnelPlistChanged || !tunnelLoaded || vmPlistChanged || !reverseTunnelUp || !forwardTunnelUp) {
    reloadLaunchAgent(tunnelLabel, args.dryRun);
    if (!args.dryRun) {
      for (let i = 0; i < 15; i++) {
        if (forwardUp() && (args.skipLmstudio || reverseUp())) break;
        await Bun.sleep(1000);
      }
      if (!args.skipLmstudio) {
        run([agentvmCli, "ssh", "agentvm-sync-pi-models && systemctl --user restart t3code.service"], {
          allowFail: true,
          env: vmEnv,
        });
      }
    }
  } else if (!args.dryRun && !args.skipLmstudio) {
    run([agentvmCli, "ssh", "agentvm-sync-pi-models --reload-t3"], { allowFail: true, env: vmEnv });
  }

  if (!args.skipLink) {
    if (args.dryRun) {
      console.log("[dry-run] run relink-t3.sh");
    } else {
      const relink = Bun.spawnSync([path.join(VM_DRIVER_DIR, "relink-t3.sh")], {
        stdout: "inherit",
        stderr: "inherit",
        env: vmEnv,
      });
      if (relink.exitCode !== 0) {
        throw new Error(`relink-t3.sh failed (exit ${relink.exitCode})`);
      }
    }
  }

  if (!run(["which", "tailscale"], { allowFail: true }).ok) {
    console.log(`note    tailscale not found — skipped tailnet route for other devices (${args.name} serve)`);
  } else if (args.dryRun) {
    console.log(`[dry-run] ${args.name} serve`);
  } else {
    console.log(`ok      tailnet ${run([agentvmCli, "serve"], { env: vmEnv }).stdout.trim()} (pair a phone: ${args.name} pair)`);
  }

  const relinkLoaded = run(["launchctl", "print", `gui/${UID}/${relinkLabel}`], { allowFail: true }).ok;
  if (relinkPlistChanged || !relinkLoaded) {
    reloadLaunchAgent(relinkLabel, args.dryRun, { kickstart: false });
  }

  console.log(`\nvm-driver setup complete for ${args.name}!`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
