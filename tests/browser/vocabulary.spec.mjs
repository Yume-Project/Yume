import { expect, test } from "@playwright/test";

const word = {
  id: 1,
  text: "日本語",
  jlpt: 1,
  readings: [
    { kana: "にほんご", isPrimary: true },
    { kana: "にっぽんご", isPrimary: false },
  ],
  senses: [
    {
      position: 3,
      partOfSpeech: ["n", "v1"],
      glosses: [
        { lang: "vi", text: "Tiếng Nhật", source: "local" },
        { lang: "en", text: "Japanese", source: "jmdict" },
      ],
    },
  ],
};

test("editing spelling preserves every reading and gloss language/source", async ({
  page,
}, testInfo) => {
  let saved;
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let body = {};
    if (path === "/api/auth/me")
      body = {
        user: {
          id: 9,
          email: "admin@example.test",
          displayName: "Admin",
          role: "ADMIN",
        },
      };
    else if (path === "/api/notifications")
      body = { notifications: [], unreadCount: 0 };
    else if (path === "/api/words/1/edit") body = { word };
    else if (request.method() === "PUT" && path === "/api/words/1")
      saved = request.postDataJSON();
    else if (path === "/api/words")
      body = { words: [], total: 0, page: 1, pageSize: 20 };
    await route.fulfill({ json: body });
  });
  await page.goto("/words/1/edit");
  await expect(page.getByLabel("Cách đọc 2", { exact: true })).toHaveValue(
    "にっぽんご",
  );
  await expect(page.getByLabel("Từ loại (VD: n, v1, adj-i)")).toHaveValue(
    "n, v1",
  );
  await expect(page.getByLabel("Ngôn ngữ bản dịch 2, nghĩa 1")).toHaveValue(
    "en",
  );
  await page.getByLabel("Từ vựng (Kanji/Kana) *").fill("日本");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  if (process.env.YUME_SCREENSHOT_DIR)
    await page.screenshot({
      path: `${process.env.YUME_SCREENSHOT_DIR}/yume-word-edit-${testInfo.project.name}.png`,
      fullPage: true,
    });
  await page
    .getByRole("button", { name: "Cập nhật từ vựng", exact: true })
    .click();
  await expect(page).toHaveURL(/\/words$/);
  expect(saved).toEqual({ ...word, id: undefined, text: "日本" });
});

test("a failed editor lookup cannot submit an empty replacement", async ({
  page,
}) => {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me")
      return route.fulfill({
        json: {
          user: {
            id: 9,
            email: "admin@example.test",
            role: "ADMIN",
            displayName: "Admin",
          },
        },
      });
    if (path.endsWith("/edit"))
      return route.fulfill({
        status: 404,
        json: { error: { message: "Không tìm thấy từ vựng" } },
      });
    return route.fulfill({ json: { notifications: [], unreadCount: 0 } });
  });
  await page.goto("/words/1/edit");
  await expect(page.getByRole("alert")).toContainText("Không tìm thấy từ vựng");
  await expect(
    page.getByRole("button", { name: "Cập nhật từ vựng", exact: true }),
  ).toHaveCount(0);
});
