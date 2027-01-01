#!/usr/bin/env bash
# Idempotent VM-side provisioner for agentvm (Ubuntu 24.04 ARM64).
# Safe to rerun: updates tools/configs without clobbering evolved files in ~/assistant.
set -eo pipefail

STAGE_DIR="${1:-/tmp/vm-driver-stage}"
VM_NAME="${AGENTVM_NAME:-}"
HARNESSES="${AGENTVM_HARNESSES:-auto}"
if [ "$HARNESSES" = "auto" ]; then
  if [ -f "$HOME/.t3/userdata/settings.json" ] && command -v jq >/dev/null 2>&1 &&
    jq -e '[.providerInstances | .claudeAgent, .codex, .cursor, .antigravity | .enabled] | any' "$HOME/.t3/userdata/settings.json" >/dev/null 2>&1; then
    HARNESSES="all"
  else
    HARNESSES="pi"
  fi
fi
[ -d "$STAGE_DIR/templates" ] || { echo "provision-vm.sh: missing templates under $STAGE_DIR/templates" >&2; exit 1; }
find "$STAGE_DIR" -name '._*' -delete 2>/dev/null || true

export PATH="$HOME/.bun/bin:$HOME/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
if [ -S "$XDG_RUNTIME_DIR/bus" ]; then
  export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
fi

if [ -n "$VM_NAME" ] && [ "$(hostname)" != "$VM_NAME" ]; then
  echo "==> 0. Setting VM hostname to $VM_NAME"
  sudo hostnamectl set-hostname "$VM_NAME"
  if grep -qE '^127\.0\.1\.1[[:space:]]' /etc/hosts; then
    sudo sed -i -E "s|^127\.0\.1\.1[[:space:]].*|127.0.1.1 $VM_NAME|" /etc/hosts
  else
    echo "127.0.1.1 $VM_NAME" | sudo tee -a /etc/hosts >/dev/null
  fi
fi

# Give 4 GiB VMs burst headroom (browser + T3 server) without inflating host RAM.
if [ -z "$(swapon --show --noheadings)" ] && [ ! -f /swapfile ]; then
  echo "==> 0b. Creating 2G swapfile"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  fi
fi

echo "==> 1. Ensuring system packages, desktop/VNC, & AppArmor browser profiles"
APT_PKGS=(
  jq ripgrep poppler-utils ffmpeg imagemagick pandoc libreoffice-nogui
  tesseract-ocr unzip openssl ca-certificates curl gnupg xz-utils libatk-adaptor libgail-common
  xfce4 xfce4-terminal lightdm dbus-x11 x11vnc scrot xdotool at-spi2-core
  wmctrl x11-utils x11-xserver-utils
  xserver-xorg-core xserver-xorg-video-fbdev xinit autocutsel
)
MISSING_PKGS=()
for pkg in "${APT_PKGS[@]}"; do
  if ! dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null | grep -q "install ok installed"; then
    MISSING_PKGS+=("$pkg")
  fi
done
if [ "${#MISSING_PKGS[@]}" -gt 0 ]; then
  sudo apt-get update -qq -o Acquire::By-Hash=yes -o Acquire::Retries=3
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${MISSING_PKGS[@]}"
fi

if ! command -v firefox >/dev/null 2>&1; then
  sudo install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://packages.mozilla.org/apt/repo-signing-key.gpg | sudo tee /etc/apt/keyrings/packages.mozilla.org.asc >/dev/null
  echo "deb [signed-by=/etc/apt/keyrings/packages.mozilla.org.asc] https://packages.mozilla.org/apt mozilla main" | sudo tee /etc/apt/sources.list.d/mozilla.list >/dev/null
  printf 'Package: *\nPin: origin packages.mozilla.org\nPin-Priority: 1000\n' | sudo tee /etc/apt/preferences.d/mozilla >/dev/null
  sudo apt-get update -qq -o Acquire::By-Hash=yes -o Acquire::Retries=3
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y firefox
fi

# Configure LightDM autologin + x11vnc (:5900) if not already managed on this VM
if [ -d /etc/lightdm ] && [ ! -f /etc/lightdm/lightdm.conf.d/50-agentvm-autologin.conf ] && ! grep -rq 'autologin-user=' /etc/lightdm/ 2>/dev/null; then
  sudo mkdir -p /etc/lightdm/lightdm.conf.d
  sudo tee /etc/lightdm/lightdm.conf.d/50-agentvm-autologin.conf >/dev/null <<EOF
