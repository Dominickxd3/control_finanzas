/* Modo soporte: un administrador mirando la cuenta de otra persona. Vive solo en esta pestaña y se borra al volver:
   ni su token ni lo que se ve pasan a localStorage, y la sesion del administrador queda intacta. */
import type { Usuario } from "@/lib/types";

export type SoporteActivo = { token: string; user: Usuario; vence: string };
const CLAVE = "cf_soporte";

function leer(): SoporteActivo | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as SoporteActivo | null;
    if (s && Date.parse(s.vence) > Date.now()) return s;
    if (s) sessionStorage.clear();
  } catch {
    // sin almacenamiento no hay modo soporte
  }
  return null;
}

/** Se decide al cargar la pagina: se entra y se sale recargando, para no mezclar datos de dos personas */
export const soporte = leer();
/** Donde guarda la app sus preferencias y borradores */
export const almacen = (): Storage => (soporte ? sessionStorage : localStorage);

export function abrirSoporte(s: SoporteActivo): void {
  const { tema, menuAbierto } = (JSON.parse(localStorage.getItem("cf_ui") ?? "{}") as { state?: { tema?: string; menuAbierto?: boolean } }).state ?? {};
  sessionStorage.clear();
  sessionStorage.setItem(CLAVE, JSON.stringify(s));
  // Se ve igual, sin sonidos ni recorrido; lo demas empieza vacio
  sessionStorage.setItem("cf_ui", JSON.stringify({ state: { tema: tema ?? "claro", menuAbierto: menuAbierto ?? true, sonido: false, recorridoVisto: { [s.user.id]: true }, primerosPasos: { [s.user.id]: "oculto" } }, version: 0 }));
  window.location.assign("/");
}

export function cerrarSoporte(): void {
  sessionStorage.clear();
  window.location.assign("/accesos");
}
