/* Lo que se estaba escribiendo y la ultima pantalla, para continuar al volver.
   Quedan solo en este navegador, separados por usuario y pantalla; los borradores vencen a los 7 dias. */
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { useEjemplo } from "@/lib/ejemplo-activo";
import { almacen } from "@/lib/soporte-activo";
import { useAuth } from "@/lib/auth";

const VENCE_MS = 7 * 86_400_000;
export const SESION_NUEVA = "cf_abierta";
const llave = (clave: string) => `cf_${clave}:${useAuth.getState().user?.id ?? 0}`;
const llaveBorrador = (clave: string) => llave(`borrador_${clave}:${window.location.pathname}`);

export function leerBorrador<T>(clave: string): T | null {
  try {
    const { en, valor } = JSON.parse(almacen().getItem(llaveBorrador(clave)) ?? "{}") as { en?: number; valor?: T };
    return en && Date.now() - en < VENCE_MS && valor ? valor : null;
  } catch {
    return null;
  }
}

/** Guarda lo escrito mientras el formulario esta abierto y lo olvida al cerrarlo (guardar o cancelar).
    `valor` null: aun no hay nada que conservar. Va despues del efecto que llena el formulario. */
export function useBorrador(clave: string, abierto: boolean, valor: object | null) {
  const texto = valor && JSON.stringify(valor);
  const uso = useRef<{ inicial: string | null; cambio: boolean } | null>(null);
  useEffect(() => {
    const k = llaveBorrador(clave);
    if (!abierto) {
      if (uso.current) almacen().removeItem(k);
      uso.current = null;
      return;
    }
    uso.current ??= { inicial: texto, cambio: false };
    if (texto !== uso.current.inicial) uso.current.cambio = true;
    if (!uso.current.cambio) return; // recien abierto: no pisar el borrador que se va a recuperar
    if (texto) almacen().setItem(k, `{"en":${Date.now()},"valor":${texto}}`);
    else almacen().removeItem(k);
  }, [clave, abierto, texto]);
}

export const avisarRecuperado = () => toast.info("Recuperamos lo que estaba escribiendo", { id: "borrador" });

/** Al entrar a la pantalla, una vez que cargaron sus datos, vuelve a abrir el formulario que quedo a medias. */
export function useReabrir<T>(clave: string, listo: boolean, abrir: (borrador: T) => void) {
  const actual = useRef(abrir);
  actual.current = abrir;
  useEffect(() => {
    const b = listo && !useEjemplo.getState().activo ? leerBorrador<T>(clave) : null;
    if (b) actual.current(b);
  }, [clave, listo]);
}

/** Al abrir la aplicacion o ingresar, vuelve a la ultima pantalla. Despues solo la recuerda. */
export function useUltimaRuta(pathname: string) {
  const token = useAuth((s) => s.token);
  const navigate = useNavigate();
  useEffect(() => {
    if (!token) return;
    const recienAbierta = !sessionStorage.getItem(SESION_NUEVA);
    sessionStorage.setItem(SESION_NUEVA, "1");
    const ultima = almacen().getItem(llave("ruta"));
    if (recienAbierta && pathname === "/" && ultima && ultima !== "/") void navigate(ultima, { replace: true });
    else almacen().setItem(llave("ruta"), pathname);
  }, [token, pathname, navigate]);
}