[Seat:*]
autologin-user=$USER
autologin-user-timeout=0
user-session=xfce
EOF
  sudo groupadd -f autologin
  sudo usermod -aG autologin "$USER"
  sudo systemctl enable lightdm >/dev/null 2>&1 || true
  sudo systemctl restart lightdm >/dev/null 2>&1 || true
fi

# macOS Screen Sharing needs VNC authentication even when SSH uses keys.
configure_vnc() {
  local vnc_unit=/etc/systemd/system/x11vnc.service
  local vnc_password="$HOME/.vnc/agentvm-password"
  local vnc_service legacy_service current="" action=start
  vnc_service=$(cat <<EOF
[Unit]
Description=x11vnc server for desktop (:0 -> :5900)
After=display-manager.service

[Service]
Type=simple
User=$USER
Environment=DISPLAY=:0
Environment=XAUTHORITY=$HOME/.Xauthority
ExecStartPre=/bin/bash -c 'for _ in \$(seq 1 30); do [ -r "$HOME/.Xauthority" ] && break; sleep 1; done'
ExecStart=/usr/bin/x11vnc -display :0 -auth $HOME/.Xauthority -forever -shared -passwdfile $vnc_password -rfbport 5900 -noxdamage -xkb
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
  )
  # Only migrate the exact passwordless unit we used to install.
  legacy_service="${vnc_service/-passwdfile $vnc_password/-nopw}"
  if systemctl --user cat x11vnc.service >/dev/null 2>&1; then
    return 0
  fi
  if [ -f "$vnc_unit" ]; then
    current=$(cat "$vnc_unit")
    [[ "$current" == "$legacy_service" || "$current" == "$vnc_service" ]] || return 0
  elif systemctl cat x11vnc.service >/dev/null 2>&1; then
    return 0
  fi

  if [ ! -f "$vnc_password" ]; then
    # Classic VNC only uses eight bytes. Six random bytes encode to eight characters.
    (umask 077; mkdir -p "$HOME/.vnc"; openssl rand -base64 6 > "$vnc_password")
    action=restart
  fi
  chmod 600 "$vnc_password"
  if ! grep -Eq '^[A-Za-z0-9+/]{8}$' "$vnc_password" || [ "$(wc -c < "$vnc_password")" -ne 9 ]; then
    echo "Invalid VNC password file at $vnc_password. Move it aside and rerun setup." >&2
    exit 1
  fi
  if [ "$current" != "$vnc_service" ]; then
    printf '%s\n' "$vnc_service" | sudo tee "$vnc_unit" >/dev/null
    sudo systemctl daemon-reload
    action=restart
  fi
  sudo systemctl enable x11vnc.service
  sudo systemctl "$action" x11vnc.service
  echo "Screen Sharing: run ${VM_NAME:-agentvm} vnc-password on the Mac, then ${VM_NAME:-agentvm} vnc and select Remember password."
}
configure_vnc

if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs
fi

if [ ! -x "$HOME/.bun/bin/bun" ]; then
  curl -fsSL https://bun.sh/install | bash
fi
# The standalone updater rejects a receipt pointing at the previous user's home.
if [ ! -x "$HOME/.local/bin/uv" ] ||
  jq -e --arg bin "$HOME/.local/bin" '.install_layout == "flat" and .install_prefix != $bin' \
    "$HOME/.config/uv/uv-receipt.json" >/dev/null 2>&1; then
  curl -fsSL --retry 3 https://astral.sh/uv/install.sh | sh
fi

sudo tee /etc/apparmor.d/playwright-chromium >/dev/null <<'EOF'
abi <abi/4.0>,
include <tunables/global>

profile playwright-chromium /**/.cache/ms-playwright/*/*/chrome flags=(unconfined) {
  userns,

  include if exists <local/playwright-chromium>
}
EOF
sudo apparmor_parser -r /etc/apparmor.d/playwright-chromium

