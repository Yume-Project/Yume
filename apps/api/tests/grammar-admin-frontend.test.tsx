import { beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error React is resolved from the web workspace for this SSR test.
import { createElement } from "../../web/node_modules/react/index.js";
// @ts-expect-error React DOM is resolved from the web workspace for this SSR test.
import { renderToStaticMarkup } from "../../web/node_modules/react-dom/server.js";
import type { GrammarListItem } from "@app/shared";
import { deleteGrammar } from "../../web/src/features/grammar/api.js";
import GrammarPreview from "../../web/src/features/grammar/components/GrammarPreview.js";
import GrammarListPage from "../../web/src/features/grammar/pages/GrammarListPage.js";
import GrammarAdminDetailPage from "../../web/src/features/grammar/pages/GrammarAdminDetailPage.js";
import { AuthContext } from "../../web/src/contexts/auth-context.js";
import { MemoryRouter } from "../../web/node_modules/react-router/dist/development/index.js";

const grammar: GrammarListItem = {
  id: 42,
  title: "Câu mẫu",
  pattern: "〜てもいい",
  meaning: "Được phép",
  jlpt: 4,
};

function renderCatalog(
  user: { id: number; role: "ADMIN" | "USER" } | null,
  isLoading = false,
) {
  return renderToStaticMarkup(
    createElement(
      AuthContext.Provider,
      {
        value: {
          user: user
            ? {
                ...user,
                displayName: "Yume User",
                email: "user@example.com",
              }
            : null,
          isLoading,
          refreshUser: async () => {},
          logout: async () => {},
        },
      },
      createElement(MemoryRouter, null, createElement(GrammarListPage)),
    ),
  );
}

describe("grammar admin frontend", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it.each([null, { id: 2, role: "USER" as const }])(
    "shows the public catalog without create controls for %j",
    (user) => {
      const markup = renderCatalog(user);

      expect(markup).toContain("Tra cứu ngữ pháp");
      expect(markup).toContain('href="/grammar"');
      expect(markup).not.toContain("Thêm ngữ pháp");
    },
  );

  it("links admins to the public catalog and exposes grammar creation", () => {
    const markup = renderCatalog({ id: 1, role: "ADMIN" });

    expect(markup).toContain('href="/grammar"');
    expect(markup).not.toContain('href="/admin/grammar"');
    expect(markup).toContain('href="/admin/grammar/create"');
  });

  it.each([undefined, vi.fn()])(
    "renders preview controls according to permissions",
    (onDelete) => {
      const markup = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(GrammarPreview, {
            grammar,
            listState: {},
            isLoading: false,
            onDelete,
          }),
        ),
      );

      expect(markup).toContain('href="/grammar/42"');
      expect(markup.includes('href="/admin/grammar/42/edit"')).toBe(
        Boolean(onDelete),
      );
      expect(markup.includes(">Sửa mẫu</a>")).toBe(Boolean(onDelete));
      expect(markup.includes(">Xóa mẫu</button>")).toBe(Boolean(onDelete));
    },
  );

  it("sends an authenticated DELETE to the admin grammar endpoint", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteGrammar(42)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/grammar/42", {
      method: "DELETE",
      credentials: "include",
    });
  });

  it("shows a localized fallback for an internal delete failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: "INTERNAL", message: "Internal server error" },
          }),
          { status: 500 },
        ),
      ),
    );

    await expect(deleteGrammar(42)).rejects.toThrow(
      "Không thể xóa dữ liệu ngữ pháp.",
    );
  });

  it("keeps the admin detail page hidden while session is unresolved", () => {
    const markup = renderToStaticMarkup(
      createElement(
        AuthContext.Provider,
        {
          value: {
            user: null,
            isLoading: true,
            refreshUser: async () => {},
            logout: async () => {},
          },
        },
        createElement(
          MemoryRouter,
          { initialEntries: ["/admin/grammar/42"] },
          createElement(GrammarAdminDetailPage),
        ),
      ),
    );

    expect(markup).toContain("Đang kiểm tra phiên đăng nhập...");
    expect(markup).not.toContain("Ví dụ minh họa");
  });
});
