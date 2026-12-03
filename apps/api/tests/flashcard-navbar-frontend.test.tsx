// @ts-expect-error React is resolved from the web workspace for this SSR test.
import { createElement } from "../../web/node_modules/react/index.js";
// @ts-expect-error React DOM is resolved from the web workspace for this SSR test.
import { renderToStaticMarkup } from "../../web/node_modules/react-dom/server.js";
import { MemoryRouter } from "../../web/node_modules/react-router/dist/development/index.js";
import { describe, expect, it } from "vitest";
import Navbar from "../../web/src/components/Navbar.js";
import { AuthContext } from "../../web/src/contexts/auth-context.js";

function renderNavbar(role: "ADMIN" | "USER" | null, pathname = "/") {
  return renderToStaticMarkup(
    createElement(
      AuthContext.Provider,
      {
        value: {
          user: role
            ? {
                id: 1,
                displayName: "Yume User",
                email: "user@example.com",
                role,
              }
            : null,
          isLoading: false,
          refreshUser: async () => {},
          logout: async () => {},
        },
      },
      createElement(
        MemoryRouter,
        { initialEntries: [pathname] },
        createElement(Navbar),
      ),
    ),
  );
}

describe("Flashcard navigation", () => {
  it.each(["ADMIN", "USER"] as const)(
    "shows the Flashcard link to authenticated %s users",
    (role) => {
      const markup = renderNavbar(role);

      expect(markup).toContain('href="/flashcards"');
      expect(markup).toContain("Flashcard");
    },
  );

  it.each(["/", "/reading"])(
    "shows the Flashcard link to guests on %s",
    (path) => {
      expect(renderNavbar(null, path)).toContain('href="/flashcards"');
    },
  );

  it("marks Trang chủ active only on the homepage", () => {
    expect(renderNavbar(null)).toMatch(
      /aria-current="page" class="active" href="\/"[^>]*>Trang chủ<\/a>/,
    );
    expect(renderNavbar(null, "/reading")).toMatch(
      /<a href="\/"[^>]*>Trang chủ<\/a>/,
    );
  });

  it("marks the deck list link active", () => {
    expect(renderNavbar("USER", "/flashcards")).toMatch(
      /class="active" href="\/flashcards"/,
    );
  });
});
