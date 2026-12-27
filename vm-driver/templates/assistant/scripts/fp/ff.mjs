import fs from 'node:fs';
import { pw, firefoxExe } from './_env.mjs';
const url = 'https://pixelscan.net/bot-check';
const b = await pw.firefox.launch({
  executablePath: firefoxExe,
  headless: false, env: { ...process.env, DISPLAY: ':0' },
  args: ['-width', '1440', '-height', '900'],
});
const p = await (await b.newContext({ viewport: null, locale: 'en-US' })).newPage();
const out = {};
await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => out.goto = e.message);
await p.waitForTimeout(6000);
if (/Start Check/.test(await p.innerText('body').catch(() => ''))) {
  out.clicked = await p.getByText('Start Check').first().click({ timeout: 8000 }).then(() => true).catch(e => e.message);
}
await p.waitForTimeout(45000);
out.fp = await p.evaluate(() => {
  const c = document.createElement('canvas').getContext('webgl');
  const d = c && c.getExtension('WEBGL_debug_renderer_info');
  return { webdriver: navigator.webdriver, renderer: d && c.getParameter(d.UNMASKED_RENDERER_WEBGL),
    vendor: d && c.getParameter(d.UNMASKED_VENDOR_WEBGL), tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ua: navigator.userAgent, plat: navigator.platform, voice: speechSynthesis.getVoices().length };
}).catch(e => ({ e: e.message }));
out.text = (await p.innerText('body', { timeout: 15000 }).catch(() => '')).replace(/\n{2,}/g, '\n');
console.log('FP ' + JSON.stringify(out.fp));
const lines = out.text.split('\n');
const i = lines.findIndex(l => /Navigator/i.test(l));
const seg = lines.slice(i, i + 500); const flags = [];
for (let k = 1; k < seg.length; k++) if (/^(Detected|Warning|Suspicious|High Risk)$/.test(seg[k].trim())) flags.push(seg[k-1].trim()+'='+seg[k].trim());
fs.mkdirSync('/tmp/fp2', { recursive: true });
fs.writeFileSync('/tmp/fp2/ff-report.txt', out.text);
console.log('FLAGGED: ' + JSON.stringify(flags));
console.log('VERDICT: ' + lines.filter(l => /Definitely a Human|Bot Behavior Detected/.test(l)).join(' | '));
await b.close();
