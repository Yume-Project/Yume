import { describe, expect, it } from "vitest";
// @ts-expect-error React is resolved from the web workspace for this SSR test.
import { createElement } from "../../web/node_modules/react/index.js";
// @ts-expect-error React DOM is resolved from the web workspace for this SSR test.
import { renderToStaticMarkup } from "../../web/node_modules/react-dom/server.js";
import type { GrammarListItem } from "@app/shared";
import GrammarCard from "../../web/src/features/grammar/components/GrammarCard.js";
import GrammarPreview from "../../web/src/features/grammar/components/GrammarPreview.js";
import GrammarListPage, {
  type GrammarListLocationState,
} from "../../web/src/features/grammar/pages/GrammarListPage.js";
import { AuthContext } from "../../web/src/contexts/auth-context.js";
import { MemoryRouter } from "../../web/node_modules/react-router/dist/development/index.js";

function renderWithRouter(element: unknown, state?: GrammarListLocationState) {
  return renderToStaticMarkup(
    createElement(
      AuthContext.Provider,
      {
        value: {
          user: null,
          isLoading: false,
          refreshUser: async () => {},
          logout: async () => {},
        },
      },
      createElement(
        MemoryRouter,
        { initialEntries: [{ pathname: "/grammar", state }] },
        element,
      ),
    ),
  );
}

const grammar: GrammarListItem = {
  id: 15,
  title: "Xin phép, cho phép",
  pattern: "〜てもいいです",
  meaning: "Làm ~ cũng được",
  jlpt: 4,
};

describe("grammar list frontend", () => {
  it("renders search, the JLPT filter, and a submit button", () => {
    const markup = renderWithRouter(createElement(GrammarListPage));

    expect(markup).toContain('role="search"');
    expect(markup).toContain('type="search"');
    expect(markup).toContain("Tất cả");
    expect(markup).toMatch(/<button type="submit"[^>]*>Tìm kiếm<\/button>/);
  });

  it("restores keyword and JLPT level when coming back from a detail page", () => {
    const markup = renderWithRouter(createElement(GrammarListPage), {
      page: 1,
      keyword: "được",
      jlpt: "4",
    });

    expect(markup).toContain('value="được"');
    expect(markup).toMatch(/<option value="4" selected="">N4<\/option>/);
    expect(markup).toContain('aria-label="Xóa tìm kiếm"');
  });

  it("starts with an empty search when opened directly", () => {
    const markup = renderWithRouter(createElement(GrammarListPage));

    expect(markup).toContain('value=""');
    expect(markup).not.toContain('aria-label="Xóa tìm kiếm"');
  });

  it("renders a selectable result with the pattern, JLPT, and meaning", () => {
    const markup = renderWithRouter(
      createElement(GrammarCard, {
        grammar,
        selected: true,
        onSelect: () => {},
      }),
    );

    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain(">N4</span>");
    expect(markup).toContain("〜てもいいです");
    expect(markup).toContain("Làm ~ cũng được");
  });

  it("shows the saved example and translation in the preview with a detail link", () => {
    const markup = renderWithRouter(
      createElement(GrammarPreview, {
        grammar,
        listState: { jlpt: "4", selectedId: grammar.id },
        example: {
          id: 8,
          japanese: "ここに座ってもいいです。",
          vietnamese: "Bạn có thể ngồi đây.",
        },
        isLoading: false,
      }),
    );

    expect(markup).toContain('href="/grammar/15"');
    expect(markup).toContain("Xin phép, cho phép");
    expect(markup).toContain(
      '<blockquote lang="ja">ここに座ってもいいです。</blockquote>',
    );
    expect(markup).toContain("<figcaption>Bạn có thể ngồi đây.</figcaption>");
  });
});
