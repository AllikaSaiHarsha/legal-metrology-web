#!/usr/bin/env bash
# Simulate the complete public edge on an isolated GitHub-hosted runner.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]] || exit 1
cd "$(dirname "$0")"
host=$(bash render-proxy.sh host)
[[ $host == rounds-ci.example.org ]] || exit 1
tmp=$(mktemp -d)
trap 'docker stop rounds-https-check >/dev/null 2>&1 || true' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$host" \
  -addext "subjectAltName=DNS:$host" -keyout "$tmp/privkey.pem" -out "$tmp/fullchain.pem" 2>/dev/null
bash render-proxy.sh http > "$tmp/default.conf"
bash render-proxy.sh https >> "$tmp/default.conf"
docker run --rm --network host -d --name rounds-https-check \
  -v "$tmp/default.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$tmp:/etc/letsencrypt/live/legalmetrics:ro" \
  nginx:stable-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce
curl --noproxy '*' --retry 8 --retry-all-errors --retry-delay 1 -fsS \
  --cacert "$tmp/fullchain.pem" --resolve "$host:443:127.0.0.1" "https://$host/login" -o /dev/null
docker run --rm --network host --add-host "$host:127.0.0.1" \
  -v "$tmp/fullchain.pem:/trust.pem:ro" -v "$PWD/smoke.mjs:/smoke.mjs:ro" \
  -e NODE_EXTRA_CA_CERTS=/trust.pem -e GITHUB_ACTIONS=true -e ROUNDS_SETUP_EMAIL -e ROUNDS_SETUP_PASSWORD \
  node:22-bookworm-slim node /smoke.mjs
