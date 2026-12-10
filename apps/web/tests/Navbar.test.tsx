import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "../../api/node_modules/vitest";
import Navbar from "../src/components/Navbar";
import { AuthContext } from "../src/contexts/auth-context";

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
          sessionError: null,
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

describe("Navbar navigation by role", () => {
  it("sends ADMIN to grammar management and marks it active", () => {
    const markup = renderNavbar("ADMIN", "/admin/grammar/42/edit");

    expect(markup).toMatch(/class="active" href="\/admin\/grammar"/);
  });

  it.each(["USER", null] as const)(
    "%s uses public grammar and does not see admin navigation",
    (role) => {
      const markup = renderNavbar(role, "/grammar");

      expect(markup).toMatch(/class="active" href="\/grammar"/);
      expect(markup).not.toContain("/admin/dashboard");
      expect(markup).not.toContain("/admin/users");
      expect(markup).not.toContain("/admin/grammar");
    },
  );

  it("keeps reading on the shared route and removes forum and navbar search", () => {
    for (const role of ["ADMIN", "USER", null] as const) {
      const markup = renderNavbar(role);

      expect(markup).toContain('href="/reading"');
      expect(markup).not.toContain("/forum");
      expect(markup).not.toContain('type="search"');
      expect(markup).not.toContain("nav-search");
    }
  });

  it("shows the administration menu only to ADMIN", () => {
    expect(renderNavbar("ADMIN")).toContain("Quản trị");
    expect(renderNavbar("USER")).not.toContain("Quản trị");
    expect(renderNavbar(null)).not.toContain("Quản trị");
  });

  it("keeps the guest registration and login actions", () => {
    const markup = renderNavbar(null);

    expect(markup).toContain('href="/register"');
    expect(markup).toContain('href="/login"');
  });
});