# Release stale reverse-tunnel sockets quickly if the Mac sleeps or disconnects abruptly,
# and disable SSH password auth once at least one authorized key is installed.
SSHD_TUNNEL_CONF="/etc/ssh/sshd_config.d/99-agentvm-tunnel.conf"
SSHD_DESIRED=$'ClientAliveInterval 15\nClientAliveCountMax 3\n'
SSHD_RELOAD=0
if [ ! -f "$SSHD_TUNNEL_CONF" ] || [ "$(cat "$SSHD_TUNNEL_CONF" 2>/dev/null)" != "$SSHD_DESIRED" ]; then
  printf '%s' "$SSHD_DESIRED" | sudo tee "$SSHD_TUNNEL_CONF" >/dev/null
  SSHD_RELOAD=1
fi
SSHD_AUTH_CONF="/etc/ssh/sshd_config.d/00-agentvm-no-password.conf"
SSHD_AUTH_DESIRED=$'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPubkeyAuthentication yes\n'
if [ -s "$HOME/.ssh/authorized_keys" ] && { [ ! -f "$SSHD_AUTH_CONF" ] || [ "$(cat "$SSHD_AUTH_CONF" 2>/dev/null)" != "$SSHD_AUTH_DESIRED" ]; }; then
  printf '%s' "$SSHD_AUTH_DESIRED" | sudo tee "$SSHD_AUTH_CONF" >/dev/null
  SSHD_RELOAD=1
fi
if [ "$SSHD_RELOAD" -eq 1 ]; then
  sudo sshd -t
  sudo systemctl reload ssh 2>/dev/null || sudo systemctl reload sshd 2>/dev/null || true
fi

if [ "$HARNESSES" = "all" ]; then
  echo "==> 2. Installing Pi, Codex, Grok Build, Claude Code and Antigravity"
  bun install -g --trust @earendil-works/pi-coding-agent @openai/codex agent-browser agentmail-cli
  bun pm -g trust --all >/dev/null 2>&1 || true
  codex --version

  install_harness() {
    local binary="$1" url="$2" installer="$STAGE_DIR/install-$1.sh"
    if ! command -v "$binary" >/dev/null; then
      curl -fsSL --retry 3 "$url" -o "$installer"
      bash "$installer" </dev/null
    fi
    "$binary" --version
  }

  install_harness grok https://grok.com/product/build/install.sh
  install_harness claude https://claude.ai/install.sh
  install_harness agy https://antigravity.google/cli/install.sh
else
  echo "==> 2. Installing Pi (Pi-only mode)"
  bun install -g --trust @earendil-works/pi-coding-agent agent-browser agentmail-cli
  bun pm -g trust --all >/dev/null 2>&1 || true
  if [ -f "$HOME/.bun/install/global/package.json" ] && jq -e '.dependencies["@openai/codex"] != null' "$HOME/.bun/install/global/package.json" >/dev/null 2>&1; then
    bun remove --global @openai/codex || true
  fi
  rm -rf "$HOME/.bun/bin/codex" "$HOME/.local/bin/grok" "$HOME/.local/bin/agent" "$HOME/.local/bin/gork" \
    "$HOME/.local/bin/claude" "$HOME/.local/bin/agy" "$HOME/.grok" "$HOME/.local/share/claude" \
    "$HOME/.claude" "$HOME/.codex" "$HOME/.gemini"
  if [ -f "$HOME/.bashrc" ] && grep -q "# >>> grok installer >>>" "$HOME/.bashrc"; then
    sed -i "/# >>> grok installer >>>/,/# <<< grok installer <<</d" "$HOME/.bashrc"
  fi
fi

echo "==> 3. Installing/updating cua-driver and T3 Code"

if ! command -v cua-driver >/dev/null 2>&1; then
  CUA_DRIVER_NO_MODIFY_PATH=1 CUA_DRIVER_NO_CONNECT=1 CUA_DRIVER_NO_TEST=1 \
    bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"
fi
cua-driver telemetry disable >/dev/null 2>&1 || true
cua-driver update --apply >/dev/null 2>&1 || true
cua-driver telemetry disable >/dev/null 2>&1 || true

if ! command -v t3 >/dev/null 2>&1; then
  curl -fsSL https://t3.codes/install.sh | sh
