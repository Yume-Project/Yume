import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const base = process.argv[2];
assert.match(base, /^http:\/\/localhost:\d+$/);
const browser = await chromium.launch();
try {
  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const context = await browser.newContext({
      viewport,
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base + "/login");
    await page.locator("#login-email").fill("azure-smoke@example.test");
    await page.locator("#login-password").fill("LocalDeployment123!");
    const login = page.waitForResponse(
      (response) =>
        response.url() === base + "/api/auth/login" &&
        response.request().method() === "POST",
    );
    await page.locator("button.auth-submit").click();
    assert.equal((await login).status(), 200);
    await page.waitForURL(base + "/");
    const profile = await page.evaluate(async () => {
      const response = await fetch("/api/auth/me");
      return { status: response.status, body: await response.json() };
    });
    assert.equal(profile.status, 200);
    assert.equal(profile.body.user.email, "azure-smoke@example.test");
    assert.ok(
      (await context.cookies()).find((cookie) => cookie.name === "yume_session")
        ?.secure,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    assert.equal(
      await page.evaluate(
        async () =>
          (await fetch("/api/auth/logout", { method: "POST" })).status,
      ),
      200,
    );
    await context.close();
  }
  console.log(
    "Desktop/mobile login, secure session and layout checks passed through Nginx.",
  );
} finally {
  await browser.close();
}
