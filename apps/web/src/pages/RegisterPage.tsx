import { useState } from "react";
import { Link } from "react-router";
import AuthPageLayout from "../features/auth/AuthPageLayout";
import PasswordField from "../features/auth/PasswordField";

function RegisterPage() {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordsVisible, setPasswordsVisible] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setFieldError(null);
    setSuccess("");

    if (!displayName.trim()) {
      setFieldError({ id: "displayName", message: "Vui lòng nhập họ và tên." });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

    if (!emailPattern.test(normalizedEmail)) {
      setFieldError({ id: "email", message: "Vui lòng nhập email hợp lệ." });
      return;
    }

    if (password.length < 8) {
      setFieldError({
        id: "password",
        message: "Mật khẩu phải có ít nhất 8 ký tự.",
      });
      return;
    }

    if (password !== confirmPassword) {
      setFieldError({
        id: "confirmPassword",
        message: "Mật khẩu xác nhận không khớp.",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          displayName: displayName.trim(),
          email: normalizedEmail,
          password,
          confirmPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const message =
          typeof data.message === "string"
            ? data.message
            : typeof data.error === "string"
              ? data.error
              : "Đăng ký thất bại. Vui lòng thử lại.";

        throw new Error(message);
      }

      const verificationResponse = await fetch(
        "/api/auth/verification/request",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email: normalizedEmail }),
        },
      );

      if (!verificationResponse.ok) {
        throw new Error(
          "Tài khoản đã được tạo, nhưng chưa gửi được yêu cầu xác minh email. Vui lòng thử gửi lại sau.",
        );
      }

      setSuccess(
        "Đăng ký thành công! Vui lòng kiểm tra email để xác minh tài khoản. Nếu chưa thấy thư, hãy kiểm tra cả mục Spam.",
      );

      setDisplayName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
      setPasswordsVisible(false);
      setFieldError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể kết nối đến máy chủ.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function togglePasswords() {
    setPasswordsVisible((visible) => !visible);
  }

  function errorFor(id: string) {
    return fieldError?.id === id ? fieldError.message : undefined;
  }

  return (
    <AuthPageLayout
      title="Tạo tài khoản"
      description="Bắt đầu học tiếng Nhật theo nhịp của bạn."
      footer={
        <>
          Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit}>
        <div className="auth-field">
          <label htmlFor="displayName">Họ và tên</label>
          <input
            id="displayName"
            type="text"
            autoComplete="name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            aria-invalid={Boolean(errorFor("displayName"))}
            aria-describedby={
              errorFor("displayName") ? "displayName-error" : undefined
            }
            required
          />
          {errorFor("displayName") && (
            <p className="auth-error" id="displayName-error" role="alert">
              {errorFor("displayName")}
            </p>
          )}
        </div>
        <div className="auth-field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(errorFor("email"))}
            aria-describedby={errorFor("email") ? "email-error" : undefined}
            required
          />
          {errorFor("email") && (
            <p className="auth-error" id="email-error" role="alert">
              {errorFor("email")}
            </p>
          )}
        </div>
        <PasswordField
          id="password"
          toggleControls="password confirmPassword"
          toggleLabel="cả hai mật khẩu"
          label="Mật khẩu"
          visible={passwordsVisible}
          onToggle={togglePasswords}
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errorFor("password")}
          minLength={8}
          required
        />
        <PasswordField
          id="confirmPassword"
          toggleControls="password confirmPassword"
          toggleLabel="cả hai mật khẩu"
          onToggle={togglePasswords}
          label="Nhập lại mật khẩu"
          visible={passwordsVisible}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          error={errorFor("confirmPassword")}
          required
        />
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        {success && (
          <p className="auth-success" role="status">
            {success}
          </p>
        )}
        <button type="submit" className="auth-submit" disabled={isSubmitting}>
          {isSubmitting ? "Đang đăng ký..." : "Đăng ký"}
        </button>
      </form>
    </AuthPageLayout>
  );
}

export default RegisterPage;
