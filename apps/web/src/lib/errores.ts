/* Avisa al servidor de lo que fallo en la pantalla, para que el administrador pueda ayudar. Lo que falla en la API ya lo anota ella. */
import { ApiError, apiRequest } from "@/lib/api";
import { soporte } from "@/lib/soporte-activo";
import { useAuth } from "@/lib/auth";

/** Ruido del navegador o de sus extensiones */
const AJENO = /^Script error|ResizeObserver loop|extension:\/\//i;

export function avisarError(e: unknown): void {
  const { token } = useAuth.getState();
  if (!token || soporte || e instanceof ApiError || (e instanceof DOMException && e.name === "AbortError")) return;
  const Mensaje = (e instanceof Error ? `${e.name === "Error" ? "" : `${e.name}: `}${e.message}` : String(e)).slice(0, 500).trim();
  if (!Mensaje || AJENO.test(Mensaje) || (e instanceof Error && /extension:\/\//.test(e.stack ?? ""))) return;
  void apiRequest("/errores", { method: "POST", token, body: { Lugar: location.pathname.slice(0, 100), Mensaje } }).catch(() => undefined);
}

/** Tambien lo que nadie atrapo, como una pantalla que se queda en blanco. */
export function vigilarErrores(): void {
  window.addEventListener("error", (ev) => avisarError(ev.error ?? ev.message));
  window.addEventListener("unhandledrejection", (ev) => avisarError(ev.reason));
}