fi
t3 update --yes >/dev/null 2>&1 || t3 update >/dev/null 2>&1 || true
sudo loginctl enable-linger "$USER" >/dev/null 2>&1 || true
if [ -f "$HOME/.config/systemd/user/t3code.service" ] && ! grep -q "T3CODE_HOME=$HOME/.t3" "$HOME/.config/systemd/user/t3code.service" 2>/dev/null; then
  OLD_T3_HOME="$(sed -n 's/^Environment=T3CODE_HOME=//p' "$HOME/.config/systemd/user/t3code.service" | head -n 1 || true)"
  if [ -n "$OLD_T3_HOME" ]; then
    t3 service uninstall --base-dir "$OLD_T3_HOME" >/dev/null 2>&1 || true
  fi
  if [ -f "$HOME/.config/systemd/user/t3code.service" ]; then
    systemctl --user disable --now t3code.service >/dev/null 2>&1 || true
    rm -f "$HOME/.config/systemd/user/t3code.service"
    systemctl --user daemon-reload
    systemctl --user reset-failed t3code.service >/dev/null 2>&1 || true
  fi
fi
if [ ! -f "$HOME/.config/systemd/user/t3code.service" ]; then
  t3 service install
fi
T3_REAL="$(readlink -f "$(command -v t3)" 2>/dev/null || command -v t3)"
if [ -x "$T3_REAL" ]; then
  sudo "$T3_REAL" browser setup >/dev/null 2>&1 || true
fi

echo "==> 4. Configuring Linux accessibility & browser environment"
CHROME_BIN="$(find "$HOME/.cache/ms-playwright" -maxdepth 3 -path '*/chrome-linux*/chrome' 2>/dev/null | sort -V | tail -n 1 || true)"
if [ -z "$CHROME_BIN" ]; then
  bunx playwright@latest install chromium
  CHROME_BIN="$(find "$HOME/.cache/ms-playwright" -maxdepth 3 -path '*/chrome-linux*/chrome' 2>/dev/null | sort -V | tail -n 1 || true)"
fi
CHROME_LINK=""
if [ -n "$CHROME_BIN" ] && [ -x "$CHROME_BIN" ]; then
  mkdir -p "$HOME/.local/bin"
  # VMs set up before January 1, 2027 have a link here, and install would write through it.
  rm -f "$HOME/.local/bin/agentvm-chromium"
  install -m 755 "$STAGE_DIR/templates/agentvm-chromium" "$HOME/.local/bin/agentvm-chromium"
  CHROME_LINK="$HOME/.local/bin/agentvm-chromium"
fi
mkdir -p "$HOME/.local/bin" "$HOME/.local/share/agent-browser/profile" "$HOME/.local/share/agent-browser/firefox-profile"
install -m 644 "$STAGE_DIR/templates/agentvm-shell-env.sh" "$HOME/.local/bin/agentvm-shell-env.sh"
SHELL_ENV_FILE="$HOME/.local/bin/agentvm-shell-env.sh"

for kv in \
  "BASH_ENV=$SHELL_ENV_FILE" \
  "DISPLAY=:0" \
  "XAUTHORITY=$HOME/.Xauthority" \
  "ACCESSIBILITY_ENABLED=1" \
  "QT_LINUX_ACCESSIBILITY_ALWAYS_ON=1" \
  "GTK_MODULES=gail:atk-bridge" \
  "NO_AT_BRIDGE=0" \
  "AGENT_BROWSER_PROFILE=$HOME/.local/share/agent-browser/profile" \
  ${CHROME_LINK:+"AGENT_BROWSER_EXECUTABLE_PATH=$CHROME_LINK"}; do
  key="${kv%%=*}"
  if grep -q "^${key}=" /etc/environment 2>/dev/null; then
    sudo sed -i "s|^${key}=.*|${kv}|" /etc/environment
  else
    echo "$kv" | sudo tee -a /etc/environment >/dev/null
  fi
done

cat > "$HOME/.xsessionrc" <<EOF
export BASH_ENV="$SHELL_ENV_FILE"
source "$SHELL_ENV_FILE"
EOF

# xfwm4's Alt+scroll desktop zoom fires from macOS Screen Sharing (Option is sent as Alt) and
# from agents scrolling with a modifier held, leaving the desktop magnified and tracking the pointer.
DISPLAY=:0 XAUTHORITY="$HOME/.Xauthority" xfconf-query -c xfwm4 -p /general/zoom_desktop -n -t bool -s false 2>/dev/null || true

