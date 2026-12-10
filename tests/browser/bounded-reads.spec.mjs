import { expect, test } from "@playwright/test";

const user = {
  id: 9,
  email: "learner@example.test",
  displayName: "Learner",
  role: "USER",
};
const stamp = "2026-01-01T00:00:00.000Z";
const deck = (id, visibility = "SHARED") => ({
  id,
  name: `Deck ${id}`,
  description: null,
  visibility,
  cardCount: 3,
  createdAt: stamp,
  updatedAt: stamp,
});
const card = (id) => ({
  id,
  front: `Front ${id}`,
  back: `Back ${id}`,
  position: id,
  createdAt: stamp,
  updatedAt: stamp,
});
async function api(page, handler, role = "USER") {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/auth/me")
      return route.fulfill({ json: { user: { ...user, role } } });
    if (await handler(route, url)) return;
    await route.fulfill({ json: { notifications: [], unreadCount: 0 } });
  });
}
const fulfill = async (route, json) => {
  await route.fulfill({ json });
  return true;
};

test.afterEach(async ({ page }, info) => {
  await page.screenshot({
    path: `/tmp/yume-bounded-${info.project.name}-${info.title.replace(/[^a-z0-9]+/gi, "-")}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("learner Reading pages retry and JLPT filtering resets to the first server page", async ({
  page,
}) => {
  const requests = [];
  let fail = true;
  await api(page, async (route, url) => {
    if (url.pathname !== "/api/reading") return false;
    const number = Number(url.searchParams.get("page"));
    const jlpt = url.searchParams.get("jlpt");
    requests.push({ number, jlpt });
    if (number === 2 && fail) {
      fail = false;
      await route.fulfill({ status: 503, json: {} });
      return true;
    }
    return fulfill(route, {
      passages: [
        {
          id: number,
          title: jlpt ? "Filtered N4" : `Passage ${number}`,
          jlpt: jlpt ? 4 : 5,
          excerpt: "日本語",
        },
      ],
      total: jlpt ? 1 : 21,
      page: number,
      pageSize: 20,
    });
  });
  await page.goto("/reading");
  await expect(page.getByText("Passage 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Trang sau", exact: false }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByText("Passage 2", { exact: true })).toBeVisible();
  await page.getByLabel("Cấp độ JLPT").selectOption("4");
  await expect(page.getByText("Filtered N4", { exact: true })).toBeVisible();
  expect(requests.at(-1)).toEqual({ number: 1, jlpt: "4" });
  await expect(
    page.getByRole("navigation", { name: "Phân trang bài đọc" }),
  ).toHaveCount(0);
});

test("ordinary deck search happens on the server and can reach later pages", async ({
  page,
}) => {
  const requests = [];
  await api(page, async (route, url) => {
    if (url.pathname !== "/api/flashcards/decks") return false;
    const number = Number(url.searchParams.get("page"));
    const keyword = url.searchParams.get("keyword");
    requests.push({ number, keyword });
    return fulfill(route, {
      decks: [{ ...deck(number), name: keyword || `Deck ${number}` }],
      total: keyword ? 1 : 21,
      page: number,
      pageSize: 20,
    });
  });
  await page.goto("/flashcards");
  await expect(
    page.getByRole("heading", { name: "Deck 1", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Trang sau", exact: false }).click();
  await expect(
    page.getByRole("heading", { name: "Deck 2", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Tìm kiếm bộ flashcard" })
    .fill("Japanese");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Japanese", exact: true }),
  ).toBeVisible();
  expect(requests.at(-1)).toEqual({ number: 1, keyword: "Japanese" });
});

test("admin shared pages keep ineligible rows visible and clear selection on navigation", async ({
  page,
}) => {
  await api(
    page,
    async (route, url) => {
      if (url.pathname !== "/api/flashcards/decks") return false;
      const number = Number(url.searchParams.get("page"));
      if (url.searchParams.get("visibility") === "PERSONAL")
        return fulfill(route, {
          decks: [deck(99, "PERSONAL")],
          total: 1,
          page: 1,
          pageSize: 20,
        });
      return fulfill(route, {
        decks:
          number === 1
            ? [
                { ...deck(1), canBulkDelete: true },
                { ...deck(2), canBulkDelete: false },
              ]
            : [{ ...deck(3), canBulkDelete: true }],
        total: 21,
        page: number,
        pageSize: 20,
      });
    },
    "ADMIN",
  );
  await page.goto("/flashcards");
  const shared = page.getByRole("region", {
    name: "Bộ dùng chung",
    exact: true,
  });
  await expect(
    shared.getByRole("heading", { name: "Deck 2", exact: true }),
  ).toBeVisible();
  await expect(
    shared.getByRole("checkbox", { name: "Chọn bộ Deck 2" }),
  ).toHaveCount(0);
  await shared.getByRole("checkbox", { name: "Chọn trang này" }).check();
  await expect(shared.getByText("Đã chọn 1 bộ", { exact: true })).toBeVisible();
  await shared.getByRole("button", { name: "Trang sau", exact: false }).click();
  await expect(
    shared.getByRole("heading", { name: "Deck 3", exact: true }),
  ).toBeVisible();
  await expect(
    shared.getByRole("checkbox", { name: "Chọn bộ Deck 3" }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("heading", { name: "Deck 99", exact: true }),
  ).toBeVisible();
});

test("deleting the last card on a final page recovers the previous page", async ({
  page,
}) => {
  let deleted = false;
  await api(page, async (route, url) => {
    if (route.request().method() === "DELETE") {
      deleted = true;
      await route.fulfill({ status: 204 });
      return true;
    }
    if (url.pathname !== "/api/flashcards/decks/7") return false;
    const number = Number(url.searchParams.get("page"));
    return fulfill(route, {
      deck: {
        ...deck(7, "PERSONAL"),
        cardCount: deleted ? 2 : 3,
        cards: number === 1 ? [card(1), card(2)] : deleted ? [] : [card(3)],
      },
      total: deleted ? 2 : 3,
      page: number,
      pageSize: 2,
    });
  });
  await page.goto("/flashcards/7");
  await expect(page.getByText("Front 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Trang sau", exact: false }).click();
  await expect(page.getByText("Front 3", { exact: true })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page.getByText("Front 1", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Phân trang thẻ", exact: true }),
  ).toHaveCount(0);
});

test("Kanji related vocabulary navigates to the final distinct word", async ({
  page,
}) => {
  await api(page, async (route, url) => {
    if (url.pathname !== "/api/kanji/7") return false;
    const number = Number(url.searchParams.get("page"));
    return fulfill(route, {
      kanji: {
        id: 7,
        character: "日",
        jlpt: 5,
        grade: 1,
        strokeCount: 4,
        radical: "日",
        createdAt: stamp,
        words: [
          {
            id: number,
            text: `関連語${number}`,
            readings: ["かな"],
            meanings: ["Nghĩa"],
            jlpt: 5,
          },
        ],
      },
      total: 21,
      page: number,
      pageSize: 20,
    });
  });
  await page.goto("/kanji/7");
  await expect(
    page.getByRole("link", { name: "Xem từ 関連語1 trong từ điển" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Trang sau", exact: false }).click();
  await expect(
    page.getByRole("link", { name: "Xem từ 関連語2 trong từ điển" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Trang sau", exact: false }),
  ).toBeDisabled();
});

test("study loads all card pages and reaches the final card", async ({
  page,
}) => {
  const requested = [];
  await api(page, async (route, url) => {
    if (url.pathname !== "/api/flashcards/decks/7/learning") return false;
    const number = Number(url.searchParams.get("page"));
    requested.push(number);
    return fulfill(route, {
      deck: {
        ...deck(7),
        cards: number === 1 ? [card(1), card(2)] : [card(3)],
      },
      total: 3,
      page: number,
      pageSize: 2,
    });
  });
  await page.goto("/flashcards/7/learn");
  await expect(page.getByText("Thẻ 1 / 3", { exact: true })).toBeVisible();
  expect(requested).toEqual([1, 2]);
  for (let i = 0; i < 2; i++) {
    await page
      .getByRole("button", { name: "Lật thẻ, xem đáp án", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Thẻ tiếp theo", exact: true })
      .click();
  }
  await expect(page.getByText("Thẻ 3 / 3", { exact: true })).toBeVisible();
  await expect(page.getByText("Front 3", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Lật thẻ, xem đáp án", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Hoàn thành học", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Tổng kết phiên học" }),
  ).toBeVisible();
});

test("study retries a failed later page without starting a partial deck", async ({
  page,
}) => {
  let failed = false;
  await api(page, async (route, url) => {
    if (url.pathname !== "/api/flashcards/decks/7/learning") return false;
    const number = Number(url.searchParams.get("page"));
    if (number === 2 && !failed) {
      failed = true;
      await route.fulfill({ status: 503, json: {} });
      return true;
    }
    return fulfill(route, {
      deck: {
        ...deck(7),
        cards: number === 1 ? [card(1), card(2)] : [card(3)],
      },
      total: 3,
      page: number,
      pageSize: 2,
    });
  });
  await page.goto("/flashcards/7/learn");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Front 1", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Thử tải lại", exact: true }).click();
  await expect(page.getByText("Thẻ 1 / 3", { exact: true })).toBeVisible();
});

test("admin personal pagination retries independently of shared decks", async ({
  page,
}) => {
  let failed = false;
  await api(
    page,
    async (route, url) => {
      if (url.pathname !== "/api/flashcards/decks") return false;
      const number = Number(url.searchParams.get("page"));
      if (url.searchParams.get("visibility") === "SHARED")
        return fulfill(route, {
          decks: [{ ...deck(1), canBulkDelete: true }],
          total: 1,
          page: 1,
          pageSize: 20,
        });
      if (number === 2 && !failed) {
        failed = true;
        await route.fulfill({ status: 503, json: {} });
        return true;
      }
      return fulfill(route, {
        decks: [deck(90 + number, "PERSONAL")],
        total: 21,
        page: number,
        pageSize: 20,
      });
    },
    "ADMIN",
  );
  await page.goto("/flashcards");
  await expect(
    page.getByRole("heading", { name: "Deck 91", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Phân trang bộ cá nhân" })
    .getByRole("button", { name: "Trang sau", exact: false })
    .click();
  const personal = page.locator(".flashcard-deck-section").filter({
    has: page.getByRole("heading", { name: "Bộ của tôi", exact: true }),
  });
  await expect(personal.getByRole("alert")).toBeVisible();
  await personal.getByRole("button", { name: "Thử tải lại" }).click();
  await expect(
    personal.getByRole("heading", { name: "Deck 92", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Deck 1", exact: true }),
  ).toBeVisible();
});
