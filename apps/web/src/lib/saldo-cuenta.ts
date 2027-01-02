/* El saldo que trae cada estado de una cuenta de debito: se guarda en la base como un cierre (hasta = dia, total = saldo). */
import { useMemo } from "react";
import { saldoEnCuentas, type EstadosGuardados } from "@cf/shared";
import { toast } from "sonner";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInternos } from "@/lib/conciliacion";
import { useEstadosGuardados, useRegistradas, useTarjetas } from "@/lib/data";
import { useEjemplo } from "@/lib/ejemplo-activo";
import { queryClient } from "@/lib/query";

const CLAVE = ["estados-tarjeta"];
/** Uno detras de otro: cada envio parte de lo que dejo el anterior */
let cola: Promise<unknown> = Promise.resolve();

/** `quitar`: se retiro ese archivo y su saldo ya no cuenta. */
export function guardarSaldo(id: number, { monto, hasta }: { monto: number; hasta: string }, quitar = false): Promise<unknown> {
  if (useEjemplo.getState().activo) return Promise.resolve();
  return (cola = cola.then(async () => {
    const { token } = useAuth.getState();
    try {
      const actual = await apiRequest<{ Disponible: boolean; Tarjetas: Record<number, EstadosGuardados> }>("/estados-tarjeta", { token });
      if (!actual.Disponible) return;
      const previos = actual.Tarjetas[id]?.cierres ?? [];
      const igual = previos.find((c) => c.hasta === hasta);
      if (quitar ? !igual : igual?.total === monto) return;
      const cierres = [...previos.filter((c) => c.hasta !== hasta), ...(quitar ? [] : [{ hasta, total: monto }])];
      await apiRequest(`/estados-tarjeta/${id}`, { method: "PUT", token, body: { cierres, pagos: [] } });
      await queryClient.invalidateQueries({ queryKey: CLAVE });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 403)) toast.error("No se pudo guardar el saldo de la cuenta", { description: "Sus movimientos sí se registraron. Vuelva a subir el estado más tarde." });
    }
  }));
}

/** Cuanto tiene en sus cuentas y billeteras. `fallo`: no se pudo consultar. */
export function useSaldo() {
  const estados = useEstadosGuardados();
  const { data: movimientos } = useRegistradas();
  const { data: tarjetas, isError } = useTarjetas();
  const internos = useInternos();
  const saldo = useMemo(() => (tarjetas && movimientos && estados.data ? saldoEnCuentas(tarjetas, movimientos, internos, estados.data.Tarjetas ?? {}) : null), [tarjetas, movimientos, internos, estados.data]);
  return { saldo, fallo: isError || estados.isError || estados.data?.Disponible === false };
}