# Load agentvm-shell-env.sh and export BASH_ENV in interactive/login shells.
# Ubuntu's bash sources ~/.bashrc instead of $BASH_ENV for the non-interactive shells
# sshd spawns (that's how `agentvm run` and remote tool calls execute), and stock
# ~/.bashrc returns at its non-interactive guard — so the block goes at the TOP of
# ~/.bashrc, before that guard, not appended at the end.
MARKER_START="# >>> vm-driver env >>>"
MARKER_END="# <<< vm-driver env <<<"
for rc in "$HOME/.bashrc" "$HOME/.profile"; do
  touch "$rc"
  if grep -q "$MARKER_START" "$rc"; then
    sed -i "/$MARKER_START/,/$MARKER_END/d" "$rc"
  fi
  if [ "$rc" = "$HOME/.bashrc" ]; then
    { printf '%s\nexport BASH_ENV="%s"\nsource "%s"\n%s\n' "$MARKER_START" "$SHELL_ENV_FILE" "$SHELL_ENV_FILE" "$MARKER_END"; cat "$rc"; } > "$rc.new" && mv "$rc.new" "$rc"
  else
    cat >> "$rc" <<EOF
$MARKER_START
export BASH_ENV="$SHELL_ENV_FILE"
source "$SHELL_ENV_FILE"
$MARKER_END
EOF
  fi
done

echo "==> 5. Seeding ~/assistant (local-only git repo, preserving existing files)"
mkdir -p "$HOME/assistant"
cp -r --update=none "$STAGE_DIR/templates/assistant/." "$HOME/assistant/"
touch "$HOME/assistant/.env"
chmod 600 "$HOME/assistant/.env"

link_default() {
  local source="$1" target="$2"
  if [ ! -e "$target" ] && [ ! -L "$target" ]; then
    mkdir -p "$(dirname "$target")"
    ln -s "$source" "$target"
  fi
}

if [ "$HARNESSES" = "pi" ] && [ -L "$HOME/assistant/CLAUDE.md" ]; then
  rm -f "$HOME/assistant/CLAUDE.md"
fi

link_default "$HOME/assistant/skills" "$HOME/.agents/skills"
if [ "$HARNESSES" = "all" ]; then
  for skills in .claude/skills .gemini/config/skills; do
    link_default "$HOME/assistant/skills" "$HOME/$skills"
  done
fi

# Also install cua-driver's skill pack into ~/assistant/skills/cua-driver if missing
if [ ! -d "$HOME/.cua-driver/skills/cua-driver" ] && command -v cua-driver >/dev/null 2>&1; then
  cua-driver skills install >/dev/null 2>&1 || true
fi
if [ -d "$HOME/.cua-driver/skills/cua-driver" ] && [ ! -e "$HOME/assistant/skills/cua-driver" ]; then
  ln -sfn "$HOME/.cua-driver/skills/cua-driver" "$HOME/assistant/skills/cua-driver"
fi

cd "$HOME/assistant"
if [ ! -d .git ]; then
  git init -b main
  git config user.name "Assistant"
  git config user.email "assistant@agentvm.local"
fi
# Safety: ensure zero git remotes ever exist on ~/assistant
for r in $(git remote); do
  git remote remove "$r"
done
if ! git rev-parse --verify HEAD >/dev/null 2>&1; then
  git add -A
  git commit -m "chore: initialize assistant workstation"
fi

