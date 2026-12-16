#!/usr/bin/env bun
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const HELP = `Apply a RAM-only Samsung Tizen firmware-update and telemetry pre-lock over SDB vddebugmenu root.

Run this BEFORE briefly unblocking a Samsung TV's internet for initial apps2samsung-cli
certificate verification. Everything lives in RAM (--runtime masks + /tmp bind-mount)
and clears automatically on reboot — re-block the TV on your router before rebooting.

Usage:
  ./samsung-prelock.ts --tv <tv-ip> --vetro-dir <path-to-vetro-repo> [options]

Options:
  --tv <ip>          Samsung TV LAN IP (default: $SAMSUNG_TV_IP)
  --host <ip>        This Mac's LAN IP for serving the shell payload (default: en0 IPv4)
  --vetro-dir <dir>  Path to cloned andrearicci93/vetro repo (needs rooting/service/{sdb,vddebugmenu}.js)
  --dry-run          Print the RAM-only shell payload without connecting to the TV
  -h, --help         Show this help
`;

const LOCK_SCRIPT = `#!/bin/sh
set +e
FW="swu-auto-upgrade.timer swu-auto-upgrade.path swu-auto-upgrade.service swu-verifier-tv.timer swu-verifier-tv.service swu-core-tv.service swu-service.service was-background-update.path was-background-update.service fw-update-service.path fw-update-service.service appbinary-manager.service vdsystem-update-manager.timer vdsystem-update-manager.service com.samsung.tv.preview-updater.service bootmode-system-update.service fw-update-init-download.service"
FW_STOP="swu-auto-upgrade.timer swu-auto-upgrade.path swu-auto-upgrade.service swu-verifier-tv.timer swu-verifier-tv.service swu-core-tv.service swu-service.service was-background-update.path was-background-update.service fw-update-service.path fw-update-service.service appbinary-manager.service vdsystem-update-manager.timer vdsystem-update-manager.service com.samsung.tv.preview-updater.service fw-update-init-download.service"
TEL="contents-recognition-service.service mirroring-recognition-manager.service contents-ui-detector-service.service kpi-logging.service emergency-log-transmitter.service devicetracker.service abnormal_user_behavior.service issue_report_agent.service media-analytics-service.service contents-cognition-service-manager.service screen-analysis-service-manager.service psid-checker.service"
TEL_STOP="$TEL canalysis-service.service pisa-service.service adagent-service.service data-service.service"

systemctl mask --runtime $FW $TEL >/dev/null 2>&1 || for u in $FW $TEL; do systemctl mask --runtime "$u" >/dev/null 2>&1; done
for u in $FW_STOP $TEL_STOP; do systemctl stop --no-block "$u" >/dev/null 2>&1; done
rm -f /mnt/systemrw/org.tizen.tv.swu/data/tv/STANDALONE 2>/dev/null

if ! grep -q "prelock-hosts" /proc/mounts 2>/dev/null; then
  cp /etc/hosts /tmp/prelock-hosts
  cat >> /tmp/prelock-hosts <<'EOF'
0.0.0.0 otn.samsungcloudcdn.com
0.0.0.0 otn2.samsungcloudcdn.com
0.0.0.0 otnprd8.samsungcloudcdn.com
0.0.0.0 otnprd9.samsungcloudcdn.com
0.0.0.0 otnprd10.samsungcloudcdn.com
0.0.0.0 otnprd11.samsungcloudcdn.com
0.0.0.0 qoe.samsungcloud.tv
0.0.0.0 lcprd1.samsungcloudsolution.net
0.0.0.0 fc.samsungcloud.tv
0.0.0.0 www.samsungrm.net
0.0.0.0 devicelog.samsungcloudsolution.net
0.0.0.0 samsungads.com
0.0.0.0 config.samsungads.com
0.0.0.0 ads.samsung.com
0.0.0.0 samsungacr.com
0.0.0.0 log-config.samsungacr.com
0.0.0.0 log-ingestion.samsungacr.com
0.0.0.0 acr0.samsungcloudsolution.com
0.0.0.0 acr-us-prd.samsungcloud.tv
0.0.0.0 gpm.samsungqbe.com
EOF
  mount --bind /tmp/prelock-hosts /etc/hosts
fi

sleep 1
echo "=== VERIFY_FW ==="
masked=0; total=0; active=0
for u in $FW; do
  ls=$(systemctl show -p LoadState --value "$u" 2>/dev/null)
  as=$(systemctl show -p ActiveState --value "$u" 2>/dev/null)
  if [ "$ls" != "not-found" ] && [ -n "$ls" ]; then
    total=$((total+1))
    [ "$ls" = "masked" ] && masked=$((masked+1))
    [ "$as" = "active" ] || [ "$as" = "activating" ] && active=$((active+1))
    echo "FW|$u|$ls|$as"
  fi
done
echo "FW_SUMMARY|masked=$masked/$total|active=$active"
echo "HOSTS_MOUNT|$(grep -c prelock-hosts /proc/mounts 2>/dev/null)"
echo "HOSTS_LINES|$(grep -c '^0\\.0\\.0\\.0 ' /etc/hosts 2>/dev/null)"
echo "STANDALONE_EXISTS|$([ -e /mnt/systemrw/org.tizen.tv.swu/data/tv/STANDALONE ] && echo yes || echo no)"
`;

