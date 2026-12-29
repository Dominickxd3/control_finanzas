/* Sincronizacion con la API (TanStack Query). La clave es el nombre del recurso,
   el mismo que envia el servidor por SSE. */
import { useMemo } from "react";
import { conBilleteras } from "@cf/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Boleta, Categoria, CorreoAvisos, IngresoRegistrado, MetaAhorro, Persona, PlanMensual, Tarjeta, Transaccion, Usuario } from "@/lib/types";

function useRecurso<T>(clave: string, ruta = `/${clave}`, activo = true) {
  const token = useAuth((s) => s.token);
  return useQuery({
    queryKey: [clave],
    queryFn: () => apiRequest<T>(ruta, { token }),
    enabled: !!token && activo,
  });
}

export const useTransacciones = () => useRecurso<Transaccion[]>("transacciones");
export const useCategorias = () => useRecurso<Categoria[]>("categorias");
export const useMetas = () => useRecurso<MetaAhorro[]>("metas-ahorro");
export const useTarjetas = () => useRecurso<Tarjeta[]>("tarjetas");
export const usePerfil = () => useRecurso<Usuario>("perfil", "/auth/perfil");
export const usePlanMensual = () => useRecurso<PlanMensual>("plan-mensual");
export const useBoletas = () => useRecurso<Boleta[]>("boletas");
export const useCorreoAvisos = () => useRecurso<CorreoAvisos>("correo-avisos");
/** Todos los movimientos, con lo pagado por sus billeteras vinculadas a nombre de esta tarjeta */
export function useMovimientosDe(tarjetaId: number) {
  const { data: movimientos } = useTransacciones();
  const { data: tarjetas } = useTarjetas();
  return useMemo(() => conBilleteras(tarjetaId, tarjetas ?? [], movimientos ?? []), [tarjetaId, tarjetas, movimientos]);
}
/** Solo se pide si la cuenta es de administrador */
export const useAdministracion = () =>
  useRecurso<{ usuarios: Persona[]; accesos: IngresoRegistrado[]; sesionActual: number | null }>("administracion", "/administracion", !!usePerfil().data?.admin);

/** Vuelve a pedir los recursos indicados (o todos). */
export function useRefrescar() {
  const client = useQueryClient();
  return (...claves: string[]) =>
    claves.length
      ? Promise.all(claves.map((c) => client.invalidateQueries({ queryKey: [c] })))
      : client.invalidateQueries();
}

export const mensajeError = (e: unknown, defecto: string) => (e instanceof Error ? e.message : defecto);