echo "==> 6. Configuring agent instructions, Pi and T3 Code"
mkdir -p "$HOME/.pi/agent/extensions" "$HOME/.t3/userdata" "$HOME/.config/systemd/user/t3code.service.d" "$HOME/.local/bin"
node - "$STAGE_DIR/templates/global-AGENTS.md" "$HOME/.pi/agent/AGENTS.md" <<'EOF'
const fs = require("fs");
const [tmplPath, targetPath] = process.argv.slice(2);
const START = "<!-- vm-driver:start — managed by vm-driver/setup.ts; put VM-local notes below vm-driver:end -->";
const END = "<!-- vm-driver:end -->";
const block = `${START}\n${fs.readFileSync(tmplPath, "utf8").trimEnd()}\n${END}`;
let next;
if (!fs.existsSync(targetPath)) {
  next = `${block}\n`;
} else {
  const cur = fs.readFileSync(targetPath, "utf8");
  const marked = /<!-- vm-driver:start[^\n]*-->[\s\S]*?<!-- vm-driver:end -->/;
  const legacy = /^# Dedicated AI Development VM\r?\n[\s\S]*?(?=(?:\r?\n){1,2}## (?!Blanket Full Permissions\b)|$)/;
  if (marked.test(cur)) {
    next = cur.replace(marked, () => block);
  } else if (legacy.test(cur)) {
    next = cur.replace(legacy, () => block);
  } else {
    next = `${block}\n\n${cur.replace(/^\r?\n+/, "")}`;
  }
}
fs.writeFileSync(targetPath, next.replace(/\n*$/, "\n"), "utf8");
EOF
link_default "$HOME/.pi/agent/AGENTS.md" "$HOME/AGENTS.md"
if [ "$HARNESSES" = "all" ]; then
  for instructions in .codex/AGENTS.md .claude/CLAUDE.md .grok/AGENTS.md .gemini/GEMINI.md; do
    link_default "$HOME/.pi/agent/AGENTS.md" "$HOME/$instructions"
  done
  # Claude Code deletes transcripts after 30 days by default. Keep a year, or longer if this VM already does.
  CLAUDE_SETTINGS="$HOME/.claude/settings.json"
  [ -f "$CLAUDE_SETTINGS" ] || echo '{}' > "$CLAUDE_SETTINGS"
  jq '.cleanupPeriodDays = ([.cleanupPeriodDays // 0, 365] | max)' "$CLAUDE_SETTINGS" > "$CLAUDE_SETTINGS.tmp"
  mv "$CLAUDE_SETTINGS.tmp" "$CLAUDE_SETTINGS"
fi
sed "s|/home/admin|$HOME|g" "$STAGE_DIR/templates/pi-settings.json" > "$HOME/.pi/agent/settings.json"
# Retire the stock standalone Exa server without touching custom servers or credentials.
if [ -f "$HOME/.pi/agent/mcp.json" ] && jq -e '
  .mcpServers.exa | .url == "https://mcp.exa.ai/mcp" and
    (keys - ["url", "description", "exposure"] == [])
' "$HOME/.pi/agent/mcp.json" >/dev/null; then
  pi mcp remove exa
fi
cp "$STAGE_DIR/templates/loop-police.json" "$HOME/.pi/agent/loop-police.json"
cp "$STAGE_DIR/templates/pi-extensions/"*.ts "$HOME/.pi/agent/extensions/"
pi update --extensions >/dev/null 2>&1 || true
if [ -d "$HOME/.pi/agent/npm/node_modules/pi-loop-police/extensions" ]; then
  cp "$HOME/.pi/agent/loop-police.json" "$HOME/.pi/agent/npm/node_modules/pi-loop-police/extensions/loop-police.json"
fi
install -m 755 "$STAGE_DIR/templates/agentvm-sync-pi-models.ts" "$HOME/.local/bin/agentvm-sync-pi-models"
"$HOME/.local/bin/agentvm-sync-pi-models"

T3_SETTINGS="$HOME/.t3/userdata/settings.json"
T3_CURRENT=/dev/null
if [ -f "$T3_SETTINGS" ]; then T3_CURRENT="$T3_SETTINGS"; fi
T3_NEXT="$(mktemp "$T3_SETTINGS.XXXXXX")"
# Keep provider accounts and local preferences while enforcing the VM's harness mode on upgrades.
if [ "$HARNESSES" = "all" ]; then
  sed "s|/home/admin|$HOME|g" "$STAGE_DIR/templates/t3-settings.json" |
    jq -es '.[0] as $template | $template * (.[1] // {}) |
      .providerInstances *= ($template.providerInstances | with_entries(select(.value.enabled))) |
      del(.providerInstances.grok | select(. == {driver: "grok", enabled: false}))' - "$T3_CURRENT" > "$T3_NEXT"
