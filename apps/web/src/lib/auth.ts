/* Sesion del usuario (Zustand). Se conservan las claves cf_token / cf_user. */
import { create } from "zustand";
import { apiRequest } from "@/lib/api";
import { SESION_NUEVA } from "@/lib/borrador";
import { cerrarSoporte, soporte } from "@/lib/soporte-activo";
import { esteEquipo } from "@/lib/equipo";
import { queryClient } from "@/lib/query";
import type { AuthResponse, Usuario } from "@/lib/types";

const TOKEN_KEY = "cf_token";
const USER_KEY = "cf_user";

type AuthState = {
  user: Usuario | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  loginGoogle: (token: string) => Promise<void>;
  /** Pide la cuenta; no inicia sesion: la acepta un administrador */
  register: (nombre: string, email: string, password: string) => Promise<{ pendiente: boolean }>;
  /** Tras cambiarlo en Mi perfil */
  renombrar: (nombre: string) => void;
  logout: () => void;
};

function leerSesion(): { token: string | null; user: Usuario | null } {
  if (soporte) return { token: soporte.token, user: soporte.user };
  try {
    const userRaw = window.localStorage.getItem(USER_KEY);
    return {
      token: window.localStorage.getItem(TOKEN_KEY),
      user: userRaw ? (JSON.parse(userRaw) as Usuario) : null,
    };
  } catch {
    return { token: null, user: null };
  }
}

export const useAuth = create<AuthState>()((set, get) => {
  const guardar = (data: AuthResponse) => {
    sessionStorage.removeItem(SESION_NUEVA); // vuelve a la pantalla donde se quedo
    queryClient.clear(); // nunca mezclar datos de dos usuarios
    window.localStorage.setItem(TOKEN_KEY, data.accessToken);
    window.localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    set({ token: data.accessToken, user: data.user });
  };
  return {
    ...leerSesion(),
    login: async (email, password) =>
      guardar(await apiRequest<AuthResponse>("/auth/login", { method: "POST", body: { Email: email, Password: password, Equipo: esteEquipo() } })),
    loginGoogle: async (token) => guardar(await apiRequest<AuthResponse>("/auth/google", { method: "POST", body: { Token: token, Equipo: esteEquipo() } })),
    register: (nombre, email, password) =>
      apiRequest("/auth/registro", { method: "POST", body: { Nombre: nombre, Email: email, Password: password } }),
    renombrar: (nombre) => {
      const { user } = get();
      if (!user) return;
      window.localStorage.setItem(USER_KEY, JSON.stringify({ ...user, nombre }));
      set({ user: { ...user, nombre } });
    },
    logout: () => {
      const { token } = get();
      // En modo soporte no se cierra nada: se vuelve a la cuenta del administrador
      if (soporte) return void apiRequest("/soporte/salir", { method: "POST", token }).catch(() => undefined).then(cerrarSoporte);
      if (token) void apiRequest("/auth/salir", { method: "POST", token }).catch(() => undefined); // aqui se cierra igual
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(USER_KEY);
      queryClient.clear();
      set({ token: null, user: null });
    },
  };
});
