#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
host=$(sed -n 's/^ROUNDS_TLS_HOST=//p' .env)
port=${ROUNDS_GATEWAY_PORT:-8180}
[[ "$host" =~ ^[a-z0-9][a-z0-9.-]+$ && "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ]] || exit 1
case "${1:-}" in
  http|https) sed -e "s/__HOST__/$host/g" -e "s/__PORT__/$port/g" "$1.conf.in" ;;
  host) printf '%s\n' "$host" ;;
  *) exit 1 ;;
esac
