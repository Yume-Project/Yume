import { createContext, useContext } from "react";

import type { AuthUser } from "@app/shared";
export type { AuthUser } from "@app/shared";

export type AuthContextType = {
  user: AuthUser | null;
  isLoading: boolean;
  sessionError: string | null;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextType | undefined>(
  undefined,
);

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
