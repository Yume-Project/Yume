import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

const require = createRequire("/app/apps/api/package.json");
const origin = process.env.PUBLIC_ORIGIN;
assert.ok(
  origin?.startsWith("http://localhost:"),
  "Use the disposable local test harness.",
);
const base = "http://nginx:8080";
const email = "azure-smoke@example.test";
const password = "LocalDeployment123!";
let cookie = "";
// Node fetch can normalize Host. Use the HTTP boundary explicitly so tests
// exercise both the accepted virtual host and rejection of forged hosts.
async function proxyFetch(path, options = {}) {
  const input = new Request(base + path, options);
  const bytes = Buffer.from(await input.arrayBuffer());
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      base + path,
      {
        method: input.method,
        headers: Object.fromEntries(input.headers),
      },
      (incoming) => {
        const chunks = [];
        incoming.on("data", (chunk) => chunks.push(chunk));
        incoming.on("error", reject);
        incoming.on("end", () => {
          resolve(
            new Response(Buffer.concat(chunks), {
              status: incoming.statusCode,
              headers: Object.entries(incoming.headers).flatMap(
                ([name, value]) =>
                  (Array.isArray(value) ? value : [value])
                    .filter((entry) => entry !== undefined)
                    .map((entry) => [name, entry]),
              ),
            }),
          );
        });
      },
    );
    outgoing.setTimeout(10000, () =>
      outgoing.destroy(new Error("Proxy request timed out")),
    );
    outgoing.on("error", reject);
    outgoing.end(bytes);
  });
}

