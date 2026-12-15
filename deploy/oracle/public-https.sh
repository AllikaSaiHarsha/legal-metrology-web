#!/usr/bin/env bash
# Run as the operator on a fresh dedicated Ubuntu VM. Review Certbot's prompts.
set -euo pipefail
cd "$(dirname "$0")"
[[ -f .initialized ]] || { echo "Initialize the new workspace first."; exit 1; }
host=$(bash render-proxy.sh host)
curl -fsS "http://127.0.0.1:${ROUNDS_GATEWAY_PORT:-8180}/login" -o /dev/null
command -v nginx >/dev/null || { echo "Install Nginx first."; exit 1; }
certbot=$(command -v certbot)
version=$("$certbot" --version | awk '{print $2}')
dpkg --compare-versions "$version" ge 5.4 || { echo "Use Certbot 5.4 or newer."; exit 1; }
args=(-d "$host")
if [[ $host =~ ^[0-9.]+$ ]]; then
  args=(--preferred-profile shortlived --ip-address "$host")
fi
# Certbot renewal timers need an executable deploy hook after every renewal.
# Do not change unrelated Nginx sites or existing certificates.
site=/etc/nginx/conf.d
hook=/etc/letsencrypt/renewal-hooks/deploy/rounds-nginx
tmp=$(mktemp -d)
trap 'rm -f "$tmp/http" "$tmp/https" "$tmp/reload"; rmdir "$tmp"' EXIT
bash render-proxy.sh http > "$tmp/http"
bash render-proxy.sh https > "$tmp/https"
cat > "$tmp/reload" <<'HOOK'
#!/bin/sh
if [ "$RENEWED_LINEAGE" = /etc/letsencrypt/live/legalmetrics ]; then
  /usr/sbin/nginx -t && /usr/bin/systemctl reload nginx
fi
HOOK
install_new() {
  if sudo test -e "$2"; then
    sudo cmp -s "$1" "$2" || { echo "Existing $2 differs. Review it manually."; exit 1; }
  else
    sudo install -o root -g root -m "$3" "$1" "$2"
  fi
}
sudo install -d -m 0755 /var/www/rounds-acme /etc/letsencrypt/renewal-hooks/deploy
install_new "$tmp/http" "$site/legalmetrics-http.conf" 0644
sudo nginx -t
sudo systemctl reload nginx
sudo "$certbot" certonly --webroot -w /var/www/rounds-acme --cert-name legalmetrics "${args[@]}"
install_new "$tmp/reload" "$hook" 0755
install_new "$tmp/https" "$site/legalmetrics-https.conf" 0644
sudo nginx -t
sudo systemctl reload nginx
curl -fsS --resolve "$host:443:127.0.0.1" "https://$host/login" -o /dev/null
if ! systemctl is-active --quiet snap.certbot.renew.timer && ! systemctl is-active --quiet certbot.timer; then
  echo "Automatic renewal timer is inactive. Enable it before using this service."
  exit 1
fi
sudo "$certbot" renew --cert-name legalmetrics --dry-run --run-deploy-hooks
echo "Local HTTPS and renewal checks passed. Verify https://$host from a separate network."
