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

test("lookup restores URL search and pagination through detail and browser history", async ({
  page,
}) => {
  const requests = [];
  const entry = {
    id: 1,
    text: "日本語",
    kana: "にほんご",
    romaji: "nihongo",
    jlpt: 1,
    senses: [{ position: 1, partOfSpeech: ["n"], meanings: ["Tiếng Nhật"] }],
  };
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/auth/me")
      return route.fulfill({
        json: {
          user: {
            id: 9,
            displayName: "Learner",
            email: "learner@example.test",
            role: "USER",
          },
        },
      });
    if (url.pathname === "/api/words") {
      requests.push({
        q: url.searchParams.get("q"),
        page: url.searchParams.get("page"),
      });
      return route.fulfill({
        json: {
          words: [entry],
          total: 41,
          page: Number(url.searchParams.get("page")),
          pageSize: 20,
        },
      });
    }
    if (url.pathname === "/api/words/1")
      return route.fulfill({ json: { word: entry } });
    return route.fulfill({ json: { notifications: [], unreadCount: 0 } });
  });
  await page.goto("/words?q=日本&page=2");
  const search = page.getByRole("searchbox", { name: "Từ khóa" });
  await expect(search).toHaveValue("日本");
  await page.getByRole("button", { name: "Trang sau" }).click();
  await expect(page).toHaveURL(/page=3/);
  await expect.poll(() => requests.at(-1)).toEqual({ q: "日本", page: "3" });
  await page
    .getByRole("link", { name: "Xem chi tiết" })
    .filter({ visible: true })
    .click();
  await page.getByRole("link", { name: "Quay lại tra cứu" }).click();
  await expect(page).toHaveURL(/q=.*&page=3/);
  await search.fill("学校");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect.poll(() => requests.at(-1)).toEqual({ q: "学校", page: "1" });
  await page.goBack();
  await expect(search).toHaveValue("日本");
  await expect.poll(() => requests.at(-1)).toEqual({ q: "日本", page: "3" });
});

test("guest homepage searches public grammar without requesting vocabulary", async ({
  page,
}) => {
  const lookups = [];
  let vocabularyRequested = false;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/auth/me")
      return route.fulfill({ status: 401, json: {} });
    if (url.pathname.startsWith("/api/words")) vocabularyRequested = true;
    if (url.pathname === "/api/grammar") {
      const keyword = url.searchParams.get("keyword");
      lookups.push(keyword);
      return route.fulfill({
        json: {
          grammars: keyword
            ? []
            : [
                {
                  id: 7,
                  pattern: "〜は〜です",
                  meaning: "Là",
                  title: "Giới thiệu",
                  jlpt: 5,
                },
              ],
          total: keyword ? 0 : 1,
          page: 1,
          pageSize: 1,
        },
      });
    }
    return route.fulfill({
      json: { passages: [], total: 0, page: 1, pageSize: 20 },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "〜は〜です" })).toBeVisible();
  await page.getByLabel("Tra ngữ pháp", { exact: true }).fill("không có");
  await page.getByRole("button", { name: "Tìm ngữ pháp", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(
    "Không tìm thấy mẫu phù hợp",
  );
  expect(lookups).toContain("không có");
  expect(vocabularyRequested).toBe(false);
});
