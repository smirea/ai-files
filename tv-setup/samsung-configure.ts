#!/usr/bin/env bun
import { readFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

const HELP = `Configure a freshly rooted Samsung Tizen TV via Vetro's LAN API (no iPad or dashboard clicking).

Applies the verified reversible profile:
  - SDB network relay (:26201)
  - Quick wins: firmware update lock, background app delivery off, remote support off,
    telemetry off, Multi View off, Ambient off, hide remote key guides, quickboot on
    (keeps AirPlay on unless --disable-airplay)
  - Full 33-domain ad/ACR/telemetry/OTN DNS blocklist
  - Vetro Launcher enabled with closeIdleHome (also disables Start with Smart Hub Home)
  - Reversible Disable (never Uninstall, no Shards) for tracking, voice assistants,
    Samsung bloat, preloaded streaming apps, browser, and junk apps
  - Ensures Anynet+ HDMI-CEC ON, Smart Hub auto-start OFF, Samsung Screen Saver OFF,
    and HDMI input auto-detection (qdinfo-daemon) stopped and runtime-masked
  - Installs & enables the local Vetro plugin tv-power-guard (re-applies auto-detection
    and screensaver guards on boot; powers off after 90s HDMI 1 no-signal or 30m idle
    outside Google TV)
  - Optional --fix-hdmi1-label: replaces misdetected HDMI 1 (e.g. Roku) with Google TV / Chromecast

Usage:
  ./samsung-configure.ts --tv-ip <ip> (--vetro-token <token> | --pair) [options]

Options:
  --tv-ip <ip>           Samsung TV LAN IP (default: $SAMSUNG_TV_IP)
  --vetro-port <port>    Vetro HTTP port (default: $SAMSUNG_TV_VETRO_PORT or 8099)
  --vetro-token <token>  Vetro Bearer token (default: $SAMSUNG_TV_VETRO_TOKEN)
  --pair                 Request a 6-digit pairing code on TV (/auth/pair), prompt for it,
                         and print the minted token before applying configuration
  --pair-only            Pair and print the Vetro token, then exit without changing settings
  --disable-airplay      Also disable AirPlay receiver (default: keep AirPlay enabled)
  --skip-launcher        Do not enable Vetro Launcher
  --skip-debloat         Skip app disabling (still applies update lock, privacy, DNS, SDB relay)
  --skip-power-guard     Do not install/enable the tv-power-guard Vetro plugin
  --fix-hdmi1-label      Set HDMI 1 to "Google TV" (Chromecast icon, EditState=1) and clear MBR
  --dry-run              Print the exact API calls that would run without contacting the TV
  -h, --help             Show this help
`;

const WINS = [
  "firmware",
  "delivery",
  "remotesupport",
  "telemetry",
  "multiscreen",
  "ambient",
  "keyguides",
  "quickboot",
] as const;

const DNS_BLOCKLIST = [
  "rtb-config.samsungads.com",
  "tvp-ads-log.samsungads.com",
  "tvp-interactive-ad.samsungads.com",
  "rtb-config-canary.samsungads.com",
  "dc.di.atlas.samsung.com",
  "regi.di.atlas.samsung.com",
  "regi.bigdata.samsung.com",
  "lcprd1.samsungcloudsolution.net",
  "fc.samsungcloud.tv",
  "www.samsungrm.net",
  "devicelog.samsungcloudsolution.net",
  "osb.samsungqbe.com",
  "rm.samsungqbe.com",
  "scs.samsungqbe.com",
  "samsungads.com",
  "config.samsungads.com",
  "ads.samsung.com",
  "samsungacr.com",
  "log-config.samsungacr.com",
  "log-ingestion.samsungacr.com",
  "acr0.samsungcloudsolution.com",
  "acr-au-prd.samsungcloud.tv",
  "acr-br-prd.samsungcloud.tv",
  "acr-ca-prd.samsungcloud.tv",
  "acr-eu-prd.samsungcloud.tv",
  "acr-in-prd.samsungcloud.tv",
  "acr-kr-prd.samsungcloud.tv",
  "acr-mx-prd.samsungcloud.tv",
  "acr-nz-prd.samsungcloud.tv",
  "acr-us-prd.samsungcloud.tv",
  "otn2.samsungcloudcdn.com",
  "qoe.samsungcloud.tv",
  "gpm.samsungqbe.com",
];

// Never include "samsung-home" here; keep Vetro's closeIdleHome so Apps / 12345 stays reachable.
const QUICK_GROUPS_OFF = [
  "tracking-all",
  "voice-all",
  "tvplus",
  "vision-ai",
  "gaming-hub",
  "smartthings",
  "smartthings-find",
  "sound-sensor",
  "app-netflix",
  "app-primevideo",
  "app-youtube",
  "app-appletv",
  "app-browser",
  "app-disney",
  "app-spotify",
  "app-xbox",
  "app-geforce",
  "app-luna",
  "app-health",
];

const EXTRA_DISABLE_APPS = [
  "org.tizen.next-browser",
  "org.tizen.art-app",
  "com.samsung.tv.ambientfte",
  "30IKH0OX8U.TestBGService",
  "30IKH0OX8U.cwservice",
  "30IKH0OX8U.tilesservice",
  "PvWgqxV3Xa.YouTubeTV",
  "LBUAQX1exg.Hulu",
  "ZmmGjO6VKO.slingtv",
  "ZmmGjO6VKO.slingtvBgservice",
  "org.tizen.primevideo-dummy",
  "org.tizen.primevideo_companionapp",
  "HupEmjIB4I.Glance",
  "LImG0QPABV.QXHMarketplace",
  "LImG0QPABV.service",
  "yL49PNFmjW.PromotionApp",
  "jAfAs7yVDX.TheSix",
  "4VlIBiGWKj.samsungshell",
  "9TYrsHWbaB.klyq",
  "9TYrsHWbaB.ContinueWatchingService",
  "3KA0pm7a7V.TubiTV",
  "3KA0pm7a7V.preview",
  "gzcc4LRFBF.Peacock",
  "RBElmUtjfo.PerplexityAI",
  "com.samsung.tv.health-mde-workout-tracker",
  "com.samsung.tv.gamepadguide",
  "HEPsqFNie0.tvplusstandalone",
  "2026ePop01.SmartTV",
];

function fail(message: string, showHelp = false): never {
  console.error(`Error: ${message}`);
  if (showHelp) console.error(`\n${HELP}`);
  process.exit(1);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function mergeHdmi1SourceList(rawOutput: string): string {
  const afterPrefix = rawOutput.includes("= String:")
    ? rawOutput.slice(rawOutput.indexOf("= String:") + "= String:".length)
    : rawOutput;
  const match = afterPrefix.match(/\[[\s\S]*\]/);
  let entries: Array<Record<string, unknown>> = [];
  if (match) {
    try {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed)) entries = parsed;
    } catch {}
  }
  const hdmi1 = {
    DetectedName: "Chromecast",
    DeviceType: 53,
    EditName: "Google TV",
    EditState: 1,
    MbrActivityIndex: -2,
    OrginalDeviceType: 53,
    SettingMethod: 0,
    SourceType: 13,
  };
  const rest = entries.filter((item) => item?.SourceType !== 13);
  return JSON.stringify([hdmi1, ...rest]);
}

