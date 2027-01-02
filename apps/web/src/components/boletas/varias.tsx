import { useMemo, useState } from "react";
import { pagoFinal, sueldoNeto, type BoletaLeida } from "@cf/shared";
import { CircleCheck, Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Estado } from "@/components/comun";
import type { Leido } from "@/components/subir-pdf";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { clasificar, nombreBoleta } from "@/lib/boletas";
import { mensajeError, useRefrescar } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import type { Boleta, Transaccion } from "@/lib/types";

/** Varias boletas subidas juntas: se guardan las que cuadran y las demas se revisan una por una. */
export function VariasBoletas({ subida, guardadas, movimientos, onRevisar, onCerrar }: {
  subida: { leidas: BoletaLeida[]; fallidos: Leido[] } | null; guardadas: Boleta[]; movimientos?: Transaccion[]; onRevisar: (b: BoletaLeida) => void; onCerrar: () => void;
}) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [guardando, setGuardando] = useState(false);
  const lista = useMemo(() => clasificar(subida?.leidas ?? [], guardadas, movimientos), [subida, guardadas, movimientos]);
  const listas = lista.flatMap((s) => (s.datos ? [s.datos] : []));
  const repetidas = (subida?.leidas.length ?? 0) - lista.length;
  const pendientes = lista.filter((s) => s.estado === "revisar").length;

  async function guardar() {
    setGuardando(true);
    let hechas = 0;
    try {
      for (const datos of listas) {
        await apiRequest("/boletas", { method: "PUT", body: datos, token });
        hechas++;
      }
      toast.success(hechas === 1 ? "Boleta guardada" : `${hechas} boletas guardadas`);
      if (!pendientes) onCerrar();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo guardar"), { description: hechas ? `Se guardaron ${hechas} de ${listas.length}.` : undefined });
    } finally {
      await refrescar("boletas", "transacciones", "plan-mensual");
      setGuardando(false);
    }
  }

  return (
    <Dialog open={!!subida} onOpenChange={(a) => !a && !guardando && onCerrar()}>
      <DialogContent className="max-h-seguro grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Revise sus boletas</DialogTitle>
          <DialogDescription>
            {lista.length} {lista.length === 1 ? "boleta" : "boletas"}{repetidas > 0 && `, sin contar ${repetidas === 1 ? "1 repetida" : `${repetidas} repetidas`}`}. Solo se guardan las que suman lo que dice su boleta.
          </DialogDescription>
        </DialogHeader>
        <ul aria-label="Boletas leídas" className="-mx-2 divide-y divide-border overflow-y-auto border-y border-border px-2 tabular-nums">
          {lista.map(({ boleta: b, estado, motivo }, k) => {
            const neto = b.Ingresos === null ? null : sueldoNeto(b.Ingresos, b.Descuentos);
            const final = b.Ingresos === null ? null : pagoFinal(b.Ingresos, b.Descuentos);
            return (
              <li key={k} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">{b.Mes ? nombreBoleta({ Tipo: b.Tipo, Mes: b.Mes }) : "Mes sin reconocer"}
                    {estado === "igual" ? <Estado tono="neutro">Ya guardada</Estado> : estado === "revisar" ? <Estado tono="mal"><TriangleAlert aria-hidden="true" /> Revisar</Estado> : <Estado tono="bien"><CircleCheck aria-hidden="true" /> Cuadra</Estado>}</p>
                  {motivo ? <p className="text-xs text-destructive">{motivo}</p> : <p className="text-xs text-muted-foreground">{estado === "reemplaza" ? "Reemplaza la que ya guardó" : final !== neto && final !== null ? `Pago final: ${formatMoney(final)}` : "Ingreso neto"}</p>}
                </div>
                {estado === "revisar" ? <Button variant="outline" className="h-11 shrink-0" aria-label={`Revisar ${b.Mes ? nombreBoleta({ Tipo: b.Tipo, Mes: b.Mes }) : "boleta sin mes"}`} onClick={() => onRevisar(b)}>Revisar</Button>
                  : neto !== null && <span className="shrink-0 font-semibold">{formatMoney(neto)}</span>}
              </li>
            );
          })}
          {subida?.fallidos.map((f, k) => <li key={`f${k}`} className="py-3"><p className="truncate font-medium" title={f.nombre}>{f.nombre}</p><p className="text-xs text-destructive">{f.error}</p></li>)}
        </ul>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" className="h-12 sm:flex-1" disabled={guardando} onClick={onCerrar}>{listas.length ? "Cancelar" : "Cerrar"}</Button>
          {listas.length > 0 && <Button type="button" className="h-12 sm:flex-1" disabled={guardando} onClick={() => void guardar()}>{guardando && <Loader2 className="animate-spin" />} {listas.length === 1 ? "Guardar 1 boleta" : `Guardar ${listas.length} boletas`}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
