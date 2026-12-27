import http from 'node:http';
import fs from 'node:fs';
import { pw, chromiumExe } from './_env.mjs';

const seen = [];
const srv = http.createServer((req, res) => {
  seen.push({ url: req.url, headers: req.headers });
  res.setHeader('Content-Type', 'text/html');
  res.setHeader('Accept-CH', 'Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Full-Version-List, Sec-CH-UA-Model, Sec-CH-UA-Platform, Sec-CH-UA-Platform-Version, Sec-CH-UA-WoW64, Sec-CH-UA-Form-Factors');
  res.end('<!doctype html><meta charset=utf-8><title>hints</title><body>ok</body>');
});
await new Promise(r => srv.listen(8099, '127.0.0.1', r));

async function run(label, args, extra = {}) {
  const b = await pw.chromium.launch({
    executablePath: chromiumExe,
    headless: false, args, env: { ...process.env, DISPLAY: ':0' }, ...extra,
  });
  const ctx = await b.newContext({ viewport: null, locale: 'en-US' });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8099/a', { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => navigator.userAgentData.getHighEntropyValues(
    ['architecture', 'bitness', 'model', 'platformVersion', 'fullVersionList', 'platform', 'formFactors']));
  await p.waitForTimeout(1200);
  const fp = await p.evaluate(() => {
    function hash(mode) {
      const c = document.createElement('canvas'); c.width = 320; c.height = 64;
      const g = c.getContext('2d', { alpha: false });
      g.fillStyle = mode === 'p3' ? 'color(display-p3 1 0.2 0.6)' : 'rgb(255,51,153)';
      g.fillRect(0, 0, 320, 64);
      g.font = '16px Arial'; g.fillStyle = '#123'; g.fillText('fp probe 0O il', 5, 30);
      g.fillText('hznd' , 5, 50);
      const d = g.getImageData(0, 0, 320, 64).data;
      let h1 = 0x811c9dc5; for (let i = 0; i < d.length; i++) { h1 ^= d[i]; h1 = Math.imul(h1, 0x01000193) >>> 0; }
      let sum = 0; for (let i = 0; i < d.length; i += 997) sum = (sum * 31 + d[i]) >>> 0;
      return { fnv: h1.toString(16), sum: sum.toString(16), mid: Array.from(d.slice(20000, 20024)).join(','),
               px: [d[4], d[5], d[6], d[7]].join('.') };
    }
    return {
      ua: navigator.userAgent, platform: navigator.platform, appVersion: navigator.appVersion.slice(0, 60),
      heh: (() => 'pending')(), srgb: hash('srgb'), p3: hash('p3'),
      langs: navigator.languages, tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      voices: speechSynthesis.getVoices().map(v => v.name).slice(0, 5),
      devices: navigator.mediaDevices ? navigator.mediaDevices.enumerateDevices().then(d => d.map(x => x.kind)) : 'none',
    };
  });
  fp.devices = await fp.devices;
  const g = require => 0;
  fp.hed = await p.evaluate(() => navigator.userAgentData.getHighEntropyValues(
    ['architecture', 'bitness', 'model', 'platformVersion', 'platform', 'formFactors']));
  const cdp = ctx; // noop
  console.log('== ' + label + ' ==');
  console.log(JSON.stringify(fp));
  await b.close();
}

// A: honest defaults (no UA override) + zsb-equivalent flags
await run('A honest-defaults zsb-flags',
  ['--disable-blink-features=AutomationControlled', '--no-webmcp', '--webgpu', '--lang=en-US', '--window-size=1440,900']);
// B: current zsb UA override (aarch64) for comparison
await run('B ua-aarch64 (current zsb)',
  ['--disable-blink-features=AutomationControlled', '--no-webmcp', '--webgpu', '--lang=en-US',
   '--user-agent=Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
   '--window-size=1440,900']);

console.log('== server-side headers ==');
for (const s of seen) {
  if (!/\/a/.test(s.url)) continue;
  const h = s.headers;
  console.log(JSON.stringify({
    ua: h['user-agent'], platform: h['sec-ch-ua-platform'], arch: h['sec-ch-ua-arch'],
    bitness: h['sec-ch-ua-bitness'], model: h['sec-ch-ua-model'],
    form: h['sec-ch-ua-form-factors'], pv: h['sec-ch-ua-platform-version'], wow: h['sec-ch-ua-wow64'],
    fulllist: h['sec-ch-ua-full-version-list'], mobile: h['sec-ch-ua-mobile'],
  }));
}
srv.close();
