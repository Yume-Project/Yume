import { defineConfig } from "@playwright/test";

const target = process.env.YUME_PRODUCTION_URL?.trim();
if (!target) {
  throw new Error("Set YUME_PRODUCTION_URL to the deployed Yume origin.");
}

const origin = new URL(target);
if (
  origin.protocol !== "https:" ||
  origin.username ||
  origin.password ||
  origin.pathname !== "/" ||
  origin.search ||
  origin.hash
) {
  throw new Error("YUME_PRODUCTION_URL must be an HTTPS origin.");
}

export default defineConfig({
  testDir: ".",
  timeout: 120_000,
  workers: 1,
  use: {
    baseURL: origin.origin,
    browserName: "chromium",
    serviceWorkers: "block",
    navigationTimeout: 75_000,
    actionTimeout: 15_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