async function request(
  path,
  { body, ip = "198.51.100.10", headers, method = body ? "POST" : "GET" } = {},
) {
  return proxyFetch(path, {
    method,
    headers: {
      Host: new URL(origin).host,
      Origin: origin,
      "CF-Connecting-IP": ip,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
}

if (process.argv[2] === "untrusted") {
  const spoofedProtocol = await request("/grammar", {
    headers: { "X-Forwarded-Proto": "http" },
  });
  assert.equal(
    spoofedProtocol.status,
    200,
    "An untrusted peer cannot force a redirect.",
  );
  await spoofedProtocol.body?.cancel();
  // This container's address is NOT the connector's trusted 172.30.10.2.
  for (let index = 0; index < 21; index++) {
    const response = await request("/api/auth/login", {
      body: {},
      ip: `203.0.113.${index + 1}`,
    });
    assert.equal(response.status, index < 20 ? 400 : 429);
    await response.body?.cancel();
  }
  console.log("Untrusted CF-Connecting-IP cannot bypass the login limit.");
  process.exit(0);
}

if (process.argv[2] === "persistence") {
  const state = JSON.parse(readFileSync("/evidence/upload.json", "utf8"));
  const response = await request(`/uploads/${state.avatarKey}`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^image\//);
  await response.body?.cancel();
  assert.equal((await request("/api/ready")).status, 200);
  console.log(
    "Uploaded image and database readiness survive container restarts.",
  );
  process.exit(0);
}

assert.equal((await request("/api/ready")).status, 200);
const home = await request("/");
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /<div id="root"><\/div>/);
assert.match(
  home.headers.get("content-security-policy"),
  /fonts\.gstatic\.com/,
);
assert.equal(home.headers.get("x-content-type-options"), "nosniff");
assert.match(home.headers.get("cache-control"), /no-cache/);
assert.equal(await (await request("/grammar")).text(), html);
const publicHttp = await request("/grammar?probe=redirect", {
  headers: { "X-Forwarded-Proto": "http" },
});
assert.equal(publicHttp.status, 308);
assert.equal(
  publicHttp.headers.get("location"),
  "https://localhost/grammar?probe=redirect",
);
await publicHttp.body?.cancel();
const publicHttps = await request("/grammar", {
  headers: { "X-Forwarded-Proto": "https" },
});
assert.equal(publicHttps.status, 200);
await publicHttps.body?.cancel();
const bundlePath = html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(bundlePath);
const bundle = await request(bundlePath);
assert.equal(bundle.status, 200);
assert.match(bundle.headers.get("cache-control"), /immutable/);
await bundle.body?.cancel();
for (const path of [
  "/api/missing",
  "/assets/missing.js",
  "/uploads/missing.png",
  "/uploads/legacy.html",
]) {
  const missing = await request(path);
  assert.equal(missing.status, 404, path);
  assert.equal((await missing.json()).error.code, "NOT_FOUND", path);
}
assert.equal((await request("/api/auth/me")).status, 401);
assert.equal(
  (
    await request("/api/auth/login", {
      body: {},
      headers: { Origin: "https://evil.example" },
    })
  ).status,
  403,
);
assert.equal(
  await request("/", { headers: { Host: "unexpected.example" } }).catch(
    () => null,
  ),
  null,
);

assert.equal(
  (
    await request("/api/auth/register", {
      body: {
        email,
        displayName: "Deployment test",
        password,
        confirmPassword: password,
      },
    })
  ).status,
  201,
);
assert.equal(
  (await request("/api/auth/login", { body: { email, password } })).status,
  403,
);
assert.equal(
  (await request("/api/auth/verification/request", { body: { email } })).status,
  202,
);
const inbox = await (await fetch("http://mailpit:8025/api/v1/messages")).json();
const entry = inbox.messages.find((message) =>
  message.To?.some((to) => to.Address === email),
);
assert.ok(
  entry,
  "Mailpit must receive the email; external delivery is never used.",
);
const message = await (
  await fetch(`http://mailpit:8025/api/v1/message/${entry.ID}`)
).json();
assert.equal(message.From.Name, "Yume");
const token = new URL(
  message.Text.match(
    /http:\/\/localhost:\d+\/verify-email\?token=[a-f0-9]{64}/,
  )?.[0],
).searchParams.get("token");
assert.equal(
  (await request("/api/auth/verification/confirm", { body: { token } })).status,
  200,
);
assert.equal(
  (await request("/api/auth/verification/confirm", { body: { token } })).status,
  400,
);
const login = await request("/api/auth/login", { body: { email, password } });
assert.equal(login.status, 200);
const setCookie = login.headers.get("set-cookie");
assert.match(setCookie, /HttpOnly/i);
assert.match(setCookie, /Secure/i);
assert.match(setCookie, /SameSite=Lax/i);
cookie = setCookie.split(";")[0];
assert.equal((await request("/api/auth/me")).status, 200);

const png = await require("sharp")({
  create: { width: 2, height: 2, channels: 3, background: "blue" },
})
  .png()
  .toBuffer();
const form = new FormData();
form.set("avatar", new Blob([png], { type: "image/png" }), "avatar.png");
const uploaded = await proxyFetch("/api/users/me/avatar", {
  method: "POST",
  headers: {
    Host: new URL(origin).host,
    Origin: origin,
    Cookie: cookie,
    "CF-Connecting-IP": "198.51.100.10",
  },
  body: form,
});
assert.equal(uploaded.status, 200);
const result = await uploaded.json();
assert.ok(result.user.avatarKey);
writeFileSync(
  "/evidence/upload.json",
  JSON.stringify({ avatarKey: result.user.avatarKey }),
);
const avatar = await request(`/uploads/${result.user.avatarKey}`);
assert.equal(avatar.status, 200);
assert.match(avatar.headers.get("content-security-policy"), /sandbox/);
await avatar.body?.cancel();

// The proxy envelope must not reject a valid-sized multi-file admin upload.
// Express should reject this learner on role checks, rather than Nginx's 413.
const data = new FormData();
data.set(
  "files",
  new Blob([new Uint8Array(4 * 1024 * 1024)], {
    type: "application/octet-stream",
  }),
  "kanji.ndjson",
);
const denied = await proxyFetch("/api/admin/content-import/preview", {
  method: "POST",
  headers: { Host: new URL(origin).host, Origin: origin, Cookie: cookie },
  body: data,
});
assert.equal(denied.status, 403);
await denied.body?.cancel();
assert.equal((await request("/api/auth/logout", { body: {} })).status, 200);
cookie = "";
for (let index = 0; index < 21; index++) {
  const limited = await request("/api/auth/login", {
    body: {},
    ip: "198.51.100.20",
    headers: { "X-Forwarded-For": `203.0.113.${index + 1}` },
  });
  assert.equal(limited.status, index < 20 ? 400 : 429);
  await limited.body?.cancel();
}
await request("/verify-email?token=sentinel_query_must_not_be_logged");
console.log(
  "Static routing, CSRF, cookies, Mailpit verification, uploads and forwarded-IP limits passed.",
);
