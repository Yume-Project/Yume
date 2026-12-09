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
