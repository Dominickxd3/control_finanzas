/* Cinco minutos sin uso cierran la sesion, con la pagina abierta, cerrada o en segundo plano.
   La hora del ultimo uso es una sola para todas las pestañas; el servidor cierra por su cuenta la que ya no da señales. */
import { API_URL } from "@/lib/api";
import { soporte } from "@/lib/soporte-activo";

export const LIMITE_MS = 5 * 60_000;
/** Cuanto antes se avisa */
export const AVISO_MS = 60_000;
/** Un video de ayuda que se esta reproduciendo tambien es uso */
export const USO_VIDEO = "cf-video";
const ULTIMO_USO = "cf_actividad";
const MOTIVO = "cf_inactivo";

export const marcarUso = () => localStorage.setItem(ULTIMO_USO, String(Date.now()));

/** Lo que queda de sesion; 0 o menos: ya vencio. Sin hora anotada empieza a contar ahora. */
export function restante(): number {
  const uso = Number(localStorage.getItem(ULTIMO_USO));
  const pasado = Date.now() - uso;
  if (uso && pasado >= 0) return LIMITE_MS - pasado;
  marcarUso();
  return LIMITE_MS;
}

/** Borra la sesion de este equipo, tambien la del administrador si estaba en otra cuenta. Lo que se escribia se conserva. */
export function cerrarPorInactividad(): void {
  const salir = (ruta: string, token?: string | null) => token && void fetch(`${API_URL}${ruta}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => undefined);
  salir("/soporte/salir", soporte?.token);
  salir("/auth/salir", localStorage.getItem("cf_token"));
  for (const k of ["cf_token", "cf_user", ULTIMO_USO]) localStorage.removeItem(k);
  localStorage.setItem(MOTIVO, "1");
  if (!soporte) return;
  sessionStorage.clear();
  window.location.replace("/login");
}

export const cerradaPorInactividad = () => localStorage.getItem(MOTIVO) !== null;

export function sesionIniciada(): void {
  localStorage.removeItem(MOTIVO);
  marcarUso();
}
