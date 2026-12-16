#!/usr/bin/env bun
import { chmodSync, lstatSync, readFileSync, rmSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { parseArgs } from "node:util";
import type { ServerWebSocket } from "bun";

const HELP = `On-demand iPad/Safari TV camera relay over HTTPS + local Unix control socket (view.sock).

Useful for driving a TV before root/ADB is available. Serve this behind a local HTTPS proxy
(such as mpm) pointing to 127.0.0.1:$TV_CAMERA_PORT, open https://$TV_CAMERA_DOMAIN on an iPad
pointed at the TV, then fetch frames over the local Unix socket:
  curl --unix-socket ./view.sock http://localhost/status
  curl --unix-socket ./view.sock http://localhost/frame -o tv.jpg

Usage:
  TV_CAMERA_DOMAIN=tv-cam.example.lan ./camera.ts [options]

Environment / Options:
  --domain <host>        HTTPS hostname for Safari getUserMedia (default: $TV_CAMERA_DOMAIN)
  --port <port>          Loopback HTTP/WS port behind HTTPS proxy (default: $TV_CAMERA_PORT or 8783)
  --entry-port <port>    LAN HTTP redirect port to https://<domain>/ (default: $TV_CAMERA_ENTRY_PORT or 8477)
  --ipv4-prefix <pfx>    Allowed LAN IPv4 prefix (default: $TV_CAMERA_IPV4_PREFIX or 192.168.1.)
  --dry-run              Print resolved config and exit without binding ports or view.sock
  -h, --help             Show this help

Optional security guards (env only):
  TV_CAMERA_IPV6_PREFIX         Require matching IPv6 prefix on en0 and allow it as local
  TV_CAMERA_ULA_PREFIX          Additional allowed IPv6 ULA prefix for x-forwarded-for
  TV_CAMERA_GATEWAY_IP          Gateway IP to check via arp -n (default: 192.168.1.1)
  TV_CAMERA_GATEWAY_MAC_SHA256  Optional SHA-256 hex prefix of the home router's ARP MAC
`;

function fail(message: string, showHelp = false): never {
  console.error(`Error: ${message}`);
  if (showHelp) console.error(`\n${HELP}`);
  process.exit(1);
}

let parsed;
try {
  parsed = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      domain: { type: "string" },
      port: { type: "string" },
      "entry-port": { type: "string" },
      "ipv4-prefix": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
    allowPositionals: false,
  });
} catch (err) {
  fail(err instanceof Error ? err.message : String(err), true);
}

if (parsed.values.help) {
  console.log(HELP);
  process.exit(0);
}

const domain = (parsed.values.domain || process.env.TV_CAMERA_DOMAIN || "").trim();
if (!domain) {
  fail("Missing HTTPS domain. Pass --domain <host> or set TV_CAMERA_DOMAIN (Safari requires HTTPS for camera access).", true);
}

const port = Number(parsed.values.port || process.env.TV_CAMERA_PORT || "8783");
const entryPort = Number(parsed.values["entry-port"] || process.env.TV_CAMERA_ENTRY_PORT || "8477");
if (!Number.isInteger(port) || port <= 0 || !Number.isInteger(entryPort) || entryPort <= 0) {
  fail("Ports must be positive integers.", true);
}

const ipv4Prefix = (parsed.values["ipv4-prefix"] || process.env.TV_CAMERA_IPV4_PREFIX || "192.168.1.").trim();
const ipv6Prefix = (process.env.TV_CAMERA_IPV6_PREFIX || "").trim();
const ulaPrefix = (process.env.TV_CAMERA_ULA_PREFIX || "").trim();
const gatewayIp = (process.env.TV_CAMERA_GATEWAY_IP || "192.168.1.1").trim();
const gatewayMacSha256 = (process.env.TV_CAMERA_GATEWAY_MAC_SHA256 || "").trim().toLowerCase();

const origin = "https://" + domain;
const unix = import.meta.dir + "/view.sock";
const page = () => readFileSync(import.meta.dir + "/camera.html", "utf8");
const version = (source: string) => Bun.CryptoHasher.hash("sha256", source, "hex").slice(0, 16);

const source = page();
if (!source.includes("__PAGE_VERSION__")) fail("Missing matching camera.html next to camera.ts");
if (Buffer.byteLength(unix) >= 104) {
  fail(`Unix socket path too long (>=104 bytes): ${unix}. Copy tv-camera to a shorter path like ~/.local/share/tv-camera.`);
}