function fail(message: string, showHelp = false): never {
  console.error(`Error: ${message}`);
  if (showHelp) console.error(`\n${HELP}`);
  process.exit(1);
}

function detectLanIp(): string | undefined {
  for (const iface of ["en0", "en1"]) {
    const addr = networkInterfaces()[iface]?.find((a) => a.family === "IPv4" && !a.internal)?.address;
    if (addr) return addr;
  }
  return undefined;
}

let parsed;
try {
  parsed = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      tv: { type: "string" },
      host: { type: "string" },
      "vetro-dir": { type: "string" },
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

if (flags["dry-run"]) {
  console.log(LOCK_SCRIPT);
  process.exit(0);
}

const tvIp = (flags.tv || process.env.SAMSUNG_TV_IP || "").trim();
if (!tvIp) {
  fail("Missing Samsung TV IP. Pass --tv <ip> or set SAMSUNG_TV_IP.", true);
}

const hostIp = (flags.host || detectLanIp() || "").trim();
if (!hostIp) {
  fail("Could not auto-detect Mac LAN IP on en0/en1. Pass --host <mac-lan-ip>.", true);
}

const vetroDir = (flags["vetro-dir"] || "").trim();
if (!vetroDir) {
  fail("Missing --vetro-dir. Clone https://github.com/andrearicci93/vetro and pass its path.", true);
}

const vetroSvc = path.resolve(vetroDir, "rooting", "service");
const sdbPath = path.join(vetroSvc, "sdb.js");
const vdPath = path.join(vetroSvc, "vddebugmenu.js");
if (!existsSync(sdbPath) || !existsSync(vdPath)) {
  fail(`Expected sdb.js and vddebugmenu.js in ${vetroSvc}. Check --vetro-dir points to a clone of andrearicci93/vetro.`);
}

const sdb = require(sdbPath);
const vd = require(vdPath);

const server = Bun.serve({
  hostname: hostIp,
  port: 0,
  fetch() {
    return new Response(LOCK_SCRIPT, { headers: { "Content-Type": "text/plain" } });
  },
});

const url = `${hostIp}:${server.port}`;
console.log(`Serving prelock payload on http://${url} for TV ${tvIp}...`);
const conn = await sdb.connect({ host: tvIp, timeout: 8000 });
try {
  const cmd = `curl -s ${url}|sh`;
  console.log(`Executing via vddebugmenu: ${cmd}`);
  const out: string = await vd.run(conn, cmd, { paced: false, timeout: 40000 });
  const match = out.match(/\nVB[0-9a-f]+\r?\n([\s\S]*?)\r?\nVE[0-9a-f]+/);
  console.log(match ? match[1] : out.slice(-1500));
} finally {
  sdb.close(conn);
  server.stop(true);
}
