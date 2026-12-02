#!/usr/bin/env bash
# Keeps a stable SSH tunnel alive across VM DHCP IP changes:
#   -L 127.0.0.1:13773 -> agentvm:3773  (Mac T3 Code -> agentvm T3 server)
#   -R 127.0.0.1:11234 -> Mac:11234     (agentvm OpenCode -> Mac LM Studio allowlist proxy)
set -euo pipefail

VM_NAME="${AGENTVM_NAME:-agentvm}"
LOCAL_PORT="${AGENTVM_T3_PORT:-13773}"
REMOTE_PORT="${AGENTVM_T3_REMOTE_PORT:-3773}"
LMSTUDIO_LOCAL_PORT="${AGENTVM_LMSTUDIO_PROXY_PORT:-11234}"
LMSTUDIO_REMOTE_PORT="${AGENTVM_LMSTUDIO_REMOTE_PORT:-11234}"
KEY="${AGENTVM_KEY:-}"

if [ -z "$KEY" ]; then
  for k in "$HOME/.ssh/id_rsa_ai" "$HOME/.ssh/id_ed25519" "$HOME/.ssh/id_rsa"; do
    [ -r "$k" ] && { KEY=$k; break; }
  done
fi
[ -n "$KEY" ] && [ -r "$KEY" ] || { echo "tunnel.sh: no readable ssh key" >&2; exit 1; }

TART="$(command -v tart 2>/dev/null || echo /Applications/tart.app/Contents/MacOS/tart)"
ip=""
for _ in $(seq 1 30); do
  ip="$("$TART" ip "$VM_NAME" 2>/dev/null || true)"
  [ -n "$ip" ] && break
  sleep 2
done
[ -n "$ip" ] || { echo "tunnel.sh: $VM_NAME has no IP yet" >&2; exit 1; }

exec ssh -N \
  -o StrictHostKeyChecking=accept-new \
  -o UserKnownHostsFile="$HOME/.ssh/known_hosts_agentvm" \
  -o LogLevel=ERROR \
  -o BatchMode=yes \
  -o ConnectTimeout=5 \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=15 \
  -o ServerAliveCountMax=3 \
  -i "$KEY" \
  -L "127.0.0.1:${LOCAL_PORT}:127.0.0.1:${REMOTE_PORT}" \
  -R "127.0.0.1:${LMSTUDIO_REMOTE_PORT}:127.0.0.1:${LMSTUDIO_LOCAL_PORT}" \
  "admin@${ip}"
