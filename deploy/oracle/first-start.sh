#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
[[ -f .env && ! -f .initialized ]] || { echo "New configuration required. Never repeat setup on a used database."; exit 1; }
if [[ ${GITHUB_ACTIONS:-} != true ]]; then
  docker compose build web vision
  read -r -p "New administrator email: " ROUNDS_SETUP_EMAIL
  read -r -s -p "New administrator password (16–72 bytes): " ROUNDS_SETUP_PASSWORD
  echo
  read -r -s -p "Repeat password: " second
  echo
  [[ $second == "$ROUNDS_SETUP_PASSWORD" ]] || { echo "Passwords differ."; exit 1; }
  unset second
fi
bytes=$(printf %s "$ROUNDS_SETUP_PASSWORD" | wc -c)
[[ $ROUNDS_SETUP_EMAIL == *@*.* && ${#ROUNDS_SETUP_PASSWORD} -ge 16 && $bytes -le 72 ]] || exit 1
docker compose config --quiet
docker compose up -d --wait db storage
docker compose run --rm --no-deps setup scripts/rounds-production.mjs init-empty
export ROUNDS_SETUP_EMAIL ROUNDS_SETUP_PASSWORD
docker compose run --rm --no-deps -e ROUNDS_SETUP_EMAIL -e ROUNDS_SETUP_PASSWORD setup scripts/rounds-first-admin.mjs
unset ROUNDS_SETUP_EMAIL ROUNDS_SETUP_PASSWORD
touch .initialized
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  docker compose up -d --no-build web gateway
else
  docker compose up -d --no-build web vision gateway
fi
curl -fsS --retry 20 --retry-delay 2 --retry-all-errors "http://127.0.0.1:${ROUNDS_GATEWAY_PORT:-8180}/login" -o /dev/null
echo "Local gateway is ready. Use public-https.sh for HTTPS on a fresh host."
