import { expect, test } from "@playwright/test";
const user = {
  id: 9,
  email: "admin@example.test",
  displayName: "Known admin",
  role: "ADMIN",
  status: "ACTIVE",
  avatarKey: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  emailVerifiedAt: null,
};

for (const failure of ["503", "network", "malformed"]) {
  test(`initial ${failure} session failure shows retry without a false guest redirect`, async ({
    page,
  }) => {
    let lookups = 0;
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") {
        lookups++;
        if (lookups === 1) {
          if (failure === "network") return route.abort("failed");
          return route.fulfill(
            failure === "503"
              ? { status: 503, json: { error: { message: "Unavailable" } } }
              : { json: { user: { id: 9 } } },
          );
        }
        return route.fulfill({ json: { user } });
      }
      await route.fulfill({
        json:
          path === "/api/admin/users/9"
            ? user
            : { notifications: [], unreadCount: 0 },
      });
    });
    await page.goto("/admin/users/9");
    await expect(page.locator(".session-service-error")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Đăng nhập", exact: true }),
    ).toHaveCount(0);
    await expect(page.locator(".user-detail-profile")).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/users\/9$/);
    await page.getByRole("button", { name: "Thử lại phiên đăng nhập" }).click();
    await expect(page.locator(".session-service-error")).toHaveCount(0);
    await expect(page.locator(".user-detail-profile h2")).toHaveText(
      "Known admin",
    );
  });
}

test("a failed refresh retains the known user after a successful profile update", async ({
  page,
}) => {
  let lookups = 0;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me")
      return route.fulfill(
        ++lookups === 1 ? { json: { user } } : { status: 503, json: {} },
      );
    await route.fulfill({
      json:
        path === "/api/users/me"
          ? { user }
          : { notifications: [], unreadCount: 0 },
    });
  });
  await page.goto("/profile");
  await page.getByLabel("Tên hiển thị", { exact: true }).fill("Updated");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.locator(".session-service-error")).toBeVisible();
  await expect(
    page.locator(".nav-popover summary").filter({ hasText: "Known admin" }),
  ).toContainText("Known admin");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("an actual 401 keeps the normal guest behavior", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({ status: 401, json: {} }),
  );
  await page.goto("/words");
  await expect(page.locator(".session-service-error")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /đăng nhập/i }).first(),
  ).toBeVisible();
});

test("a late refresh response cannot restore a logged-out user", async ({
  page,
}) => {
  let lookups = 0;
  let release;
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") {
      if (++lookups > 1) await delayed;
      return route.fulfill({ json: { user } });
    }
    if (path === "/api/grammar")
      return route.fulfill({
        json: { grammars: [], total: 0, page: 1, pageSize: 1 },
      });
    if (path === "/api/reading")
      return route.fulfill({
        json: { passages: [], total: 0, page: 1, pageSize: 20 },
      });
    return route.fulfill({
      json:
        path === "/api/users/me"
          ? { user }
          : { notifications: [], unreadCount: 0 },
    });
  });
  await page.goto("/profile");
  await page.getByLabel("Tên hiển thị", { exact: true }).fill("Updated");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect.poll(() => lookups).toBe(2);
  if (await page.locator(".nav-menu-toggle").isVisible())
    await page.locator(".nav-menu-toggle").click();
  await page
    .locator(".nav-popover summary")
    .filter({ hasText: "Known admin" })
    .click();
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  const response = page.waitForResponse("**/api/auth/me");
  release();
  await (await response).finished();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await expect(
    page.locator(".nav-popover summary").filter({ hasText: "Known admin" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "YUME, trang chủ" }).click();
  await expect(
    page.locator(".nav-popover summary").filter({ hasText: "Known admin" }),
  ).toHaveCount(0);
  await expect(page.locator('.nav-actions a[href="/login"]')).toHaveCount(1);
});