else
  sed "s|/home/admin|$HOME|g" "$STAGE_DIR/templates/t3-settings.json" |
    jq -es '.[0] as $template | $template * (.[1] // {}) |
      .providerInstances.pi *= $template.providerInstances.pi |
      .providerInstances.claudeAgent.enabled = false |
      .providerInstances.codex.enabled = false |
      .providerInstances.cursor.enabled = false |
      .providerInstances.antigravity.enabled = false |
      del(.providerInstances.grok | select(. == {driver: "grok", enabled: false}))' - "$T3_CURRENT" > "$T3_NEXT"
fi
mv "$T3_NEXT" "$T3_SETTINGS"
rm -f "$HOME/.t3/caches/"{pi,codex,cursor,claudeAgent,antigravity}.json

cat > "$HOME/.config/systemd/user/t3code.service.d/override.conf" <<EOF
[Service]
Environment=BASH_ENV=$SHELL_ENV_FILE
Environment=DISPLAY=:0
Environment=XAUTHORITY=$HOME/.Xauthority
Environment=PATH=$HOME/.bun/bin:$HOME/.local/bin:$HOME/assistant/scripts:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
Environment=ACCESSIBILITY_ENABLED=1
Environment=QT_LINUX_ACCESSIBILITY_ALWAYS_ON=1
Environment=GTK_MODULES=gail:atk-bridge
Environment=NO_AT_BRIDGE=0
Environment=AGENT_BROWSER_PROFILE=$HOME/.local/share/agent-browser/profile
${CHROME_LINK:+Environment=AGENT_BROWSER_EXECUTABLE_PATH=$CHROME_LINK}
EnvironmentFile=-$HOME/assistant/.env
EOF

cat > "$HOME/.config/systemd/user/cua-driver.service" <<EOF
[Unit]
Description=Cua Driver daemon (agentvm)
After=graphical-session.target

[Service]
Type=simple
Environment=DISPLAY=:0
Environment=XAUTHORITY=$HOME/.Xauthority
Environment=ACCESSIBILITY_ENABLED=1
Environment=QT_LINUX_ACCESSIBILITY_ALWAYS_ON=1
Environment=GTK_MODULES=gail:atk-bridge
Environment=NO_AT_BRIDGE=0
ExecStart=$HOME/.local/bin/cua-driver serve
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
EOF

# Daily unattended tool & system auto-updater
mkdir -p "$HOME/.local/bin"
install -m 755 "$STAGE_DIR/templates/agentvm-update.sh" "$HOME/.local/bin/agentvm-update"

cat > "$HOME/.config/systemd/user/agentvm-update.service" <<EOF
[Unit]
Description=Daily unattended update of all agentvm tools and packages
After=network-online.target

[Service]
Type=oneshot
ExecStart=$HOME/.local/bin/agentvm-update
EOF

cat > "$HOME/.config/systemd/user/agentvm-update.timer" <<'EOF'
[Unit]
Description=Daily unattended tool update timer (agentvm)

[Timer]
OnCalendar=*-*-* 09:00:00
RandomizedDelaySec=15m
Persistent=true

[Install]
WantedBy=timers.target
EOF

# Remove old desktop autostart so systemd solely manages cua-driver
rm -f "$HOME/.config/autostart/cua-driver.desktop"
cua-driver stop >/dev/null 2>&1 || true

systemctl --user daemon-reload
systemctl --user enable --now cua-driver.service
systemctl --user enable --now agentvm-update.timer
systemctl --user restart t3code.service

# Wait for T3 server on :3773, name the environment, and register ~/assistant as default project
if ! curl -fs --retry 20 --retry-delay 1 --retry-connrefused --max-time 2 \
  http://127.0.0.1:3773/.well-known/t3/environment >/dev/null; then
  echo "T3 Code did not start. Check journalctl --user -u t3code.service." >&2
  exit 1
fi

if [ -n "$VM_NAME" ]; then
  t3 environment name "$VM_NAME" >/dev/null 2>&1 || true
fi
t3 project add "$HOME/assistant" --title "Assistant" >/dev/null 2>&1 || t3 project add "$HOME/assistant" >/dev/null 2>&1 || true

echo "==> VM provisioning complete"
echo "    pi: $(pi --version)"
echo "    agent-browser: $(agent-browser --version)"
echo "    agentmail: $(agentmail --version)"
echo "    cua-driver: $(cua-driver --version)"
echo "    t3: $(t3 --version)"
