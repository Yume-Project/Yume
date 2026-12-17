import assert from "node:assert/strict";

const url = new URL(process.argv[2]);
assert.equal(url.protocol, "https:");
assert.equal(url.origin + "/", url.href, "Pass only the public HTTPS origin.");
const get = (path, options = {}) =>
  fetch(url.origin + path, { signal: AbortSignal.timeout(15000), ...options });
const ready = await get("/api/ready");
assert.equal(ready.status, 200);
assert.deepEqual(await ready.json(), { status: "ready" });
const home = await get("/");
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /<div id="root"><\/div>/);
assert.match(
  home.headers.get("content-security-policy") ?? "",
  /default-src 'self'/,
);
assert.equal(await (await get("/login")).text(), html);
const bundlePath = html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(bundlePath);
const bundle = await get(bundlePath);
assert.equal(bundle.status, 200);
assert.match(bundle.headers.get("content-type") ?? "", /javascript/);
await bundle.body?.cancel();
assert.equal((await get("/api/auth/me")).status, 401);
const missing = await get("/api/does-not-exist");
assert.equal(missing.status, 404);
assert.equal((await missing.json()).error.code, "NOT_FOUND");
const rejected = await get("/api/auth/login", {
  method: "POST",
  headers: {
    Origin: "https://invalid.example",
    "Content-Type": "application/json",
  },
  body: "{}",
});
assert.equal(rejected.status, 403);
console.log(
  "Public database readiness, SPA, built JavaScript, security headers and guest/Origin gates passed.",
);
console.log(
  "Authenticated browser, uploads, reboot, tunnel-loss recovery and billing checks remain operator acceptance tests.",
);
