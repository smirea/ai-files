import { pw, chromiumExe } from './_env.mjs';
const { chromium } = pw;

const EXE = chromiumExe;

const CONFIGS = {
  default: [],
  'angle-gl-egl': ['--use-angle=gl-egl'],
  'angle-vulkan': ['--use-angle=vulkan'],
  'angle-vulkan-no-sw': ['--use-angle=vulkan', '--disable-features=DefaultANGLEVulkan'],
  'no-sw-icu-env': [], // handled via env VK_ICD_FILENAMES below
  'disable-gpu': ['--disable-gpu'],
};

const JS = `(() => {
  const out = {};
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) { out.webgl = 'NONE'; }
    else {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      out.webgl = {
        renderer: gl.getParameter(gl.RENDERER),
        vendor: gl.getParameter(gl.VENDOR),
        unmaskedRenderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
        unmaskedVendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
        version: gl.getParameter(gl.VERSION),
        shadingVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
        isWebGL2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
      };
    }
  } catch (e) { out.webgl = 'ERR ' + e.message; }
  out.webdriver = navigator.webdriver;
  out.ua = navigator.userAgent;
  out.platform = navigator.platform;
  out.gpuUA = (() => { try { return JSON.stringify(navigator.userAgentData.getHighEntropyValues ? null : null); } catch(e){ return 'x'; } })();
  return out;
})()`;

const results = {};
for (const [name, args] of Object.entries(CONFIGS)) {
  const env = {};
  let extraEnv = {};
  if (name === 'no-sw-icu-env') extraEnv = { VK_ICD_FILENAMES: '/usr/share/vulkan/icd.d/lvp_icd.aarch64.json' };
  let b;
  try {
    b = await chromium.launch({
      executablePath: EXE,
      headless: true,
      env: { ...process.env, ...extraEnv },
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', ...args],
    });
  } catch (e) { results[name] = { launchError: e.message.slice(0, 160) }; continue; }
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('about:blank');
  results[name] = await p.evaluate(JS);
  // UA-CH high entropy
  try {
    results[name].uaCH = await p.evaluate(() => navigator.userAgentData.getHighEntropyValues(
      ['platform', 'platformVersion', 'architecture', 'bitness', 'model', 'fullVersionList', 'wow64']));
  } catch (e) { results[name].uaCH = 'ERR ' + e.message; }
  // chrome://gpu key lines
  try {
    const g = await b.newPage();
    await g.goto('chrome://gpu');
    await g.waitForTimeout(1200);
    const txt = await g.evaluate(() => document.body.innerText);
    results[name].gpuPage = txt.split('\n').filter(l =>
      /Vulkan|GL Renderer|ANGLE|SwiftShader|Graphics Backend|GraphicsBackend|Optimus|Canvas|Software|WebGL/ig.test(l)).slice(0, 14);
    await g.close();
  } catch (e) { results[name].gpuPage = 'ERR ' + e.message; }
  await b.close();
}

import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('/tmp/fp2', { recursive: true });
writeFileSync('/tmp/fp2/result.json', JSON.stringify(results, null, 2));
// compact print
for (const [k, v] of Object.entries(results)) {
  console.log('== ' + k);
  if (v.launchError) { console.log('  launchError: ' + v.launchError); continue; }
  const w = v.webgl;
  if (w && typeof w === 'object') console.log('  renderer: ' + w.unmaskedRenderer + '\n  vendor:   ' + w.unmaskedVendor + '\n  ver: ' + w.version);
  else console.log('  webgl: ' + w);
  const c = v.uaCH;
  if (c && typeof c === 'object') console.log('  uaCH: ' + c.platform + ' | ' + c.platformVersion + ' | arch=' + c.architecture + ' bits=' + c.bitness + ' model=' + c.model);
  console.log('  gpuPage: ' + JSON.stringify(v.gpuPage).slice(0, 400));
}
