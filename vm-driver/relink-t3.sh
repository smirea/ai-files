#!/usr/bin/env bash
# Links agentvm into this Mac's T3 Code over the local SSH tunnel and renews before the 30-day expiry.
set -euo pipefail

LOCAL_PORT="${AGENTVM_T3_PORT:-13773}"
TUNNEL_URL="http://127.0.0.1:${LOCAL_PORT}"
RENEW_DAYS="${AGENTVM_RELINK_DAYS:-10}"
FORCE=0
DRY_RUN=0

usage() {
  cat <<EOF
usage: relink-t3.sh [--force] [--dry-run]

Links agentvm's T3 Code server ($TUNNEL_URL) to this Mac's T3 Code, renewing whenever
the link is missing, unreachable, or has fewer than $RENEW_DAYS days left.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 1 ;;
  esac
  shift
done

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd -P)"
AGENTVM="$SCRIPT_DIR/agentvm"

# Wait briefly for the local tunnel to answer
for _ in $(seq 1 15); do
  if curl -fsS -m 2 "$TUNNEL_URL/" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS -m 2 "$TUNNEL_URL/" >/dev/null 2>&1; then
  echo "relink-t3: $TUNNEL_URL is not answering (check: agentvm tunnel)" >&2
  exit 1
fi

links_json="$(t3 environment list --json 2>/dev/null || echo '[]')"
need_relink=0

if [ "$FORCE" -eq 1 ]; then
  need_relink=1
else
  existing="$(printf '%s' "$links_json" | jq -c --arg u "$TUNNEL_URL" '.[] | select((.urls // []) | index($u) != null)' | head -n 1 || true)"
  if [ -z "$existing" ]; then
    need_relink=1
  else
    status="$(printf '%s' "$existing" | jq -r '.status // ""')"
    expires_at="$(printf '%s' "$existing" | jq -r '.expiresAt // ""')"
    if [ "$status" != "reachable" ] || [ -z "$expires_at" ]; then
      need_relink=1
    else
      days_left="$(bun -e 'const ms = Date.parse(process.argv[1]) - Date.now(); console.log(Math.floor(ms / 86400000));' "$expires_at")"
      if [ "$days_left" -lt "$RENEW_DAYS" ]; then
        need_relink=1
      else
        echo "relink-t3: $TUNNEL_URL is reachable with ${days_left}d remaining — skipping"
        exit 0
      fi
    fi
  fi
fi

if [ "$DRY_RUN" -eq 1 ]; then
  echo "relink-t3: [dry-run] would mint a pairing code on agentvm and link $TUNNEL_URL"
  exit 0
fi

# Strip ANSI escapes from `t3 pair` output and extract the pairing token
pair_out="$("$AGENTVM" ssh 't3 pair --ttl 15m --label "MacBook"' | perl -pe 's/\e\[[0-9;]*[a-zA-Z]//g')"
code="$(printf '%s\n' "$pair_out" | sed -nE 's/^Token:[[:space:]]+([A-Za-z0-9._-]+).*/\1/p' | head -n 1 || true)"
if [ -z "$code" ]; then
  code="$(printf '%s\n' "$pair_out" | sed -nE 's/.*[#?&]token=([A-Za-z0-9._-]+).*/\1/p' | head -n 1 || true)"
fi
[ -n "$code" ] || { echo "relink-t3: failed to parse pairing token from t3 pair output:" >&2; printf '%s\n' "$pair_out" >&2; exit 1; }

t3 environment link "$TUNNEL_URL" --pairing-code "$code" --access full-access
echo "relink-t3: linked $TUNNEL_URL"
