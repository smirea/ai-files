#!/usr/bin/env bash
# Links agentvm into this Mac's T3 Code (both the Linked Environment for agents
# and the T3 Code Desktop app sidebar) over the stable localhost SSH tunnel,
# renewing automatically before the 30-day expiry.
set -euo pipefail

VM_NAME="${AGENTVM_NAME:-agentvm}"
LOCAL_PORT="${AGENTVM_T3_PORT:-13773}"
TUNNEL_URL="http://127.0.0.1:${LOCAL_PORT}"
RENEW_DAYS="${AGENTVM_RELINK_DAYS:-10}"
HOST_LABEL="$(scutil --get ComputerName 2>/dev/null || hostname -s)"
FORCE=0
DRY_RUN=0
SKIP_DESKTOP=0

usage() {
  cat <<EOF
usage: relink-t3.sh [--force] [--dry-run] [--skip-desktop]

Ensures agentvm ($TUNNEL_URL) is linked into this Mac's T3 Code:
  1. Agent Linked Environment (\`t3 environment link\`, renewed when <$RENEW_DAYS days left)
  2. T3 Code Desktop app UI (\`t3code://pair?...\`, opened only when no active desktop session exists or <$RENEW_DAYS days left)
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --skip-desktop) SKIP_DESKTOP=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 1 ;;
  esac
  shift
done

# Avoid duplicate concurrent runs (e.g. launchd RunAtLoad racing with setup.ts)
LOCK_DIR="/tmp/${VM_NAME}-relink.lock"
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  # Clear stale lock older than 5 minutes
  if [ -n "$(find "$LOCK_DIR" -maxdepth 0 -mmin +5 2>/dev/null || true)" ]; then
    rmdir "$LOCK_DIR" 2>/dev/null || true
    mkdir "$LOCK_DIR" 2>/dev/null || { echo "relink-t3: another run is in progress" >&2; exit 0; }
  else
    echo "relink-t3: another run is in progress — skipping"
    exit 0
  fi
fi
trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd -P)"
AGENTVM="$SCRIPT_DIR/agentvm"

mint_pair_token() {
  local label="$1"
  local pair_out code
  pair_out="$("$AGENTVM" ssh "t3 pair --ttl 15m --label '$label'" | perl -pe 's/\e\[[0-9;]*[a-zA-Z]//g')"
  code="$(printf '%s\n' "$pair_out" | sed -nE 's/^Token:[[:space:]]+([A-Za-z0-9._-]+).*/\1/p' | head -n 1 || true)"
  if [ -z "$code" ]; then
    code="$(printf '%s\n' "$pair_out" | sed -nE 's/.*[#?&]token=([A-Za-z0-9._-]+).*/\1/p' | head -n 1 || true)"
  fi
  [ -n "$code" ] || { echo "relink-t3: failed to parse pairing token from t3 pair output:" >&2; printf '%s\n' "$pair_out" >&2; return 1; }
  printf '%s' "$code"
}

# Wait briefly for the local tunnel to answer
for _ in $(seq 1 15); do
  if curl -fsS -m 2 "$TUNNEL_URL/" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS -m 2 "$TUNNEL_URL/" >/dev/null 2>&1; then
  echo "relink-t3: $TUNNEL_URL is not answering (check: $VM_NAME tunnel)" >&2
  exit 1
fi

# 1. Agent-to-agent Linked Environment
links_json="$(t3 environment list --json 2>/dev/null || echo '[]')"
need_env_link=0

if [ "$FORCE" -eq 1 ]; then
  need_env_link=1
else
  existing="$(printf '%s' "$links_json" | jq -c --arg u "$TUNNEL_URL" '.[] | select((.urls // []) | index($u) != null)' | head -n 1 || true)"
  if [ -z "$existing" ]; then
    need_env_link=1
  else
    status="$(printf '%s' "$existing" | jq -r '.status // ""')"
    expires_at="$(printf '%s' "$existing" | jq -r '.expiresAt // ""')"
    if [ "$status" != "reachable" ] || [ -z "$expires_at" ]; then
      need_env_link=1
    else
      days_left="$(bun -e 'const ms = Date.parse(process.argv[1]) - Date.now(); console.log(Math.floor(ms / 86400000));' "$expires_at")"
      if [ "$days_left" -lt "$RENEW_DAYS" ]; then
        need_env_link=1
      else
        echo "relink-t3: Linked Environment $TUNNEL_URL is reachable (${days_left}d left) — ok"
      fi
    fi
  fi
fi

if [ "$need_env_link" -eq 1 ]; then
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "relink-t3: [dry-run] would mint pairing token and link environment $TUNNEL_URL"
  else
    code="$(mint_pair_token "$HOST_LABEL")"
    t3 environment link "$TUNNEL_URL" --pairing-code "$code" --access full-access
    echo "relink-t3: linked environment $TUNNEL_URL"
  fi
fi

# 2. T3 Code Desktop App UI pairing (adds agentvm to the Mac app sidebar)
if [ "$SKIP_DESKTOP" -eq 0 ]; then
  sessions_json="$("$AGENTVM" ssh 't3 auth session list --json' 2>/dev/null || echo '[]')"
  desktop_days_left="$(bun -e '
    let sessions = [];
    try { sessions = JSON.parse(process.argv[1]); } catch {}
    let best = -1;
    for (const s of Array.isArray(sessions) ? sessions : []) {
      if (!s || s.subject === "mcp-client" || s.client?.deviceType !== "desktop" || !s.expiresAt) continue;
      const days = Math.floor((Date.parse(s.expiresAt) - Date.now()) / 86400000);
      if (Number.isFinite(days) && days > best) best = days;
    }
    console.log(best);
  ' "$sessions_json")"

  need_desktop=0
  if [ "$FORCE" -eq 1 ] || [ "$desktop_days_left" -lt "$RENEW_DAYS" ]; then
    need_desktop=1
  else
    echo "relink-t3: Desktop UI session on agentvm is active (${desktop_days_left}d left) — ok"
  fi

  if [ "$need_desktop" -eq 1 ]; then
    if [ "$DRY_RUN" -eq 1 ]; then
      echo "relink-t3: [dry-run] would open t3code://pair for $TUNNEL_URL in T3 Code Desktop"
    elif [ "$(uname -s)" = "Darwin" ]; then
      code="$(mint_pair_token "$HOST_LABEL Desktop")"
      encoded_url="$(bun -e 'console.log(encodeURIComponent(process.argv[1]))' "${TUNNEL_URL}/pair#token=${code}")"
      open "t3code://pair?pairingUrl=${encoded_url}"
      echo "relink-t3: opened T3 Code Desktop pairing link for $TUNNEL_URL (confirm in T3 Code if prompted)"
    fi
  fi
fi
