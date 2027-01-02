/* Sincronizacion con la API (TanStack Query). La clave es el nombre del recurso,
   el mismo que envia el servidor por SSE. */
import { useMemo } from "react";
import { conBilleteras, separarPropios, type EstadosGuardados } from "@cf/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Boleta, Buzon, Categoria, Configuracion, CorreoAvisos, ErrorRegistrado, Importacion, IngresoRegistrado, MetaAhorro, Persona, PlanMensual, PlantillaBoleta, Sesion, Soporte, Tarjeta, Telegram, Transaccion, Usuario, VideoAyuda } from "@/lib/types";

function useRecurso<T>(clave: string, ruta = `/${clave}`, activo = true) {
  const token = useAuth((s) => s.token);
  return useQuery({
    queryKey: [clave],
    queryFn: () => apiRequest<T>(ruta, { token }),
    enabled: !!token && activo,
  });
}

export const useCategorias = () => useRecurso<Categoria[]>("categorias");
export const useMetas = () => useRecurso<MetaAhorro[]>("metas-ahorro");
export const useTarjetas = () => useRecurso<Tarjeta[]>("tarjetas");
export const usePerfil = () => useRecurso<Usuario>("perfil", "/auth/perfil");
export const useSesiones = () => useRecurso<Sesion[]>("sesiones", "/auth/sesiones");
export const usePlanMensual = () => useRecurso<PlanMensual>("plan-mensual");
export const useBoletas = () => useRecurso<Boleta[]>("boletas");
export const useBuzon = () => useRecurso<Buzon>("buzon");
/** Cierres, linea y pagos leidos de los estados de cuenta. Falta el script 022 si no esta disponible */
export const useEstadosGuardados = () => useRecurso<{ Disponible: boolean; Tarjetas: Record<number, EstadosGuardados> }>("estados-tarjeta");
export const useTelegram = () => useRecurso<Telegram>("telegram");
export const useCorreoAvisos = () => useRecurso<CorreoAvisos>("correo-avisos");
/** Todo lo guardado, tambien lo que se envio a si mismo: para saldos y para no importar dos veces */
export const useRegistradas = () => useRecurso<Transaccion[]>("transacciones");
function useSeparadas(datos?: Transaccion[]) {
  const guardado = useAuth((s) => s.user?.nombre);
  const titular = usePerfil().data?.nombre ?? guardado;
  const { data: tarjetas } = useTarjetas();
  return useMemo(() => datos && separarPropios(datos, titular, tarjetas ?? []), [datos, titular, tarjetas]);
}
/** Ingresos y gastos, sin los envios a su propio nombre */
export function useTransacciones() {
  const { data: todas, error, isLoading, dataUpdatedAt } = useRegistradas();
  return { data: useSeparadas(todas)?.resto, error, isLoading, dataUpdatedAt };
}
/** Lo que se envio a si mismo: se muestra como traslado y no suma */
export const useEnviosPropios = () => useSeparadas(useRegistradas().data)?.propios;

/** Todos los movimientos, con lo pagado por sus billeteras vinculadas a nombre de esta tarjeta */
export function useMovimientosDe(tarjetaId: number) {
  const { data: movimientos } = useTransacciones();
  const { data: tarjetas } = useTarjetas();
  return useMemo(() => conBilleteras(tarjetaId, tarjetas ?? [], movimientos ?? []), [tarjetaId, tarjetas, movimientos]);
}
/** Solo se pide si la cuenta es de administrador */
export const useAdministracion = () =>
  useRecurso<{ usuarios: Persona[]; accesos: IngresoRegistrado[]; sesionActual: number | null }>("administracion", "/administracion", !!usePerfil().data?.admin);

export const useErroresDe = (id: number) => useRecurso<{ Disponible: boolean; Errores: ErrorRegistrado[] }>(`errores-${id}`, `/errores/${id}`);

export const useConfiguracionDe = (id: number) => useRecurso<Configuracion>(`configuracion-${id}`, `/administracion/personas/${id}`);
export const useImportaciones = () => useRecurso<{ Disponible: boolean; Importaciones: Importacion[] }>("importaciones");
/** Empresas con nombres propios en su boleta */
export const usePlantillas = () => useRecurso<PlantillaBoleta[]>("plantillas", "/importaciones/plantillas");
export const useVideos = () => useRecurso<{ Disponible: boolean; Videos: VideoAyuda[] }>("videos");
export const useSoporte = () => useRecurso<Soporte>("soporte");

/** Vuelve a pedir los recursos indicados (o todos). */
export function useRefrescar() {
  const client = useQueryClient();
  return (...claves: string[]) =>
    claves.length
      ? Promise.all(claves.map((c) => client.invalidateQueries({ queryKey: [c] })))
      : client.invalidateQueries();
}

export const mensajeError = (e: unknown, defecto: string) => (e instanceof Error ? e.message : defecto);
