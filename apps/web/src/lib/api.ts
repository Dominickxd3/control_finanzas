/* ============================================================================
   CLIENTE API - comunicacion con el backend NestJS
   ----------------------------------------------------------------------------
   - URL base desde VITE_API_URL (.env) con fallback de desarrollo.
   - Inyecta el Bearer token automaticamente si se provee.
   - Extrae el mensaje de error de NestJS ({ message }) y lo lanza como
     ApiError con su codigo HTTP.
============================================================================ */

import { queCambia } from "@cf/shared";
import { useEjemplo } from "@/lib/ejemplo-activo";
import { cerrarSoporte, soporte } from "@/lib/soporte-activo";
import { comprobarServicio } from "@/lib/servicio";

export const API_URL =
  import.meta.env.VITE_API_URL ?? import.meta.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  token?: string | null;
};

export async function apiRequest<T>(
  path: string,
  { method = "GET", body, token }: RequestOptions = {},
): Promise<T> {
  // En el recorrido todo es ficticio: nada de lo que se toque llega a la base
  if (method !== "GET" && useEjemplo.getState().activo && !/^\/(auth|errores|estados-tarjeta)\b/.test(path)) throw new ApiError("Son datos de ejemplo: aquí no se guarda nada.", 0);
  // La API tambien lo impide: aqui solo se dice antes
  if (soporte && method !== "GET" && path !== "/soporte/salir" && !queCambia(path)) throw new ApiError("Desde aquí no puede cambiar su contraseña, sus conexiones ni los permisos.", 0);
  const headers: Record<string, string> = {};

  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    void comprobarServicio();
    throw new ApiError("No se pudo conectar. Intente otra vez en un momento.", 0);
  }
  if (res.status >= 502) void comprobarServicio();

  // Token vencido o invalido: cerrar la sesion y volver al login
  if (res.status === 401 && token && soporte) {
    cerrarSoporte(); // se cerro su sesion o esa cuenta: vuelve a la suya
  } else if (res.status === 401 && token && typeof window !== "undefined") {
    // Si en otra pestaña ya volvio a ingresar, esa sesion sigue: solo se recarga esta
    if (window.localStorage.getItem("cf_token") === token) {
      window.localStorage.removeItem("cf_token");
      window.localStorage.removeItem("cf_user");
    }
    window.location.assign("/login");
  }

  if (!res.ok) {
    const delServidor = "El servidor tuvo un problema. Espere un momento e intente otra vez.";
    let message = res.status >= 500 ? delServidor : `No se pudo completar (error ${res.status}). Recargue la página e intente otra vez.`;
    try {
      const data = (await res.json()) as { message?: string | string[] };
      if (data.message && data.message !== "Internal server error") {
        message = Array.isArray(data.message) ? data.message.join(", ") : data.message;
      }
    } catch {
      // sin cuerpo JSON: usamos el mensaje generico
    }
    throw new ApiError(message, res.status);
  }

  return (await res.json()) as T;
}