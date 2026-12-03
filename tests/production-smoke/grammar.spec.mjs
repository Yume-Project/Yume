import { expect, test } from "@playwright/test";

const pattern = "〜は〜です";

test("a guest can search grammar and read a translated example", async ({
  context,
  page,
}) => {
  await context.route("**/*", (route) => {
    const method = route.request().method();
    return ["GET", "HEAD", "OPTIONS"].includes(method)
      ? route.continue()
      : route.abort();
  });

  await test.step("Open Yume and go to grammar lookup", async () => {
    const response = await page.goto("/", { waitUntil: "domcontentloaded" });
    expect(response?.ok(), "The production homepage should load").toBe(true);
    await page
      .getByRole("navigation")
      .getByRole("link", {
        name: "Ngữ pháp",
        exact: true,
      })
      .click();
    await expect(
      page.getByRole("heading", { name: "Tra cứu ngữ pháp" }),
    ).toBeVisible();
  });

  await test.step("Search for a seeded pattern and open its detail page", async () => {
    await page
      .getByRole("searchbox", { name: "Tìm kiếm ngữ pháp" })
      .fill(pattern);
    await page
      .getByRole("search")
      .getByRole("button", { name: "Tìm kiếm", exact: true })
      .click();
    const results = page.getByRole("region", { name: "Kết quả ngữ pháp" });
    const detail = results.getByRole("article", { name: pattern, exact: true });
    await expect(detail).toBeVisible({ timeout: 20_000 });
    await detail.getByRole("link", { name: "Xem chi tiết" }).click();
    await expect(
      page.getByRole("heading", { name: pattern, level: 1 }),
    ).toBeVisible();
  });

  await test.step("Load the Japanese example and Vietnamese translation", async () => {
    await page.getByRole("button", { name: "Xem ví dụ", exact: true }).click();
    const examples = page.getByRole("region", { name: "Ví dụ", exact: true });
    await expect(
      examples.getByText("わたしは がくせいです。", { exact: true }),
    ).toBeVisible();
    await expect(
      examples.getByText("Tôi là sinh viên.", { exact: true }),
    ).toBeVisible();
  });
});
