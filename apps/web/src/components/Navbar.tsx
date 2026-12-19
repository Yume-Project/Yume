import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../contexts/auth-context";
import Avatar from "./Avatar";
import NavbarNotifications from "./NavbarNotifications";
import "./Navbar.css";
import "./Editorial.css";

const links = [
  { to: "/", label: "Trang chủ" },
  { to: "/words", label: "Từ vựng" },
  { to: "/kanji", label: "Kanji" },
  { to: "/grammar", label: "Ngữ pháp" },
  { to: "/reading", label: "Luyện đọc" },
  { to: "/flashcards", label: "Flashcard" },
];

export default function Navbar() {
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const menuId = useId();
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    function closeDisclosures(event: Event) {
      const header = headerRef.current;
      if (!header) return;
      const escape = event instanceof KeyboardEvent && event.key === "Escape";
      if (
        !escape &&
        (event.type !== "pointerdown" || header.contains(event.target as Node))
      )
        return;
      header.querySelectorAll("details[open]").forEach((element) => {
        element.removeAttribute("open");
        if (escape && element.contains(document.activeElement))
          element.querySelector("summary")?.focus();
      });
      if (escape) setMenuOpen(false);
    }
    document.addEventListener("keydown", closeDisclosures);
    document.addEventListener("pointerdown", closeDisclosures);
    return () => {
      document.removeEventListener("keydown", closeDisclosures);
      document.removeEventListener("pointerdown", closeDisclosures);
    };
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const closeMenu = () => {
    setMenuOpen(false);
    headerRef.current
      ?.querySelectorAll("details[open]")
      .forEach((element) => element.removeAttribute("open"));
  };

  async function handleLogout() {
    setLogoutError("");
    try {
      await logout();
      closeMenu();
      void navigate("/login");
    } catch {
      setLogoutError("Đăng xuất thất bại. Vui lòng thử lại.");
    }
  }

  return (
    <header className="navbar" ref={headerRef}>
      <div className="nav-container">
        <Link
          to="/"
          className="nav-brand"
          aria-label="YUME, trang chủ"
          onClick={closeMenu}
        >
          <img
            src="/brand-mark.svg"
            alt=""
            className="brand-logo"
            width="50"
            height="50"
          />
          <span className="editorial-wordmark">
            yume<span>.</span>
          </span>
        </Link>
        <button
          type="button"
          className="nav-button nav-button--outline nav-menu-toggle"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => setMenuOpen((open) => !open)}
        >
          Menu
        </button>
        <div id={menuId} className="nav-navigation" data-open={menuOpen}>
          <nav className="nav-links" aria-label="Điều hướng chính">
            {links.map(({ to, label }) => {
              const isCurrentPage = pathname === to;
              const isActive =
                isCurrentPage || (to !== "/" && pathname.startsWith(to + "/"));
              return (
                <Link
                  key={to}
                  to={to}
                  onClick={closeMenu}
                  aria-current={
                    isCurrentPage ? "page" : isActive ? "location" : undefined
                  }
                  className={isActive ? "active" : undefined}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="nav-actions" aria-busy={isLoading}>
            {!isLoading &&
              (user ? (
                <>
                  <NavbarNotifications key={`notifications-${user.id}`} />
                  <details className="nav-popover" key={`profile-${user.id}`}>
                    <summary className="nav-button nav-button--outline">
                      <Avatar
                        name={user.displayName}
                        avatarKey={user.avatarKey}
                      />
                      <span>{user.displayName}</span>
                    </summary>
                    <div className="nav-popover-panel">
                      <Link to="/profile" onClick={closeMenu}>
                        Hồ sơ
                      </Link>
                      {user.role === "ADMIN" && (
                        <>
                          <strong>Quản trị</strong>
                          <Link to="/admin/dashboard" onClick={closeMenu}>
                            Dashboard
                          </Link>
                          <Link to="/admin/users" onClick={closeMenu}>
                            Quản lý người dùng
                          </Link>
                        </>
                      )}
                      <button type="button" onClick={() => void handleLogout()}>
                        Đăng xuất
                      </button>
                      {logoutError && <p role="alert">{logoutError}</p>}
                    </div>
                  </details>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="nav-button nav-button--text"
                    onClick={closeMenu}
                  >
                    Đăng nhập
                  </Link>
                  <Link
                    to="/register"
                    className="nav-button"
                    onClick={closeMenu}
                  >
                    Đăng ký
                  </Link>
                </>
              ))}
          </div>
        </div>
      </div>
    </header>
  );
}
