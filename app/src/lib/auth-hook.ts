import { createContext, useContext } from "react";
import type { MeData } from "./api.ts";

export interface AuthContextValue {
  me: MeData | null;
  loading: boolean;
  error: string | null;
  refreshMe: () => Promise<MeData | null>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
