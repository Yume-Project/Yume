import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../contexts/auth-context";
import AuthPageLayout from "../features/auth/AuthPageLayout";
import PasswordField from "../features/auth/PasswordField";
function LoginPage() {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordsVisible, setPasswordsVisible] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(
          data.message || "Đăng nhập thất bại. Vui lòng thử lại.",
        );
        return;
      }
      await refreshUser();
      // Đăng nhập thành công, chuyển về trang chủ.
      void navigate("/");
    } catch {
      setErrorMessage(
        "Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPageLayout
      title="Đăng nhập"
      description="Tiếp tục học tiếng Nhật cùng YUME."
      footer={
        <>
          Chưa có tài khoản? <Link to="/register">Đăng ký</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit}>
        <div className="auth-field">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
        </div>
        <PasswordField
          id="login-password"
          label="Mật khẩu"
          visible={passwordsVisible}
          onToggle={() => setPasswordsVisible((visible) => !visible)}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
        />
        {errorMessage && (
          <p role="alert" className="auth-error">
            {errorMessage}
          </p>
        )}
        <button className="auth-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Đang đăng nhập..." : "Đăng nhập"}
        </button>
      </form>
    </AuthPageLayout>
  );
}

export default LoginPage;
