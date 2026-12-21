#!/usr/bin/env bash
set -euo pipefail

image=${1:?Usage: bash scripts/smoke-docker.sh IMAGE}
# The health route needs a valid URL at startup, but does not query PostgreSQL.
container=$(docker run -d -p 127.0.0.1::3000 \
  -e DATABASE_URL=postgresql://smoke:smoke@127.0.0.1:5432/smoke \
  -e REDIS_URL=redis://127.0.0.1:6379 "$image")

cleanup() {
  local status=$?
  if (( status != 0 )); then
    docker logs "$container" >&2
  fi
  docker rm -f "$container" >/dev/null
}
trap cleanup EXIT

base_url="http://$(docker port "$container" 3000/tcp)"
curl --fail --silent --show-error --retry 10 --retry-all-errors \
  --retry-delay 1 --max-time 5 "$base_url/api/health" >/dev/null

node --input-type=module - "$base_url" <<'JS'
import assert from "node:assert/strict";

const baseUrl = process.argv[2];
const get = (path) => fetch(baseUrl + path, { signal: AbortSignal.timeout(5000) });

const health = await get("/api/health");
assert.equal(health.status, 200);
assert.deepEqual(await health.json(), { status: "ok" });

const readiness = await get("/api/ready");
assert.equal(readiness.status, 503);
assert.deepEqual(await readiness.json(), { status: "unavailable" });
assert.equal((await get("/api/health")).status, 200);

const home = await get("/");
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /<div id="root"><\/div>/);

const deepLink = await get("/grammar");
assert.equal(deepLink.status, 200);
assert.equal(await deepLink.text(), html);

const bundlePath = html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(bundlePath, "Homepage should reference a built JavaScript bundle");
const bundle = await get(bundlePath);
assert.equal(bundle.status, 200);
assert.match(bundle.headers.get("content-type") ?? "", /javascript/);
await bundle.body?.cancel();

for (const path of ["/api/does-not-exist", "/uploads/missing.png", "/assets/missing.js"]) {
  const missing = await get(path);
  assert.equal(missing.status, 404, path);
  assert.equal((await missing.json()).error.code, "NOT_FOUND", path);
}

console.log("Docker smoke checks passed.");
JS
