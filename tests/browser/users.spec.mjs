import { expect, test } from "@playwright/test";

test("administrators cannot submit a self-lock from the user table", async ({
  page,
}) => {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const user = {
      id: 9,
      email: "admin@example.test",
      displayName: "Admin",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: null,
      createdAt: "2026-01-01T00:00:00Z",
    };
    const body =
      path === "/api/auth/me"
        ? { user }
        : path === "/api/admin/users"
          ? { users: [user], total: 1, page: 1, pageSize: 20 }
          : { notifications: [], unreadCount: 0 };
    await route.fulfill({ json: body });
  });
  await page.goto("/admin/users");
  await expect(
    page.getByRole("button", { name: "Khóa tài khoản", exact: true }),
  ).toBeDisabled();
});

test("user detail consumes the API's bare user response", async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const user = {
      id: 9,
      email: "admin@example.test",
      displayName: "Contract fixture",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    };
    await route.fulfill({
      json:
        path === "/api/auth/me"
          ? { user }
          : path === "/api/admin/users/9"
            ? user
            : { notifications: [], unreadCount: 0 },
    });
  });
  await page.goto("/admin/users/9");
  await expect(page.locator(".user-detail-profile h2")).toHaveText(
    "Contract fixture",
  );
  await expect(page.locator(".user-detail-profile")).toContainText(
    "admin@example.test",
  );
});

test("an incompatible user-detail payload shows an error instead of trusting a cast", async ({
  page,
}) => {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({
      json:
        path === "/api/auth/me"
          ? {
              user: {
                id: 9,
                email: "admin@example.test",
                role: "ADMIN",
                displayName: "Admin",
              },
            }
          : path === "/api/admin/users/9"
            ? { user: { id: 9 } }
            : { notifications: [], unreadCount: 0 },
    });
  });
  await page.goto("/admin/users/9");
  await expect(page.getByRole("alert")).toContainText(
    "thông tin người dùng không hợp lệ",
  );
});
