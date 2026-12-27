// Resolves playwright-core and the browsers installed by vm-driver provisioning,
// on any VM/user (these probes originally hardcoded agentvm's /home/admin paths).
import { execSync } from 'node:child_process';
const sh = (c) => { try { return execSync(c, { encoding: 'utf8' }).trim().split('\n').pop(); } catch { return ''; } };

const cache = sh(`ls -d "$HOME/.bun/install/cache/playwright-core@"*/index.mjs 2>/dev/null | sort -V | tail -1`);
if (!cache) { console.error('fp: playwright-core not in bun cache — run: bun add -g playwright-core && bun install -g playwright-core'); process.exit(1); }
const mod = await import(cache);
export const pw = mod.default ?? mod;

export const chromiumExe = process.env.AGENT_BROWSER_EXECUTABLE_PATH
  || sh(`find "$HOME/.cache/ms-playwright" -path '*/chrome-linux*/chrome' -type f 2>/dev/null | sort -V | tail -1`);
export const firefoxExe = sh(`find "$HOME/.cache/ms-playwright" -path '*/firefox/firefox' -type f 2>/dev/null | sort -V | tail -1`) || 'firefox';
