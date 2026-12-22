'use strict';

// Vetro plugin (API 1, plain ES5):
// 1. Re-applies boot-time guards so Samsung input auto-detection (qdinfo-daemon)
//    and the built-in Samsung screensaver stay disabled across cold reboots.
// 2. When on HDMI 1 (Google TV) and the video signal drops continuously for
//    noSignalOffSec (default 90s), powers off the TV if HDMI-CEC didn't already.
// 3. When using the Samsung TV outside Google TV (Vetro launcher, Samsung apps,
//    AirPlay idle, Settings, Live TV, other inputs), powers off after
//    nonGtvIdleOffSec (default 1800s / 30 min) with no remote activity or active
//    AirPlay/mirroring playback.

var DEFAULTS = {
    gtvSourceType: 13,
    noSignalOffSec: 90,
    nonGtvIdleOffSec: 1800,
    pollIntervalMs: 15000,
    powerOffCooldownMs: 60000
};

var WATCHER_UNIT = 'tv-guard-input.service';
var LAST_INPUT_FILE = '/tmp/tv-guard-last-input';

// Inline script for `/bin/sh -c`: Samsung UEP blocks executing unsigned script files.
var INPUT_WATCHER_INLINE = [
    'STAMP="' + LAST_INPUT_FILE + '"',
    'touch "$STAMP"',
    'watch_dev() {',
    '  dev="$1"',
    '  while [ -e "$dev" ]; do',
    '    dd if="$dev" of=/dev/null bs=16 count=1 2>/dev/null || exit 0',
    '    touch "$STAMP"',
    '    sleep 1',
    '  done',
    '}',
    'DEVS=$(awk \'/^N: Name="/{name=$0} /^H: Handlers=/{if (name ~ /Smart Control|wt61p807 rc|sdp-mcirb|Remote-Input/) {for(i=1;i<=NF;i++) if($i ~ /^event[0-9]+$/) print "/dev/input/" $i}}\' /proc/bus/input/devices | sort -u)',
    'for d in $DEVS; do',
    '  [ -r "$d" ] || continue',
    '  watch_dev "$d" &',
    'done',
    'wait'
].join('\n');

var GUARD_CMD = [
    'buxton2ctl set-int32 system db/menu/system/auto_protection_time 0 >/dev/null 2>&1 || true',
    'buxton2ctl set-int32 system db/menu/system/auto_protection_time_aot 0 >/dev/null 2>&1 || true',
    'buxton2ctl set-string system db/device-detector-service/autodetection_state 0 >/dev/null 2>&1 || true',
    'buxton2ctl set-int32 system db/eden/source/auto_detection_wizard_support 0 >/dev/null 2>&1 || true',
    'buxton2ctl set-int32 memory memory/device-detector-service/hp_auto_detect_support 0 >/dev/null 2>&1 || true',
    'buxton2ctl set-int32 memory memory/device-detector-service/mvpd_auto_detect_support 0 >/dev/null 2>&1 || true',
    'systemctl mask --runtime org.tizen.device-detector-service.service >/dev/null 2>&1 || true',
    'systemctl stop --no-block org.tizen.device-detector-service.service >/dev/null 2>&1 || true',
    'winfo -scrsaver disable >/dev/null 2>&1 || true',
    'echo OK'
].join('; ');

