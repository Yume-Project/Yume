import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../contexts/auth-context";
import HomeNotifications from "./HomeNotifications";
import { learningLinks } from "./home-navigation";

export default function HomeHeader() {
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLogoutError("");
    try {
      await logout();
      void navigate("/login");
    } catch {
      setLogoutError("Đăng xuất thất bại. Vui lòng thử lại.");
    }
  }

  return (
    <header className="yume-home__header">
      <div className="yume-home__container yume-home__header-inner">
        <Link className="yume-home__brand" to="/" aria-label="YUME, trang chủ">
          YUME
        </Link>
        <button
          className="yume-home__menu-toggle yume-home__button yume-home__button--outline"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="home-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          Menu
        </button>
        <div
          id="home-navigation"
          className="yume-home__navigation"
          data-open={menuOpen}
        >
          <nav className="yume-home__links" aria-label="Điều hướng chính">
            {learningLinks.map(({ to, label }) => (
              <Link
                key={to}
                to={
                  to === "/grammar" && user?.role === "ADMIN"
                    ? "/admin/grammar"
                    : to
                }
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="yume-home__account" aria-busy={isLoading}>
            {!isLoading &&
              (user ? (
                <>
                  <HomeNotifications key={user.id} />
                  <details className="yume-home__popover">
                    <summary className="yume-home__button yume-home__button--outline">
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
                    <div className="yume-home__popover-panel">
                      <Link to="/profile">Hồ sơ</Link>
                      {user.role === "ADMIN" && (
                        <>
                          <Link to="/admin/dashboard">Dashboard</Link>
                          <Link to="/admin/users">Quản lý người dùng</Link>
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
                    className="yume-home__button yume-home__button--text"
                    to="/login"
                  >
                    Đăng nhập
                  </Link>
                  <Link className="yume-home__button" to="/register">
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
