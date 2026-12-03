import { useId, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../contexts/auth-context";
import NavbarNotifications from "./NavbarNotifications";
import "./Navbar.css";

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
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const closeMenu = () => setMenuOpen(false);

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
    <header className="navbar">
      <div className="nav-container">
        <Link
          to="/"
          className="nav-brand"
          aria-label="YUME, trang chủ"
          onClick={closeMenu}
        >
          <img
            src="/logo.png"
            alt=""
            className="brand-logo"
            width="50"
            height="50"
          />
          <span>YUME</span>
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
              const target =
                to === "/grammar" && user?.role === "ADMIN"
                  ? "/admin/grammar"
                  : to;
              const isCurrentPage = pathname === target;
              const isActive =
                isCurrentPage ||
                (target !== "/" && pathname.startsWith(target + "/"));
              return (
                <Link
                  key={to}
                  to={target}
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
                  <NavbarNotifications key={user.id} />
                  <details className="nav-popover" key={user.id}>
                    <summary className="nav-button nav-button--outline">
                      {user.avatarKey && (
                        <img
                          src={`/uploads/${user.avatarKey}`}
                          alt=""
                          width="24"
                          height="24"
                        />
                      )}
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