async function vetroFetch(base: string, token: string | null, method: "GET" | "POST", endpoint: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${base}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: res.status, ok: res.ok, data, text };
}

async function pairVetro(base: string): Promise<string> {
  const req = await vetroFetch(base, null, "POST", "/auth/pair", { name: "tv-setup" });
  if (!req.ok || !req.data?.id) {
    fail(`Vetro /auth/pair failed (${req.status}): ${req.text}`);
  }
  const id = String(req.data.id);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const code = (await rl.question("Enter the 6-digit Vetro pairing code shown on the TV: ")).trim();
  rl.close();
  if (!/^\d{6}$/.test(code)) {
    fail(`Expected a 6-digit numeric code, got "${code}".`);
  }
  const conf = await vetroFetch(base, null, "POST", "/auth/confirm", { id, code });
  if (!conf.ok || !conf.data?.token) {
    fail(`Vetro /auth/confirm failed (${conf.status}): ${conf.text}`);
  }
  const token = String(conf.data.token);
  console.log(`Paired! Save this in ~/code/scripts via env-manager:\n  SAMSUNG_TV_VETRO_TOKEN=${token}`);
  return token;
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      args: Bun.argv.slice(2),
      options: {
        "tv-ip": { type: "string" },
        "vetro-port": { type: "string" },
        "vetro-token": { type: "string" },
        pair: { type: "boolean", default: false },
        "pair-only": { type: "boolean", default: false },
        "disable-airplay": { type: "boolean", default: false },
        "skip-launcher": { type: "boolean", default: false },
        "skip-debloat": { type: "boolean", default: false },
        "skip-power-guard": { type: "boolean", default: false },
        "fix-hdmi1-label": { type: "boolean", default: false },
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
  let token = (flags["vetro-token"] || process.env.SAMSUNG_TV_VETRO_TOKEN || "").trim();

  if (!tvIp) {
    fail("Missing Samsung TV IP. Pass --tv-ip <ip> or set SAMSUNG_TV_IP.", true);
  }
  if (!/^\d+$/.test(vetroPort)) {
    fail(`Invalid --vetro-port "${vetroPort}". Expected an integer port.`, true);
  }
  const doPair = flags.pair || flags["pair-only"];
  if (!doPair && !token) {
    fail("Missing Vetro token. Pass --vetro-token <token>, set SAMSUNG_TV_VETRO_TOKEN, or pass --pair.", true);
  }

  const base = `http://${tvIp}:${vetroPort}`;
  const winsToApply: string[] = [...WINS, ...(flags["disable-airplay"] ? ["airplay"] : [])];

  if (flags["dry-run"]) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          base,
          pair: doPair,
          pairOnly: flags["pair-only"],
          sdbAccess: true,
          wins: winsToApply,
          dnsDomains: DNS_BLOCKLIST.length,
          launcher: !flags["skip-launcher"],
          quickGroupsOff: flags["skip-debloat"] ? [] : QUICK_GROUPS_OFF,
          extraDisableApps: flags["skip-debloat"] ? [] : EXTRA_DISABLE_APPS.length,
          powerGuardPlugin: !flags["skip-power-guard"],
          fixHdmi1Label: flags["fix-hdmi1-label"],
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }

  if (doPair) {
    token = await pairVetro(base);
    if (flags["pair-only"]) process.exit(0);
  }

  const statusRes = await vetroFetch(base, token, "GET", "/status");
  if (!statusRes.ok) {
    fail(`Cannot reach Vetro at ${base}/status (${statusRes.status}): ${statusRes.text}`);
  }
  console.log(`Connected to Vetro on ${base}.`);

  const sdbRes = await vetroFetch(base, token, "POST", "/sdb-access", { enabled: true });
  console.log(`SDB network relay (:26201): ${sdbRes.ok ? "ON" : `ERR ${sdbRes.status} ${sdbRes.text}`}`);

  for (const id of winsToApply) {
    const res = await vetroFetch(base, token, "POST", "/wins", { id, on: true });
    console.log(`Win ${id.padEnd(14)} -> ${res.ok ? String(res.data?.status ?? "ok") : `ERR ${res.status} ${res.text}`}`);
  }

  const dnsRes = await vetroFetch(base, token, "POST", "/dns", {
    action: "apply",
    enabled: true,
    domains: DNS_BLOCKLIST,
  });
  console.log(`DNS blocklist (${DNS_BLOCKLIST.length} domains) -> ${dnsRes.ok ? `applied=${dnsRes.data?.applied}` : `ERR ${dnsRes.status}`}`);

  if (!flags["skip-launcher"]) {
    const dockRes = await vetroFetch(base, token, "POST", "/dock", { action: "enable" });
    console.log(`Vetro Launcher -> ${dockRes.ok ? "enabled" : `ERR ${dockRes.status} ${dockRes.text}`}`);
    await vetroFetch(base, token, "POST", "/dock", { action: "closeIdleHome", on: true });
  }

  if (!flags["skip-debloat"]) {
    let quickOk = 0;
    for (const id of QUICK_GROUPS_OFF) {
      const res = await vetroFetch(base, token, "POST", "/quick", { id, off: true });
      if (res.ok) quickOk++;
      else console.log(`Quick ${id} skipped/err (${res.status}): ${res.data?.error ?? res.text}`);
    }
    console.log(`Quick groups disabled: ${quickOk}/${QUICK_GROUPS_OFF.length}`);

    let appChanged = 0;
    let appAlready = 0;
    for (const appId of EXTRA_DISABLE_APPS) {
      const res = await vetroFetch(base, token, "POST", "/debloat", { action: "disable", appIds: [appId] });
      if (res.ok && res.data?.ok) {
        if (res.data.changed) appChanged++;
        else appAlready++;
      }
    }
    console.log(`Extra apps disabled: ${appChanged} newly disabled, ${appAlready} already disabled`);
  }

  // Ensure Smart Hub doesn't auto-start, HDMI-CEC stays ON, Samsung screensaver stays OFF,
  // and Samsung input auto-detection (qdinfo-daemon) is disabled and masked.
  await vetroFetch(base, token, "POST", "/exec", {
    cmd: [
      "buxton2ctl set-int32 system db/menu/smart_hub/ontvsetting/auto_start 0 2>/dev/null || true",
      "buxton2ctl set-int32 system db/menu/system/hdmicec/on_off 1 2>/dev/null || true",
      "buxton2ctl set-int32 system db/menu/system/auto_protection_time 0 2>/dev/null || true",
      "buxton2ctl set-int32 system db/menu/system/auto_protection_time_aot 0 2>/dev/null || true",
      "buxton2ctl set-string system db/device-detector-service/autodetection_state 0 2>/dev/null || true",
      "buxton2ctl set-int32 system db/eden/source/auto_detection_wizard_support 0 2>/dev/null || true",
      "buxton2ctl set-int32 memory memory/device-detector-service/hp_auto_detect_support 0 2>/dev/null || true",
      "buxton2ctl set-int32 memory memory/device-detector-service/mvpd_auto_detect_support 0 2>/dev/null || true",
      "systemctl mask --runtime org.tizen.device-detector-service.service 2>/dev/null || true",
      "systemctl stop --no-block org.tizen.device-detector-service.service 2>/dev/null || true",
      "winfo -scrsaver disable 2>/dev/null || true",
      "for a in org.tizen.netflix-app org.tizen.primevideo com.samsung.tv.aria-video org.tizen.next-browser com.samsung.tv.multiscreen org.tizen.art-app; do app_launcher -t $a >/dev/null 2>&1 || true; done",
    ].join("; "),
  });

  if (!flags["skip-power-guard"]) {
    const pluginDir = path.join(import.meta.dir, "vetro-plugins", "tv-power-guard");
    const manifest = JSON.parse(readFileSync(path.join(pluginDir, "manifest.json"), "utf8"));
    const indexJs = readFileSync(path.join(pluginDir, "index.js"), "utf8");
    await vetroFetch(base, token, "POST", "/plugins/developer", { on: true });
    await vetroFetch(base, token, "POST", "/plugins/tv-power-guard/disable");
    const instRes = await vetroFetch(base, token, "POST", "/plugins/install", {
      format: "vetro-plugin",
      version: 1,
      manifest,
      files: { "index.js": indexJs },
    });
    const enRes = instRes.ok
      ? await vetroFetch(base, token, "POST", "/plugins/tv-power-guard/enable")
      : instRes;
    console.log(
      `Vetro plugin tv-power-guard -> ${enRes.ok ? "enabled" : `ERR ${enRes.status} ${enRes.text}`}`,
    );
  }

  if (flags["fix-hdmi1-label"]) {
    const cur = await vetroFetch(base, token, "POST", "/exec", {
      cmd: "buxton2ctl get system db/source-list/source-name 2>/dev/null || true",
    });
    const newSources = mergeHdmi1SourceList(String(cur.data?.output ?? ""));
    const emptyMbr = '{"activity":[],"activityindex":-1,"device":[],"version":"MBR2021"}';
    const fixCmd = [
      `buxton2ctl set-string system db/mbr-daemon/mbr-activity ${shellQuote(emptyMbr)}`,
      "buxton2ctl set-int32 system db/mbr/activityindex -1",
      `buxton2ctl set-string system db/source-list/source-name ${shellQuote(newSources)}`,
      "buxton2ctl set-string system db/source-service/detection_state_HDMI1 detected",
      "buxton2ctl set-string system db/source-service/detection_state_HDMI2 no_need",
      "buxton2ctl set-string system db/source-service/detection_state_HDMI4 no_need",
      "systemctl restart org.tizen.mbr-daemon.service",
      "sleep 0.8",
      "systemctl restart source-service.service",
      "sleep 1.2",
      "pkill -f csfs.dll 2>/dev/null || true",
    ].join("; ");
    const fixRes = await vetroFetch(base, token, "POST", "/exec", { cmd: fixCmd });
    console.log(`HDMI 1 label fixed -> ${fixRes.ok ? "Google TV (Chromecast icon, EditState=1)" : `ERR ${fixRes.status}`}`);
  }

  const mon = await vetroFetch(base, token, "GET", "/monitor?scope=summary");
  const mem = mon.data?.memory as { availableBytes?: number; freeBytes?: number } | undefined;
  if (mem?.availableBytes) {
    console.log(
      `TV RAM available: ${Math.round(mem.availableBytes / 1_048_576)} MB (free: ${Math.round((mem.freeBytes ?? 0) / 1_048_576)} MB)`,
    );
  }
}

if (import.meta.main) {
  await main();
}