function homeAddress() {
  const addresses = networkInterfaces().en0 ?? [];
  const ip = addresses.find((a) => a.family === "IPv4" && a.address.startsWith(ipv4Prefix))?.address;
  if (!ip) return;
  if (ipv6Prefix && !addresses.some((a) => a.address.startsWith(ipv6Prefix))) return;
  if (gatewayMacSha256) {
    const gateway = Bun.spawnSync(["/usr/sbin/arp", "-n", gatewayIp])
      .stdout.toString()
      .match(/ at ([0-9a-f:]+) on en0 /i)?.[1];
    if (!gateway || !Bun.CryptoHasher.hash("sha256", gateway, "hex").startsWith(gatewayMacSha256)) return;
  }
  return ip;
}

if (parsed.values["dry-run"]) {
  console.log(
    JSON.stringify(
      {
        origin,
        port,
        entryPort,
        ipv4Prefix,
        unix,
        detectedHomeIp: homeAddress() ?? null,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

process.umask(0o077);
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Permissions-Policy": "microphone=(),camera=(self),screen-wake-lock=(self),geolocation=()",
  "Content-Security-Policy":
    "default-src 'none'; connect-src 'self' wss://" +
    domain +
    "; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};
const denied = () => new Response("Unavailable", { status: 404, headers });
const problem = (message: string, status = 503) => new Response(message, { status, headers });
const isLocal = (ip?: string) =>
  !!ip &&
  (ip.startsWith(ipv4Prefix) ||
    (!!ipv6Prefix && ip.startsWith(ipv6Prefix)) ||
    (!!ulaPrefix && ip.startsWith(ulaPrefix)));

type Reader = (response: Response) => void;
type Camera = {
  id: string;
  ready: boolean;
  state: string;
  awake: boolean;
  tracks: number;
  stopped: number;
  size: string;
  frames: number;
  request: number;
  readers: Set<Reader>;
  watchers: Set<() => void>;
};
type Peer = ServerWebSocket<Camera>;
const peers = new Map<string, Peer>();
let frames = 0;
let sequence = 0;
let visits = 0;
let home = homeAddress();
let awake: ReturnType<typeof Bun.spawn> | undefined;

function keepAvailable() {
  if (!peers.size && awake) {
    awake.kill();
    awake = undefined;
  } else if (peers.size && !awake) {
    awake = Bun.spawn(["/usr/bin/caffeinate", "-i", "-w", String(process.pid)]);
  }
}

function sync(socket: Peer) {
  if (socket.readyState !== 1) return;
  const c = socket.data;
  socket.send(
    JSON.stringify({
      type: "demand",
      viewers: c.readers.size + c.watchers.size,
      frame: c.readers.size ? c.request : 0,
    }),
  );
}

function release(socket: Peer, message: string) {
  const c = socket.data;
  for (const stop of [...c.watchers]) stop();
  for (const complete of [...c.readers]) complete(problem(message));
  sync(socket);
}

function frame(socket: Peer, signal: AbortSignal): Promise<Response> {
  const c = socket.data;
  if (!c.readers.size) c.request = sequence = (sequence + 1) >>> 0 || 1;
  return new Promise((resolve) => {
    const abort = () => complete(problem("Reader disconnected", 499));
    const timer = setTimeout(() => complete(problem("Camera timed out. Check Safari permission.", 504)), 14_000);
    const complete = (response: Response) => {
      if (!c.readers.delete(complete)) return;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      resolve(response);
      if (!c.readers.size) sync(socket);
    };
    c.readers.add(complete);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    else sync(socket);
  });
}

function watch(socket: Peer, signal: AbortSignal) {
  const c = socket.data;
  let close: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = () => {
        try {
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ camera: c.id, state: c.state }) + "\n"));
        } catch {
          close();
        }
      };
      const heartbeat = setInterval(send, 3000);
      close = () => {
        if (!c.watchers.delete(close)) return;
        clearInterval(heartbeat);
        signal.removeEventListener("abort", close);
        try {
          controller.close();
        } catch {}
        sync(socket);
      };
      c.watchers.add(close);
      signal.addEventListener("abort", close, { once: true });
      if (signal.aborted) return close();
      sync(socket);
      send();
    },
    cancel() {
      close();
    },
  });
  return new Response(stream, { headers: { ...headers, "Content-Type": "application/x-ndjson" } });
}

