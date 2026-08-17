"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiRequest } from "@/lib/api";
import type { AuthResponse, Usuario } from "@/lib/types";

/* ============================================================================
   AUTH CONTEXT - sesion del usuario en el frontend
   ----------------------------------------------------------------------------
   - Token y usuario persistidos en localStorage (claves cf_token / cf_user).
   - login() / register() llaman a la API y guardan la sesion.
   - logout() limpia todo (usado por RequireAuth y la pagina Perfil).
============================================================================ */

const TOKEN_KEY = "cf_token";
const USER_KEY = "cf_user";

type AuthContextValue = {
  user: Usuario | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (nombre: string, email: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredSession(): { token: string | null; user: Usuario | null } {
  if (typeof window === "undefined") return { token: null, user: null };
  try {
    const token = window.localStorage.getItem(TOKEN_KEY);
    const userRaw = window.localStorage.getItem(USER_KEY);
    return {
      token,
      user: userRaw ? (JSON.parse(userRaw) as Usuario) : null,
    };
  } catch {
    return { token: null, user: null };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const initial = readStoredSession();
  const [token, setToken] = useState<string | null>(initial.token);
  const [user, setUser] = useState<Usuario | null>(initial.user);

  const persist = useCallback((data: AuthResponse) => {
    window.localStorage.setItem(TOKEN_KEY, data.accessToken);
    window.localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    setToken(data.accessToken);
    setUser(data.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiRequest<AuthResponse>("/auth/login", {
        method: "POST",
        body: { Email: email, Password: password },
      });
      persist(data);
    },
    [persist],
  );

  const register = useCallback(
    async (nombre: string, email: string, password: string) => {
      const data = await apiRequest<AuthResponse>("/auth/registro", {
        method: "POST",
        body: { Nombre: nombre, Email: email, Password: password },
      });
      persist(data);
    },
    [persist],
  );

  const logout = useCallback(() => {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, token, login, register, logout }),
    [user, token, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}