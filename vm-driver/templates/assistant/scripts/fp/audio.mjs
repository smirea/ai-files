import { pw, chromiumExe } from './_env.mjs';
const b = await pw.chromium.launch({ executablePath: chromiumExe,
  headless: false, args: ['--disable-blink-features=AutomationControlled','--no-webmcp','--webgpu','--lang=en-US'],
  env: { ...process.env, DISPLAY: ':0', LANG: 'en_US.UTF-8' } });
const p = await (await b.newContext({ viewport: null, locale: 'en-US' })).newPage();
await p.goto('http://127.0.0.1:8098/');
console.log(JSON.stringify(await p.evaluate(async () => {
  if (!navigator.mediaDevices) return { noMediaDevices: true, secure: window.isSecureContext };
  const dv = await navigator.mediaDevices.enumerateDevices().catch(e => 'err:' + e.message);
  await new Promise(r => { speechSynthesis.onvoiceschanged = r; setTimeout(r, 2500); });
  let ac; try { const c = new OfflineAudioContext(1, 1024, 44100); const o = c.createOscillator(); o.connect(c.destination); o.start(); const buf = await c.startRendering(); ac = { ok: true, sample: buf.getChannelData(0)[500] }; } catch (e) { ac = { err: e.message }; }
  return { devices: dv, voices: speechSynthesis.getVoices().map(v => v.name + '|' + v.lang), audio: ac,
    hardwareConcurrency: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory,
    connection: navigator.connection && navigator.connection.effectiveType,
    screens: [screen.width, screen.height, screen.colorDepth, devicePixelRatio], fonts: typeof document.fonts };
})));
await b.close();