const site = Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch(req, server) {
    const from = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
    if (!home || req.headers.get("x-forwarded-host") !== domain || !isLocal(from) || req.method !== "GET") return denied();
    const url = new URL(req.url);
    if (url.pathname === "/") {
      const html = page();
      return new Response(html.replace("__PAGE_VERSION__", version(html)), {
        headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
      });
    }
    if (url.pathname !== "/camera" || req.headers.get("origin") !== origin) return denied();
    const id = crypto.randomUUID().slice(0, 8);
    const data: Camera = {
      id,
      ready: false,
      state: "connecting",
      awake: false,
      tracks: 0,
      stopped: 0,
      size: "",
      frames: 0,
      request: 0,
      readers: new Set(),
      watchers: new Set(),
    };
    if (!server.upgrade(req, { data })) return denied();
  },
  websocket: {
    data: {} as Camera,
    maxPayloadLength: 5_500_000,
    idleTimeout: 20,
    sendPings: false,
    open(socket) {
      const c = socket.data;
      peers.set(c.id, socket);
      keepAvailable();
      socket.send(JSON.stringify({ type: "hello", id: c.id, version: version(page()) }));
    },
    close(socket) {
      peers.delete(socket.data.id);
      release(socket, "Camera disconnected");
      keepAvailable();
    },
    message(socket, data) {
      const c = socket.data;
      if (typeof data === "string") {
        if (data === "ping") {
          sync(socket);
          return;
        }
        if (data.length > 500) return socket.close(1008);
        let m;
        try {
          m = JSON.parse(data);
        } catch {
          return socket.close(1008);
        }
        if (m?.type !== "state" || typeof m.state !== "string") return socket.close(1008);
        c.state = m.state.slice(0, 60);
        c.ready = m.ready === true;
        c.awake = m.awake === true;
        c.tracks = Number(m.tracks) || 0;
        c.stopped = Number(m.stopped) || 0;
        c.size = String(m.size ?? "").slice(0, 16);
        if (!c.ready && (c.readers.size || c.watchers.size)) release(socket, c.state);
        return;
      }
      if (
        !c.readers.size ||
        data.length < 8 ||
        new DataView(data.buffer, data.byteOffset, 4).getUint32(0) !== c.request ||
        data[4] !== 255 ||
        data[5] !== 216 ||
        data.at(-2) !== 255 ||
        data.at(-1) !== 217
      )
        return;
      const jpeg = data.subarray(4);
      c.frames++;
      frames++;
      for (const done of [...c.readers]) {
        done(new Response(jpeg.slice(), { headers: { ...headers, "Content-Type": "image/jpeg" } }));
      }
    },
  },
});

let entry: ReturnType<typeof openEntry> | undefined;
function openEntry(ip: string) {
  return Bun.serve({
    hostname: ip,
    port: entryPort,
    fetch(req, server) {
      if (
        !home ||
        !isLocal(server.requestIP(req)?.address) ||
        req.headers.get("host") !== `${ip}:${entryPort}` ||
        new URL(req.url).pathname !== "/" ||
        req.method !== "GET"
      )
        return denied();
      visits++;
      return new Response(null, { status: 302, headers: { ...headers, Location: origin + "/" } });
    },
  });
}
if (home) entry = openEntry(home);
setInterval(() => {
  const ip = homeAddress();
  if (ip === home) return;
  home = ip;
  for (const socket of peers.values()) socket.close(1001, "Network changed");
  entry?.stop(true);
  entry = ip ? openEntry(ip) : undefined;
}, 15_000);

const previous = lstatSync(unix, { throwIfNoEntry: false });
if (previous) {
  if (!previous.isSocket() || previous.uid !== process.getuid?.()) fail("Unexpected control path");
  rmSync(unix);
}
const control = Bun.serve({
  unix,
  fetch(req, server) {
    const url = new URL(req.url);
    const all = [...peers.values()];
    if (req.method === "GET" && url.pathname === "/status") {
      const cameras = all.map(({ data: c }) => ({
        id: c.id,
        ready: c.ready,
        state: c.state,
        awake: c.awake,
        size: c.size,
        frames: c.frames,
        viewers: c.readers.size + c.watchers.size,
        tracks: c.tracks,
        stopped: c.stopped,
      }));
      return Response.json(
        {
          connected: !!all.length,
          visits,
          frames,
          home: !!home,
          cameras,
          message: cameras.map((c) => c.state).join(", ") || "Waiting for iPad",
        },
        { headers },
      );
    }
    const id = url.searchParams.get("camera");
    if (req.method === "POST" && url.pathname === "/stop") {
      for (const socket of all) if (!id || id === socket.data.id) release(socket, "Released by operator");
      return new Response("Camera released. Page stays available.", { headers });
    }
    if (req.method !== "GET" || !["/watch", "/frame"].includes(url.pathname)) return denied();
    const socket = id ? peers.get(id) : all.find((p) => p.data.ready);
    if (!socket?.data.ready || !home) return problem("No available camera. Keep the iPad page visible and unpaused.");
    if (socket.data.readers.size + socket.data.watchers.size >= 64) return problem("Too many viewers", 429);
    server.timeout(req, 0);
    return url.pathname === "/frame" ? frame(socket, req.signal) : watch(socket, req.signal);
  },
});
chmodSync(unix, 0o600);

function shutdown() {
  for (const socket of peers.values()) release(socket, "Service restarting");
  entry?.stop(true);
  site.stop(true);
  control.stop(true);
  rmSync(unix, { force: true });
  process.exit();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
console.log("TV camera listening at", origin, "with private control socket", unix);
