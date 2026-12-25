#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
for chat in $(scripts/chats.sh | jq -r '.[].slug'); do
	scripts/chats.sh "$chat" > "backups/$chat.json"
done