function shQuote(s) {
    return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

var WATCHER_ENSURE_CMD = [
    'if systemctl is-active -q "' + WATCHER_UNIT + '" 2>/dev/null; then',
    '  echo "ALIVE"',
    'else',
    '  systemctl reset-failed "' + WATCHER_UNIT + '" >/dev/null 2>&1 || true',
    '  rm -f /tmp/tv-guard-input-watch.sh',
    '  systemd-run --unit="' + WATCHER_UNIT + '" --description="Vetro tv-power-guard input watcher" /bin/sh -c ' + shQuote(INPUT_WATCHER_INLINE) + ' >/dev/null 2>&1',
    '  echo "STARTED"',
    'fi'
].join('\n');

var WATCHER_STOP_CMD = 'systemctl stop "' + WATCHER_UNIT + '" >/dev/null 2>&1 || true; systemctl reset-failed "' + WATCHER_UNIT + '" >/dev/null 2>&1 || true';

var PROBE_CMD = [
    'echo -n "POWER="',
    'busctl --timeout=2 call org.tizen.system.deviced /Org/Tizen/System/DeviceD/Display org.tizen.system.deviced.display GetPowerState 2>/dev/null | sed -n \'s/.*\\"\\([^\\"]*\\)\\".*/\\1/p\' | head -n 1',
    'echo ""',
    'echo -n "SOURCE="',
    'buxton2ctl get memory memory/system/source_type 2>/dev/null | sed -n \'s/.*Int32:[[:space:]]*\\([-0-9]*\\).*/\\1/p\' | head -n 1',
    'echo ""',
    'echo -n "APP="',
    'buxton2ctl get memory memory/appfw/current_fullscreen_appid 2>/dev/null | sed -n \'s/.*String:[[:space:]]*//p\' | head -n 1',
    'echo ""',
    'echo -n "SIGNAL="',
    'buxton2ctl get memory memory/tv-viewer/mainscreen_signal_state 2>/dev/null | sed -n \'s/.*Int32:[[:space:]]*\\([-0-9]*\\).*/\\1/p\' | head -n 1',
    'echo ""',
    'echo -n "AIRPLAY="',
    'buxton2ctl get memory memory/airplay-player/video-state 2>/dev/null | sed -n \'s/.*Int32:[[:space:]]*\\([-0-9]*\\).*/\\1/p\' | head -n 1',
    'echo ""',
    'echo -n "MIRROR="',
    'buxton2ctl get memory memory/menu/network/screenmirroring/play_status 2>/dev/null | sed -n \'s/.*Int32:[[:space:]]*\\([-0-9]*\\).*/\\1/p\' | head -n 1',
    'echo ""',
    'WINS=$(winfo -topvwins 2>/dev/null | awk \'/Top level windows in EC list/{exit} {print}\')',
    'echo -n "DOCK="',
    'echo "$WINS" | awk \'$NF=="tvlauncher" && $(NF-4)=="V" {print 1; found=1; exit} END{if(!found) print 0}\'',
    'echo -n "FOCUS="',
    'echo "$WINS" | awk \'/[[:space:]]O[[:space:]]/{print $NF; found=1; exit} END{if(!found) print ""}\'',
    'echo -n "INPUT_MTIME="',
    'stat -c %Y "' + LAST_INPUT_FILE + '" 2>/dev/null || echo 0',
    'echo -n "WATCHER="',
    'if systemctl is-active -q "' + WATCHER_UNIT + '" 2>/dev/null; then echo 1; else echo 0; fi'
].join('\n');

function parseProbe(output) {
    var map = {};
    String(output || '').split('\n').forEach(function (line) {
        var idx = line.indexOf('=');
        if (idx <= 0) return;
        var k = line.slice(0, idx).trim();
        var v = line.slice(idx + 1).trim();
        if (k) map[k] = v;
    });
    return {
        power: map.POWER || '',
        source: map.SOURCE === '' || map.SOURCE == null ? null : Number(map.SOURCE),
        app: map.APP || '',
        signal: map.SIGNAL === '' || map.SIGNAL == null ? null : Number(map.SIGNAL),
        airplay: Number(map.AIRPLAY || 0) || 0,
        mirror: Number(map.MIRROR || 0) || 0,
        dockVisible: map.DOCK === '1',
        focusedTitle: map.FOCUS || '',
        inputMtime: Number(map.INPUT_MTIME || 0) || 0,
        watcherAlive: map.WATCHER === '1'
    };
}

module.exports = function (ctx) {
    var timer = null;
    var running = false;
    var busy = false;
    var agentUp = false;

    var state = {
        mode: 'starting',
        power: null,
        source: null,
        app: null,
        signal: null,
        airplay: 0,
        mirror: 0,
        dockVisible: false,
        focusedTitle: null,
        watcherAlive: false,
        lastInputMtime: 0,
        lastFocusKey: null,
        wasAwake: false,
        noSignalSince: null,
        nonGtvIdleSince: null,
        powerOffCooldownUntil: 0,
        guardsAppliedAt: null,
        lastPowerOff: null,
        lastTickAt: null,
        lastError: null
    };

    function getCfg() {
        var saved = ctx.config && ctx.config.get ? ctx.config.get() : {};
        return {
            gtvSourceType: typeof saved.gtvSourceType === 'number' ? saved.gtvSourceType : DEFAULTS.gtvSourceType,
            noSignalOffSec: typeof saved.noSignalOffSec === 'number' && saved.noSignalOffSec >= 15 ? saved.noSignalOffSec : DEFAULTS.noSignalOffSec,
            nonGtvIdleOffSec: typeof saved.nonGtvIdleOffSec === 'number' && saved.nonGtvIdleOffSec >= 60 ? saved.nonGtvIdleOffSec : DEFAULTS.nonGtvIdleOffSec,
            pollIntervalMs: typeof saved.pollIntervalMs === 'number' && saved.pollIntervalMs >= 5000 ? saved.pollIntervalMs : DEFAULTS.pollIntervalMs,
            powerOffCooldownMs: DEFAULTS.powerOffCooldownMs
        };
    }

    function applyGuards() {
        return ctx.execute(GUARD_CMD, 10000).then(function () {
            return ctx.execute(WATCHER_ENSURE_CMD, 8000);
        }).then(function () {
            state.guardsAppliedAt = Date.now();
            state.lastError = null;
            return true;
        }).catch(function (e) {
            state.lastError = 'applyGuards: ' + String(e && e.message || e);
            return false;
        });
    }

    function triggerPowerOff(reason, now, cfg) {
        if (now < state.powerOffCooldownUntil) return Promise.resolve(false);
        state.powerOffCooldownUntil = now + cfg.powerOffCooldownMs;
        state.noSignalSince = null;
        state.nonGtvIdleSince = null;
        return ctx.keys.send('KEY_POWER').then(function () {
            state.lastPowerOff = { at: now, reason: reason };
            state.lastError = null;
            return true;
        }).catch(function (e) {
            state.lastError = 'powerOff(' + reason + '): ' + String(e && e.message || e);
            return false;
        });
    }

    function tick() {
        if (!running || busy) return;
        busy = true;
        var cfg = getCfg();
        var now = Date.now();
        ctx.execute(PROBE_CMD, 8000).then(function (r) {
            if (!running) return;
            agentUp = true;
            var p = parseProbe(r && r.stdout);
            state.lastTickAt = now;
            state.power = p.power;
            state.source = p.source;
            state.app = p.app;
            state.signal = p.signal;
            state.airplay = p.airplay;
            state.mirror = p.mirror;
            state.dockVisible = p.dockVisible;
            state.focusedTitle = p.focusedTitle;
            state.watcherAlive = p.watcherAlive;
            state.lastError = null;

            if (!p.watcherAlive) {
                ctx.execute(WATCHER_ENSURE_CMD, 8000).catch(function () {});
            }

            if (p.power !== 'lcdon') {
                state.mode = 'standby';
                state.wasAwake = false;
                state.noSignalSince = null;
                state.nonGtvIdleSince = null;
                return;
            }

            var focusKey = [p.source, p.app, p.dockVisible ? '1' : '0', p.focusedTitle].join('|');
            if (!state.wasAwake) {
                state.wasAwake = true;
                state.noSignalSince = null;
                state.nonGtvIdleSince = now;
                state.lastInputMtime = p.inputMtime;
                state.lastFocusKey = focusKey;
                // Re-disable screensaver on wake in case firmware reset Enlightenment state.
                ctx.execute('winfo -scrsaver disable >/dev/null 2>&1 || true', 5000).catch(function () {});
            }

            var onGtv = p.source === cfg.gtvSourceType &&
                p.app === 'org.tizen.tv-viewer' &&
                !p.dockVisible &&
                (p.focusedTitle === '' || p.focusedTitle === 'tv-viewer');

            if (onGtv) {
                state.nonGtvIdleSince = null;
                state.lastInputMtime = p.inputMtime;
                state.lastFocusKey = focusKey;
                if (p.signal === 1) {
                    state.mode = 'gtv-active';
                    state.noSignalSince = null;
                    return;
                }
                state.mode = 'gtv-no-signal';
                if (state.noSignalSince === null) state.noSignalSince = now;
                if (now - state.noSignalSince >= cfg.noSignalOffSec * 1000) {
                    return triggerPowerOff('gtv-no-signal', now, cfg);
                }
                return;
            }

            // Outside Google TV: Vetro launcher, Samsung apps, AirPlay, Settings, Live TV, other inputs.
            state.noSignalSince = null;
            var activeMedia = p.airplay > 0 || p.mirror > 0;
            var hadInput = p.inputMtime > state.lastInputMtime;
            var focusChanged = focusKey !== state.lastFocusKey;
            state.lastInputMtime = p.inputMtime;
            state.lastFocusKey = focusKey;

            if (activeMedia || hadInput || focusChanged || state.nonGtvIdleSince === null) {
                state.nonGtvIdleSince = now;
            }
            state.mode = activeMedia ? 'non-gtv-media' : 'non-gtv-idle-watch';

            if (!activeMedia && now - state.nonGtvIdleSince >= cfg.nonGtvIdleOffSec * 1000) {
                return triggerPowerOff('non-gtv-idle', now, cfg);
            }
        }).catch(function (e) {
            var msg = String(e && e.message || e);
            if (msg.indexOf('not connected') >= 0 || msg.indexOf('unavailable') >= 0) {
                agentUp = false;
                state.mode = 'waiting-agent';
            } else {
                state.lastError = 'tick: ' + msg;
            }
        }).then(function () {
            busy = false;
        });
    }

    function snapshot() {
        var cfg = getCfg();
        var now = Date.now();
        return {
            ok: true,
            mode: state.mode,
            agentUp: agentUp,
            power: state.power,
            source: state.source,
            app: state.app,
            signal: state.signal,
            airplay: state.airplay,
            mirror: state.mirror,
            dockVisible: state.dockVisible,
            focusedTitle: state.focusedTitle,
            watcherAlive: state.watcherAlive,
            lastInputMtime: state.lastInputMtime,
            noSignalElapsedSec: state.noSignalSince === null ? 0 : Math.floor((now - state.noSignalSince) / 1000),
            nonGtvIdleElapsedSec: state.nonGtvIdleSince === null ? 0 : Math.floor((now - state.nonGtvIdleSince) / 1000),
            config: {
                gtvSourceType: cfg.gtvSourceType,
                noSignalOffSec: cfg.noSignalOffSec,
                nonGtvIdleOffSec: cfg.nonGtvIdleOffSec
            },
            guardsAppliedAt: state.guardsAppliedAt,
            lastPowerOff: state.lastPowerOff,
            lastTickAt: state.lastTickAt,
            lastError: state.lastError
        };
    }

    return {
        start: function () {
            running = true;
            var cfg = getCfg();
            applyGuards().then(function () { tick(); });
            timer = setInterval(tick, cfg.pollIntervalMs);
            if (timer.unref) timer.unref();
        },
        stop: function () {
            running = false;
            if (timer) { clearInterval(timer); timer = null; }
            return ctx.execute(WATCHER_STOP_CMD, 5000).catch(function () {});
        },
        onAgent: function (up) {
            agentUp = !!up;
            if (up && running) {
                applyGuards().then(function () { tick(); });
            }
        },
        status: function () {
            return snapshot();
        },
        route: function (req, res, sub) {
            if (req.method === 'GET' && (sub === '' || sub === 'status')) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(snapshot()));
                return true;
            }
            if (req.method === 'POST' && sub === 'apply-guards') {
                applyGuards().then(function (ok) {
                    res.writeHead(ok ? 200 : 500, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify(snapshot()));
                });
                return true;
            }
            return false;
        }
    };
};
