#!/usr/bin/env bash
set -uo pipefail

export PATH="$HOME/.bun/bin:$HOME/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a
export DISPLAY=:0
export XAUTHORITY="$HOME/.Xauthority"

LOCK_FILE="/tmp/agentvm-update.lock"
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "agentvm-update: already running — skipping"
  exit 0
fi

FAILED_STEPS=()

run_step() {
  local name="$1"
  shift
  echo "==> [$(date -u +%Y-%m-%dT%H:%M:%SZ)] $name"
  if "$@"; then
    echo "ok  $name"
  else
    echo "ERR $name failed (exit $?)" >&2
    FAILED_STEPS+=("$name")
  fi
}

update_apt() {
  sudo -n env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a \
    apt-get -o DPkg::Lock::Timeout=120 -o Acquire::By-Hash=yes -o Acquire::Retries=3 update -qq &&
  sudo -n env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a \
    apt-get -o DPkg::Lock::Timeout=120 -y \
      -o Dpkg::Options::="--force-confdef" \
      -o Dpkg::Options::="--force-confold" \
      full-upgrade &&
  sudo -n env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a \
    apt-get -o DPkg::Lock::Timeout=120 -y autoremove &&
  sudo -n apt-get clean
}

update_snap() {
  command -v snap >/dev/null 2>&1 || return 0
  sudo -n snap refresh
}

update_bun() {
  command -v bun >/dev/null 2>&1 || return 0
  # A global `bun` package overwrites ~/.bun/bin/bun and can delete it mid-update.
  local manifest="$HOME/.bun/install/global/package.json"
  if [ -f "$manifest" ] && jq -e '.dependencies.bun != null' "$manifest" >/dev/null 2>&1; then
    bun remove --global bun || true
  fi
  bun upgrade &&
  bun update --global --latest &&
  (bun pm -g trust --all >/dev/null 2>&1 || true)
}

update_npm_user_globals() {
  command -v npm >/dev/null 2>&1 || return 0
  local prefix
  prefix="$(npm prefix -g 2>/dev/null || true)"
  # Only touch user-owned prefixes; apt owns /usr.
  [ -n "$prefix" ] && [ -w "$prefix" ] && [ "$prefix" != "/usr" ] && [ "$prefix" != "/usr/local" ] || return 0
  npm update -g
}

update_uv() {
  command -v uv >/dev/null 2>&1 || return 0
  uv self update &&
  uv tool upgrade --all
}

update_playwright_chromium() {
  command -v bunx >/dev/null 2>&1 || return 0
  bunx playwright@latest install chromium || return 1
  local chrome_bin
  chrome_bin="$(find "$HOME/.cache/ms-playwright" -maxdepth 3 -path '*/chrome-linux*/chrome' 2>/dev/null | sort -V | tail -n 1 || true)"
  if [ -n "$chrome_bin" ] && [ -x "$chrome_bin" ]; then
    mkdir -p "$HOME/.local/bin"
    ln -sfn "$chrome_bin" "$HOME/.local/bin/agentvm-chromium"
  fi
  if [ -f /etc/apparmor.d/playwright-chromium ]; then
    sudo -n apparmor_parser -r /etc/apparmor.d/playwright-chromium
  fi
}

update_cua_driver() {
  command -v cua-driver >/dev/null 2>&1 || return 0
  local before after
  before="$(cua-driver --version 2>/dev/null || true)"
  cua-driver update --apply || return 1
  cua-driver telemetry disable >/dev/null 2>&1 || true
  if [ -d "$HOME/.cua-driver/skills/cua-driver" ] && [ -d "$HOME/assistant/skills" ]; then
    ln -sfn "$HOME/.cua-driver/skills/cua-driver" "$HOME/assistant/skills/cua-driver"
  fi
  after="$(cua-driver --version 2>/dev/null || true)"
  if [ "$before" != "$after" ] || ! systemctl --user is-active --quiet cua-driver.service; then
    systemctl --user restart cua-driver.service
  fi
}

update_t3() {
  command -v t3 >/dev/null 2>&1 || return 0
  local before after t3_real
  before="$(t3 --version 2>/dev/null || true)"
  t3 update --yes || return 1
  after="$(t3 --version 2>/dev/null || true)"
  if [ "$before" != "$after" ]; then
    t3_real="$(readlink -f "$(command -v t3)" 2>/dev/null || command -v t3)"
    if [ -x "$t3_real" ]; then
      sudo -n "$t3_real" browser setup >/dev/null 2>&1 || true
    fi
  fi
  if ! systemctl --user is-active --quiet t3code.service; then
    systemctl --user restart t3code.service
  fi
}

update_pi_models() {
  command -v pi >/dev/null 2>&1 || return 0
  pi update --extensions >/dev/null 2>&1 || true
  if [ -d "$HOME/.pi/agent/npm/node_modules/pi-loop-police/extensions" ] && [ -f "$HOME/.pi/agent/loop-police.json" ]; then
    cp "$HOME/.pi/agent/loop-police.json" "$HOME/.pi/agent/npm/node_modules/pi-loop-police/extensions/loop-police.json"
  fi
  pi update --models >/dev/null 2>&1 || true
  if command -v agentvm-sync-pi-models >/dev/null 2>&1; then
    agentvm-sync-pi-models
  fi
}

run_step "apt" update_apt
run_step "snap" update_snap
run_step "bun" update_bun
run_step "npm-user-globals" update_npm_user_globals
command -v grok >/dev/null 2>&1 && run_step "grok" grok update
command -v claude >/dev/null 2>&1 && run_step "claude" claude update
command -v agy >/dev/null 2>&1 && run_step "antigravity" agy update
run_step "uv" update_uv
run_step "playwright-chromium" update_playwright_chromium
run_step "cua-driver" update_cua_driver
run_step "t3" update_t3
run_step "pi-models" update_pi_models

echo "==> Versions after update"
echo "    bun:           $(bun --version 2>/dev/null || echo missing)"
echo "    node:          $(node --version 2>/dev/null || echo missing)"
echo "    uv:            $(uv --version 2>/dev/null || echo missing)"
echo "    firefox:       $(firefox --version 2>/dev/null || echo missing)"
echo "    chromium:      $(readlink -f "$HOME/.local/bin/agentvm-chromium" 2>/dev/null || echo missing)"
echo "    pi:            $(pi --version 2>/dev/null || echo missing)"
command -v codex >/dev/null 2>&1 && echo "    codex:         $(codex --version 2>/dev/null)"
command -v grok >/dev/null 2>&1 && echo "    grok:          $(grok --version 2>/dev/null)"
command -v claude >/dev/null 2>&1 && echo "    claude:        $(claude --version 2>/dev/null)"
command -v agy >/dev/null 2>&1 && echo "    agy:           $(agy --version 2>/dev/null)"
echo "    agent-browser: $(agent-browser --version 2>/dev/null || echo missing)"
echo "    agentmail:     $(agentmail --version 2>/dev/null || echo missing)"
echo "    cua-driver:    $(cua-driver --version 2>/dev/null || echo missing)"
echo "    t3:            $(t3 --version 2>/dev/null || echo missing)"

if [ "${#FAILED_STEPS[@]}" -gt 0 ]; then
  echo "agentvm-update: completed with failures: ${FAILED_STEPS[*]}" >&2
  exit 1
fi

echo "agentvm-update: all tools up to date"
