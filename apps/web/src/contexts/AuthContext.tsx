import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { authUserSchema } from "@app/shared";
import { AuthContext, type AuthUser } from "./auth-context";
import "./AuthContext.css";

async function fetchCurrentUser(): Promise<AuthUser | null> {
  const response = await fetch("/api/auth/me", {
    method: "GET",
    credentials: "include",
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Session service unavailable");
  const data = await response.json();
  return authUserSchema.parse(data.user);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const generation = useRef(0);

  const refreshUser = useCallback(async () => {
    const request = ++generation.current;
    await fetchCurrentUser().then(
      (current) => {
        if (request !== generation.current) return;
        setUser(current);
        setSessionError(null);
        setIsLoading(false);
      },
      () => {
        if (request !== generation.current) return;
        setSessionError(
          "Không thể kiểm tra phiên đăng nhập. Vui lòng thử lại.",
        );
        setIsLoading(false);
      },
    );
  }, []);

  async function logout() {
    const response = await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    });
    if (!response.ok) throw new Error("Đăng xuất thất bại.");
    // Discard an earlier /me response arriving after logout has completed.
    generation.current++;
    setUser(null);
    setSessionError(null);
    setIsLoading(false);
  }

  useEffect(() => {
    const lifecycle = generation;
    void refreshUser();
    return () => {
      lifecycle.current++;
    };
  }, [refreshUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionError,
        // Guards must wait for a trustworthy answer rather than treating an
        // unavailable initial session lookup as proof that the visitor is a guest.
        isLoading: isLoading || Boolean(sessionError && !user),
        refreshUser,
        logout,
      }}
    >
      {sessionError && (
        <div className="session-service-error" role="alert">
          <span>{sessionError}</span>
          <button
            type="button"
            disabled={retrying}
            onClick={async () => {
              setRetrying(true);
              try {
                await refreshUser();
              } finally {
                setRetrying(false);
              }
            }}
          >
            {retrying ? "Đang thử lại..." : "Thử lại phiên đăng nhập"}
          </button>
        </div>
      )}
      {children}
    </AuthContext.Provider>
  );
}
