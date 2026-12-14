import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api, authToken } from "../lib/api";
import type { CurrentUser } from "../lib/types";

interface AuthContextValue {
  user: CurrentUser | null;
  ready: boolean;
  login: (username: string, password: string) => Promise<CurrentUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<CurrentUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [ready, setReady] = useState(false);

  const refreshUser = useCallback(async () => {
    if (!authToken.get()) {
      setUser(null);
      return null;
    }
    try {
      const current = await api.auth.me();
      setUser(current);
      return current;
    } catch {
      authToken.clear();
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    void refreshUser().finally(() => setReady(true));
  }, [refreshUser]);

  const login = useCallback(async (username: string, password: string) => {
    const response = await api.auth.login(username, password);
    authToken.set(response.access_token);

    try {
      const current = await api.auth.me();
      setUser(current);
      return current;
    } catch (error) {
      // Do not keep a token when the server cannot confirm the signed-in user.
      authToken.clear();
      setUser(null);
      throw error;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      if (authToken.get()) await api.auth.logout();
    } finally {
      authToken.clear();
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, ready, login, logout, refreshUser }), [
    user, ready, login, logout, refreshUser,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth должен вызываться внутри AuthProvider");
  return context;
}
