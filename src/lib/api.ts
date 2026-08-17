/* ============================================================================
   CLIENTE API - comunicacion con el backend NestJS
   ----------------------------------------------------------------------------
   - URL base desde NEXT_PUBLIC_API_URL (.env) con fallback de desarrollo.
   - Inyecta el Bearer token automaticamente si se provee.
   - Extrae el mensaje de error de NestJS ({ message }) y lo lanza como
     ApiError con su codigo HTTP.
============================================================================ */

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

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
  const headers: Record<string, string> = {};

  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let message = `Error ${res.status}`;
    try {
      const data = (await res.json()) as { message?: string | string[] };
      if (data.message) {
        message = Array.isArray(data.message) ? data.message.join(", ") : data.message;
      }
    } catch {
      // sin cuerpo JSON: usamos el mensaje generico
    }
    throw new ApiError(message, res.status);
  }

  return (await res.json()) as T;
}