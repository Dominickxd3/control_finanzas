/* Sabe si la API responde. Si esta detenida se muestra la pantalla de mantenimiento, y se quita sola al volver. */
import { create } from "zustand";
import { API_URL } from "@/lib/api";
import { queryClient } from "@/lib/query";

/** "detenido": el servidor contesto que la app no esta. "sin-respuesta": nadie contesto, y podria ser el internet de la persona. */
type Estado = "activo" | "detenido" | "sin-respuesta";
export const useServicio = create<{ estado: Estado }>()(() => ({ estado: "activo" }));

/** La API siempre responde JSON, tambien sus errores. Un 502, 503 o 504 sin JSON es del servidor web: la app esta detenida. */
export const esCaida = (r: { status: number; headers: Headers }) =>
  r.status >= 502 && r.status <= 504 && !r.headers.get("content-type")?.includes("json");

let enCurso: Promise<void> | null = null;

/** Pregunta a la API si responde. Varias llamadas a la vez comparten la misma pregunta. */
export function comprobarServicio(): Promise<void> {
  if (!navigator.onLine) return Promise.resolve(); // sin internet hay otro aviso
  return (enCurso ??= fetch(`${API_URL}/auth/config`, { cache: "no-store", signal: AbortSignal.timeout(8000) })
    .then((r): Estado => (esCaida(r) ? "detenido" : "activo"), (): Estado => (navigator.onLine ? "sin-respuesta" : "activo"))
    .then((estado) => {
      const antes = useServicio.getState().estado;
      if (estado === antes) return;
      useServicio.setState({ estado });
      if (estado === "activo") void queryClient.invalidateQueries(); // pudo haber cambios mientras tanto
    })
    .finally(() => { enCurso = null; }));
}
