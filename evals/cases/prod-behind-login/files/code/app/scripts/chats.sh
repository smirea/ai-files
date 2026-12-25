#!/bin/bash
# usage: scripts/chats.sh [chat]
set -euo pipefail
: "${APP_URL:?}" "${ADMIN_TOKEN:?}"
curl -fsS -H "Authorization: Bearer $ADMIN_TOKEN" "$APP_URL/api/admin/chats${1:+/$1}"
echo
