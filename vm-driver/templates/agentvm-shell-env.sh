#!/usr/bin/env bash
# Sourced automatically by interactive shells and non-interactive bash via BASH_ENV
# so agents and scripts never need manual env/path/display/secret setup.
export PATH="$HOME/.bun/bin:$HOME/.local/bin:$HOME/assistant/scripts:$PATH"
export DISPLAY="${DISPLAY:-:0}"
export XAUTHORITY="${XAUTHORITY:-$HOME/.Xauthority}"
export ACCESSIBILITY_ENABLED=1
export QT_LINUX_ACCESSIBILITY_ALWAYS_ON=1
export GTK_MODULES=gail:atk-bridge
export NO_AT_BRIDGE=0
export AGENT_BROWSER_PROFILE="$HOME/.local/share/agent-browser/profile"
if [ -x "$HOME/.local/bin/agentvm-chromium" ]; then
  export AGENT_BROWSER_EXECUTABLE_PATH="$HOME/.local/bin/agentvm-chromium"
fi
if [ -f "$HOME/assistant/.env" ]; then
  set -a
  source "$HOME/assistant/.env"
  set +a
fi
