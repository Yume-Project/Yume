#!/usr/bin/env bash
# Disposable production-proxy integration test. Never uses a caller's database.
set -euo pipefail
api_image=${1:?Usage: smoke-nginx.sh API_IMAGE WEB_IMAGE BUILD_IMAGE}
web_image=${2:?Missing web image}
build_image=${3:?Missing build-stage image}
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." >/dev/null && pwd)
temporary=$(mktemp -d)
project=yume-nginx-smoke-$$
export API_IMAGE=$api_image WEB_IMAGE=$web_image
export API_ENV_FILE=$temporary/api.env UPLOADS_DIR=$temporary/uploads
export TUNNEL_TOKEN_FILE=$temporary/tunnel.token
export COMPOSE_FILE=$repo/deploy/azure/compose.yaml:$temporary/compose.test.yaml
export COMPOSE_PROFILES=''
# Pin the chosen test port so Docker restarts cannot allocate a different one.
smoke_port=$(node --input-type=module -e '
  import { createServer } from "node:net";
  const server = createServer();
  server.listen(0, "127.0.0.1", () => {
    console.log(server.address().port);
    server.close();
  });
')
compose() { docker compose --project-name "$project" "$@"; }
cleanup() {
  local status=$?
  if (( status != 0 )); then compose logs --tail 40 api nginx redis >&2 || true; fi
  compose down --volumes --remove-orphans >/dev/null 2>&1 || true
  rm -rf -- "$temporary"
}
trap cleanup EXIT
mkdir "$temporary/uploads" "$temporary/evidence"
# Test-only bind mounts: GitHub's runner UID differs from the image's UID 1000.
chmod 0777 "$temporary/uploads" "$temporary/evidence"
printf 'not-a-real-token' > "$temporary/tunnel.token"
cat > "$API_ENV_FILE" <<'ENV'
DATABASE_URL=postgresql://app:disposable-test-only@db:5432/app
REDIS_URL=redis://redis:6379
WEB_BASE_URL=http://localhost
EMAIL_PROVIDER=smtp
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_FROM=verify@example.test
ENV
cat > "$temporary/compose.test.yaml" <<YAML
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: disposable-test-only
      POSTGRES_DB: app
    networks: [app]
    healthcheck:
      test: [CMD-SHELL, 'pg_isready -U app -d app']
      interval: 1s
      retries: 30
  mailpit:
    image: axllent/mailpit:latest
    networks: [app, edge]
  redis:
    image: redis:7-alpine
    networks: [app]
    healthcheck:
      test: [CMD, redis-cli, ping]
      interval: 1s
      retries: 30
  api:
    healthcheck:
      interval: 1s
      start_period: 1s
  nginx:
    healthcheck:
      interval: 1s
    ports: ['127.0.0.1:$smoke_port:8080']
  checks:
    image: \${API_IMAGE}
    entrypoint: [node, /checks/smoke-nginx.mjs]
    profiles: [checks]
    networks:
      edge:
        ipv4_address: 172.30.10.2
    environment:
      PUBLIC_ORIGIN: \${PUBLIC_ORIGIN:-http://localhost}
    volumes:
      - $repo/scripts/smoke-nginx.mjs:/checks/smoke-nginx.mjs:ro
      - $temporary/evidence:/evidence
  untrusted:
    image: \${API_IMAGE}
    entrypoint: [node, /checks/smoke-nginx.mjs, untrusted]
    profiles: [checks]
    networks: [edge]
    environment:
      PUBLIC_ORIGIN: \${PUBLIC_ORIGIN:-http://localhost}
    volumes:
      - $repo/scripts/smoke-nginx.mjs:/checks/smoke-nginx.mjs:ro
YAML

compose up -d --wait --wait-timeout 90 db mailpit redis nginx
export PUBLIC_ORIGIN
PUBLIC_ORIGIN="http://localhost:$(compose port nginx 8080 | sed 's/.*://')"
printf '\nWEB_BASE_URL=%s\n' "$PUBLIC_ORIGIN" >> "$API_ENV_FILE"
docker run --rm --network "${project}_app" \
  -e DATABASE_URL=postgresql://app:disposable-test-only@db:5432/app \
  "$build_image" pnpm --filter api exec prisma migrate deploy --config prisma7.config.ts
compose up -d --wait --wait-timeout 90 api
compose run --rm --no-deps checks
compose run --rm --no-deps untrusted
compose restart api nginx
compose up -d --wait --wait-timeout 90 api nginx
compose run --rm --no-deps checks persistence
node "$repo/scripts/smoke-nginx-browser.mjs" "$PUBLIC_ORIGIN"
if compose logs nginx | grep -q 'sentinel_query_must_not_be_logged'; then
  echo 'Nginx leaked a query string into its logs.' >&2
  exit 1
fi
docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' \
  "$(compose ps -q api)" "$(compose ps -q nginx)"
echo 'Nginx integration, persistence, proxy security and browser checks passed.'
