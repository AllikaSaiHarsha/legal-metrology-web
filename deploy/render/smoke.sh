#!/usr/bin/env bash
# Run only in CI. All credentials below are disposable fixture values.
set -euo pipefail
network=rounds-render-ci
db=rounds-render-db
app=rounds-render-container
host=fixture.pooler.supabase.com
ref=abcdefghijabcdefghij
url="postgresql://postgres.$ref:ci-only@$host:5432/postgres?schema=rounds&sslmode=require&connection_limit=3"
tmp=$(mktemp -d)
docker network create --internal "$network"
trap 'docker logs "$app" || true; docker rm -f "$db" "$app" || true; docker network rm "$network"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$host" \
  -keyout "$tmp/server.key" -out "$tmp/server.crt" 2>/dev/null
docker run -d --name "$db" --network "$network" --network-alias "$host" \
  -v "$tmp:/certs:ro" -e POSTGRES_DB=postgres -e POSTGRES_USER="postgres.$ref" \
  -e POSTGRES_PASSWORD=ci-only --entrypoint sh postgres:16-bookworm -ec '
    install -m 0600 -o postgres -g postgres /certs/server.key /tmp/server.key
    cp /certs/server.crt /tmp/server.crt
    exec docker-entrypoint.sh postgres -c ssl=on -c ssl_key_file=/tmp/server.key -c ssl_cert_file=/tmp/server.crt'
for i in {1..30}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U "postgres.$ref" -d postgres; then break; fi
  sleep 1
done
docker exec "$db" psql -U "postgres.$ref" -d postgres -c 'CREATE SCHEMA rounds'
printf '%s\n' "DATABASE_URL=$url" "SUPABASE_PROJECT_REF=$ref" \
  ROUNDS_SETUP_EMAIL=smoke@example.invalid ROUNDS_SETUP_PASSWORD=synthetic-only-ci-fixture > "$tmp/setup"
setup() {
  docker run --rm --network "$network" -v "$tmp/setup:/web/.env.render-setup:ro" \
    rounds-setup:ci node deploy/render/setup.mjs "$1"
}
setup check
setup init-empty
if setup init-empty; then exit 1; fi
setup first-admin
if setup first-admin; then exit 1; fi
docker run -d --network "$network" --name "$app" --memory=512m --memory-swap=512m \
  -e DATABASE_URL="$url" -e SUPABASE_PROJECT_REF="$ref" -e RENDER_EXTERNAL_URL=https://rounds-ci.onrender.com \
  -e NEXTAUTH_SECRET=ci-only-fake-nextauth-secret-0123456789 -e ROUNDS_SERVICE_TOKEN=ci-only-fake-worker-token-0123456789 \
  -e S3_ACCESS_KEY_ID=synthetic -e S3_SECRET_ACCESS_KEY=synthetic -e S3_BUCKET=rounds-evidence \
  -e S3_REGION=ap-southeast-1 -e GEMINI_API_KEY=synthetic rounds-render:ci
check() {
  docker exec -i "$app" python - <<'PY'
from urllib.request import Request, urlopen
from time import sleep
from json import dumps, load
origin = "http://127.0.0.1:10000"
for i in range(60):
    try:
        if urlopen(origin + "/api/render-ready", timeout=4).status == 204:
            break
    except OSError:
        pass
    sleep(1)
else:
    raise RuntimeError("Combined service did not become ready")
assert urlopen(origin + "/login", timeout=10).status == 200
data = dumps(dict(email="smoke@example.invalid", password="synthetic-only-ci-fixture")).encode()
request = Request(origin + "/api/v2/auth/mobile/login", data, {"Content-Type": "application/json"})
with urlopen(request, timeout=10) as response:
    assert response.status == 200 and load(response)
print("Both processes ready and fixture sign-in succeeded.")
PY
  docker stats --no-stream "$app" --format '{{.MemUsage}}'
}
check
docker restart "$app"
check
