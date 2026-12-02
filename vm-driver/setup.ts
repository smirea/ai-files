#!/usr/bin/env bun
/**
 * Idempotent end-to-end setup for the isolated agentvm workstation from macOS:
 *  1. Verifies Tart & softnet (including SUID bit on softnet so launchd can run --net-softnet).
 *  2. Links ~/bin/agentvm -> vm-driver/agentvm and installs Mac launchd services
 *     (agentvm under --net-softnet, SSH localhost tunnel :13773, daily T3 auto-relink).
 *  3. Pushes templates + provision-vm.sh into agentvm and provisions tools, Pi,
 *     T3 Code (Pi-only), and the ~/assistant local-only git workspace.
 *  4. Merges VM credentials from --env-file (default ~/.config/vm-driver/vm.env) into
 *     ~/assistant/.env inside the VM (preserving any keys the assistant created itself)
 *     and commits them to the VM's local git history.
 *  5. Links agentvm into this Mac's T3 Code over http://127.0.0.1:13773.
 *  6. Publishes that tunnel tailnet-only via Tailscale Serve (:8443) so phones can pair (`agentvm pair`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, lstatSync, readlinkSync, unlinkSync, symlinkSync, statSync } from "node:fs";
import path from "node:path";
import os from "node:os";

interface Args {
  envFile: string;
  skipRestart: boolean;
  skipProvision: boolean;
  skipLink: boolean;
  dryRun: boolean;
}

const REPO_DIR = path.resolve(import.meta.dir, "..");
const VM_DRIVER_DIR = import.meta.dir;
const HOME = os.homedir();
const UID = process.getuid?.() ?? 501;

function usage(): string {
  return `usage: setup.ts [options]

Options:
  --env-file <path>    Local secrets file to push into VM's ~/assistant/.env
                       (default: ~/.config/vm-driver/vm.env; never committed to ai-files)
  --skip-restart       Do not restart the Tart VM launchd job when updating the plist
  --skip-provision     Skip running provision-vm.sh inside the VM
  --skip-link          Skip linking agentvm to this Mac's T3 Code
  --dry-run            Show planned steps without making changes
  -h, --help           Show this help`;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    envFile: path.join(HOME, ".config", "vm-driver", "vm.env"),
    skipRestart: false,
    skipProvision: false,
    skipLink: false,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      console.log(usage());
      process.exit(0);
    } else if (a === "--env-file") {
      const v = argv[++i];
      if (!v) throw new Error(`Missing value for --env-file\n\n${usage()}`);
      args.envFile = v;
    } else if (a === "--skip-restart") args.skipRestart = true;
    else if (a === "--skip-provision") args.skipProvision = true;
    else if (a === "--skip-link") args.skipLink = true;
    else if (a === "--dry-run") args.dryRun = true;
    else throw new Error(`Unknown option: ${a}\n\n${usage()}`);
  }
  return args;
}

function run(cmd: string[], opts: { allowFail?: boolean; stdin?: string } = {}) {
  const proc = Bun.spawnSync(cmd, {
    stdout: "pipe",
    stderr: "pipe",
    stdin: opts.stdin !== undefined ? new TextEncoder().encode(opts.stdin) : undefined,
  });
  const stdout = proc.stdout.toString();
  const stderr = proc.stderr.toString();
  if (proc.exitCode !== 0 && !opts.allowFail) {
    throw new Error(`${cmd.join(" ")} failed (exit ${proc.exitCode}):\n${stderr || stdout}`);
  }
  return { ok: proc.exitCode === 0, stdout, stderr };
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

function renderTemplate(tmplPath: string): string {
  return readFileSync(tmplPath, "utf8")
    .replaceAll("__HOME__", HOME)
    .replaceAll("__REPO__", REPO_DIR);
}

function installPlist(tmplName: string, label: string, dryRun: boolean): boolean {
  const src = path.join(VM_DRIVER_DIR, "templates", tmplName);
  const dst = path.join(HOME, "Library", "LaunchAgents", `${label}.plist`);
  const content = renderTemplate(src);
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
  run(["launchctl", "bootstrap", `gui/${UID}`, plist]);
  if (opts.kickstart !== false) {
    run(["launchctl", "kickstart", "-k", `gui/${UID}/${label}`], { allowFail: true });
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

async function waitForVmSsh(agentvmCli: string) {
  for (let i = 0; i < 45; i++) {
    const res = run([agentvmCli, "ssh", "true"], { allowFail: true });
    if (res.ok) return;
    await Bun.sleep(2000);
  }
  throw new Error("Timed out waiting for SSH on agentvm. Check ~/Library/Logs/agentvm.log");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const agentvmCli = path.join(VM_DRIVER_DIR, "agentvm");

  // 1. Check prerequisites
  for (const bin of ["tart", "t3", "ssh", "scp", "jq"]) {
    if (!run(["which", bin], { allowFail: true }).ok) {
      throw new Error(`Missing required Mac binary on PATH: ${bin}`);
    }
  }
  const softnet = checkSoftnet();
  if (!softnet.suidOk) {
    throw new Error(
      `softnet needs root ownership and SUID bit so launchd can run --net-softnet without a password:\n` +
        `  sudo chown root "${softnet.binary}" && sudo chmod +s "${softnet.binary}"`,
    );
  }
  console.log(`ok      softnet SUID (${softnet.binary})`);

  // 2. Link ~/bin/agentvm
  const binLink = path.join(HOME, "bin", "agentvm");
  if (args.dryRun) {
    console.log(`[dry-run] link ${binLink} -> ${agentvmCli}`);
  } else {
    mkdirSync(path.dirname(binLink), { recursive: true });
    let needLink = true;
    try {
      const st = lstatSync(binLink);
      if (st.isSymbolicLink() && readlinkSync(binLink) === agentvmCli) {
        needLink = false;
      } else {
        unlinkSync(binLink);
      }
    } catch {}
    if (needLink) {
      symlinkSync(agentvmCli, binLink);
      console.log(`linked  ${binLink} -> ${agentvmCli}`);
    } else {
      console.log(`ok      ${binLink}`);
    }
  }

  // 3. Install Mac launchd plists
  const vmPlistChanged = installPlist("com.stefan.agentvm.plist.tmpl", "com.stefan.agentvm", args.dryRun);
  const lmProxyPlistChanged = installPlist(
    "com.stefan.agentvm-lmstudio-proxy.plist.tmpl",
    "com.stefan.agentvm-lmstudio-proxy",
    args.dryRun,
  );
  const tunnelPlistChanged = installPlist("com.stefan.agentvm-tunnel.plist.tmpl", "com.stefan.agentvm-tunnel", args.dryRun);
  const relinkPlistChanged = installPlist("com.stefan.agentvm-relink.plist.tmpl", "com.stefan.agentvm-relink", args.dryRun);

  if (vmPlistChanged && !args.skipRestart) {
    if (args.dryRun) {
      console.log("[dry-run] power off VM and reload com.stefan.agentvm with --net-softnet");
    } else {
      console.log("Restarting agentvm to apply updated Tart launchd flags (--net-softnet)...");
      run([agentvmCli, "ssh", "sudo systemctl poweroff"], { allowFail: true });
      for (let i = 0; i < 20; i++) {
        const list = run(["tart", "list", "--source", "local"]).stdout;
        if (list.includes("agentvm") && list.includes("stopped")) break;
        await Bun.sleep(1500);
      }
      reloadLaunchAgent("com.stefan.agentvm", false);
      await waitForVmSsh(agentvmCli);
    }
  } else if (!args.dryRun) {
    // Ensure VM is running
    const running = run(["tart", "list", "--source", "local"]).stdout.match(/agentvm\s+.*running/);
    if (!running) {
      reloadLaunchAgent("com.stefan.agentvm", false);
      await waitForVmSsh(agentvmCli);
    }
  }

  // 4. Provision VM over SSH
  if (!args.skipProvision) {
    if (args.dryRun) {
      console.log("[dry-run] sync templates + provision-vm.sh into agentvm and run provisioner");
    } else {
      console.log("Staging templates & provision-vm.sh into agentvm...");
      const tar = Bun.spawnSync(["tar", "-czf", "-", "-C", VM_DRIVER_DIR, "provision-vm.sh", "templates"], {
        env: { ...process.env, COPYFILE_DISABLE: "1" },
        stdout: "pipe",
        stderr: "pipe",
      });
      if (tar.exitCode !== 0) throw new Error(`tar failed: ${tar.stderr.toString()}`);

      const ip = run([agentvmCli, "ip"]).stdout.trim();
      const key = [
        process.env.AGENTVM_KEY,
        path.join(HOME, ".ssh", "id_rsa_ai"),
        path.join(HOME, ".ssh", "id_ed25519"),
        path.join(HOME, ".ssh", "id_rsa"),
      ].find((k) => k && existsSync(k));
      if (!key) throw new Error("No readable SSH key found for agentvm");

      const stageProc = Bun.spawnSync(
        [
          "ssh",
          "-o",
          "StrictHostKeyChecking=accept-new",
          "-o",
          `UserKnownHostsFile=${path.join(HOME, ".ssh", "known_hosts_agentvm")}`,
          "-o",
          "LogLevel=ERROR",
          "-o",
          "BatchMode=yes",
          "-i",
          key,
          `admin@${ip}`,
          "rm -rf /tmp/vm-driver-stage && mkdir -p /tmp/vm-driver-stage && tar -xzf - -C /tmp/vm-driver-stage",
        ],
        { stdin: tar.stdout, stdout: "pipe", stderr: "pipe" },
      );
      if (stageProc.exitCode !== 0) {
        throw new Error(`Failed staging files to VM: ${stageProc.stderr.toString()}`);
      }

      const prov = Bun.spawnSync([agentvmCli, "ssh", "bash /tmp/vm-driver-stage/provision-vm.sh /tmp/vm-driver-stage && rm -rf /tmp/vm-driver-stage"], {
        stdout: "inherit",
        stderr: "inherit",
      });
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

    // Also update model IDs in OpenCode & T3 configs inside VM if aws-setup discovered custom profile IDs
    const modelOverrides: Record<string, string> = {};
    for (const k of ["AGENTVM_MODEL_ERGO", "AGENTVM_MODEL_NOVA", "AGENTVM_MODEL_SONNET"]) {
      if (vars[k]) modelOverrides[k] = vars[k];
    }

    if (args.dryRun) {
      console.log(`[dry-run] merge keys [${Object.keys(payload).join(", ")}] into agentvm:~/assistant/.env`);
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
      const ip = run([agentvmCli, "ip"]).stdout.trim();
      const key = [
        process.env.AGENTVM_KEY,
        path.join(HOME, ".ssh", "id_rsa_ai"),
        path.join(HOME, ".ssh", "id_ed25519"),
        path.join(HOME, ".ssh", "id_rsa"),
      ].find((k) => k && existsSync(k))!;

      const mergeB64 = Buffer.from(mergeScript, "utf8").toString("base64");
      const injectProc = Bun.spawnSync(
        [
          "ssh",
          "-o",
          "StrictHostKeyChecking=accept-new",
          "-o",
          `UserKnownHostsFile=${path.join(HOME, ".ssh", "known_hosts_agentvm")}`,
          "-o",
          "LogLevel=ERROR",
          "-o",
          "BatchMode=yes",
          "-i",
          key,
          `admin@${ip}`,
          `node -e "eval(Buffer.from('${mergeB64}','base64').toString('utf8'))"`,
        ],
        { stdin: new TextEncoder().encode(JSON.stringify(payload)), stdout: "pipe", stderr: "pipe" },
      );
      if (injectProc.exitCode !== 0) {
        throw new Error(`Failed injecting .env into VM: ${injectProc.stderr.toString()}`);
      }

      // Sync discovered model IDs into Pi settings/models and T3 settings.json if present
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
            `UserKnownHostsFile=${path.join(HOME, ".ssh", "known_hosts_agentvm")}`,
            "-o",
            "LogLevel=ERROR",
            "-o",
            "BatchMode=yes",
            "-i",
            key,
            `admin@${ip}`,
            `node -e "eval(Buffer.from('${updateB64}','base64').toString('utf8'))"`,
          ],
          { stdin: JSON.stringify(modelOverrides) },
        );
      }

      // Commit .env into VM's local-only git history and reload t3code.service so env takes effect
      run([
        agentvmCli,
        "ssh",
        'cd ~/assistant && git add .env && (git diff --cached --quiet || git commit -m "chore: update managed VM credentials") && systemctl --user restart t3code.service',
      ]);
      console.log(`Injected [${Object.keys(payload).join(", ")}] into agentvm:~/assistant/.env and restarted t3code.service`);
    }
  } else {
    console.log(`note    ${args.envFile} not found — skipped credential injection (run aws-setup.ts first)`);
  }

  // 6. Start/reload Mac LM Studio proxy + SSH tunnel, link into Mac T3 Code (Linked Environment + Desktop UI),
  //    then register the background relink launchd job so it never races with foreground linking.
  const lmProxyLoaded = run(["launchctl", "print", `gui/${UID}/com.stefan.agentvm-lmstudio-proxy`], { allowFail: true }).ok;
  if (lmProxyPlistChanged || !lmProxyLoaded) {
    reloadLaunchAgent("com.stefan.agentvm-lmstudio-proxy", args.dryRun);
  }
  const tunnelLoaded = run(["launchctl", "print", `gui/${UID}/com.stefan.agentvm-tunnel`], { allowFail: true }).ok;
  const reverseTunnelUp =
    !args.dryRun &&
    run([agentvmCli, "ssh", "curl -fsS -m 2 http://127.0.0.1:11234/health >/dev/null"], { allowFail: true }).ok;
  if (tunnelPlistChanged || !tunnelLoaded || vmPlistChanged || (!args.dryRun && !reverseTunnelUp)) {
    reloadLaunchAgent("com.stefan.agentvm-tunnel", args.dryRun);
    if (!args.dryRun) {
      for (let i = 0; i < 10; i++) {
        if (run([agentvmCli, "ssh", "curl -fsS -m 2 http://127.0.0.1:11234/health >/dev/null"], { allowFail: true }).ok) {
          break;
        }
        await Bun.sleep(1000);
      }
      run([agentvmCli, "ssh", "agentvm-sync-pi-models && systemctl --user restart t3code.service"], { allowFail: true });
    }
  } else if (!args.dryRun) {
    run([agentvmCli, "ssh", "agentvm-sync-pi-models --reload-t3"], { allowFail: true });
  }

  if (!args.skipLink) {
    if (args.dryRun) {
      console.log("[dry-run] run relink-t3.sh");
    } else {
      const relink = Bun.spawnSync([path.join(VM_DRIVER_DIR, "relink-t3.sh")], {
        stdout: "inherit",
        stderr: "inherit",
      });
      if (relink.exitCode !== 0) {
        throw new Error(`relink-t3.sh failed (exit ${relink.exitCode})`);
      }
    }
  }

  if (!run(["which", "tailscale"], { allowFail: true }).ok) {
    console.log("note    tailscale not found — skipped tailnet route for other devices (agentvm serve)");
  } else if (args.dryRun) {
    console.log("[dry-run] agentvm serve");
  } else {
    console.log(`ok      tailnet ${run([agentvmCli, "serve"]).stdout.trim()} (pair a phone: agentvm pair)`);
  }

  const relinkLoaded = run(["launchctl", "print", `gui/${UID}/com.stefan.agentvm-relink`], { allowFail: true }).ok;
  if (relinkPlistChanged || !relinkLoaded) {
    reloadLaunchAgent("com.stefan.agentvm-relink", args.dryRun, { kickstart: false });
  }

  console.log("\nvm-driver setup complete!");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
