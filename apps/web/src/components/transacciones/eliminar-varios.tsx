import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { SIN_TARJETA } from "@/components/transacciones/gasto-tarjeta";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { nombreTarjeta } from "@/lib/bancos";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useRefrescar } from "@/lib/data";
import { mesDe } from "@/lib/filtro-mes";
import { formatMoney } from "@/lib/format";
import type { Tarjeta, Transaccion } from "@/lib/types";
import { useUI } from "@/lib/ui-store";

/* Elimina de una vez lo registrado con una tarjeta (o todas) en un mes (o todos). */

const TODAS = "todas";
const SELECTOR = "h-12 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const contar = (n: number) => `${n} movimiento${n === 1 ? "" : "s"}`;
const nombreMes = (mes: string) => new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)) - 1, 1).toLocaleDateString("es-PE", { month: "long", year: "numeric" });

export function EliminarVarios({ open, onOpenChange, movimientos, tarjetas, tarjetaInicial, mesInicial, token }: {
  open: boolean;
  onOpenChange: (abierto: boolean) => void;
  /** Todo lo registrado, tambien los envios a su propio nombre */
  movimientos: Transaccion[];
  tarjetas: Tarjeta[];
  /** Lo que se estaba viendo en la lista */
  tarjetaInicial: number | null;
  mesInicial: string;
  token: string;
}) {
  const [tarjeta, setTarjeta] = useState("");
  const [mes, setMes] = useState("");
  const [eliminando, setEliminando] = useState(false);
  const refrescar = useRefrescar();
  const olvidarEstados = useUI((s) => s.olvidarEstados);

  useEffect(() => {
    if (!open) return;
    setTarjeta(tarjetaInicial === null ? "" : String(tarjetaInicial));
    setMes(mesInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir: despues manda lo que elija la persona
  }, [open]);

  const suTarjeta = useMemo(() => {
    const conocidas = new Set(tarjetas.map((t) => t.Id));
    return (m: Transaccion) => String(m.TarjetaId && conocidas.has(m.TarjetaId) ? m.TarjetaId : SIN_TARJETA);
  }, [tarjetas]);
  const deTarjeta = useMemo(() => (tarjeta ? movimientos.filter((m) => (tarjeta === TODAS ? suTarjeta(m) !== String(SIN_TARJETA) : suTarjeta(m) === tarjeta)) : []), [movimientos, tarjeta, suTarjeta]);
  const meses = useMemo(() => [...new Set([...movimientos.map(mesDe), ...(mesInicial ? [mesInicial] : [])])].sort().reverse(), [movimientos, mesInicial]);
  const elegidos = useMemo(() => deTarjeta.filter((m) => !mes || mesDe(m) === mes), [deTarjeta, mes]);
  const sumar = (tipo: "I" | "G") => elegidos.reduce((s, m) => s + (m.categoria?.Tipo === tipo ? m.Monto : 0), 0);
  const haySinTarjeta = movimientos.some((m) => suTarjeta(m) === String(SIN_TARJETA));

  async function eliminar() {
    const donde = tarjeta === TODAS ? "todas sus tarjetas" : tarjeta === String(SIN_TARJETA) ? "lo que no tiene tarjeta" : tarjetas.filter((t) => String(t.Id) === tarjeta).map(nombreTarjeta)[0];
    const motivos = elegidos.filter((m) => m.Motivo).length;
    if (!(await confirmar(`¿Eliminar ${contar(elegidos.length)}?`, `De ${donde}, ${mes ? nombreMes(mes) : "de todos los meses"}${motivos ? `. Se pierden ${motivos} con motivo escrito` : ""}. También se quitan los pagos leídos de sus estados de cuenta. No se puede deshacer.`))) return;
    setEliminando(true);
    let hechos = 0;
    try {
      const Ids = elegidos.map((m) => m.Id);
      // En grupos, por el limite de la API
      for (let i = 0; i < Ids.length; i += 1000) hechos += (await apiRequest<{ retirados: number }>("/transacciones/retirar", { method: "POST", body: { Ids: Ids.slice(i, i + 1000) }, token })).retirados;
      olvidarEstados(tarjetas.map((t) => t.Id).filter((id) => tarjeta === TODAS || String(id) === tarjeta), mes);
      toast.success(hechos === 1 ? "1 movimiento eliminado" : `${hechos} movimientos eliminados`);
      onOpenChange(false);
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo eliminar"), hechos ? { description: `Se eliminaron ${hechos} de ${elegidos.length}. Vuelva a intentarlo con el resto.` } : undefined);
    } finally {
      await refrescar("transacciones");
      setEliminando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(a) => !eliminando && onOpenChange(a)}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Eliminar varios</DialogTitle>
          <DialogDescription>Elija de qué tarjeta y de qué mes.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="eliminar-tarjeta">Tarjeta</Label>
          <select id="eliminar-tarjeta" value={tarjeta} disabled={eliminando} onChange={(e) => setTarjeta(e.target.value)} className={SELECTOR}>
            <option value="" disabled>Elija una tarjeta</option>
            {tarjetas.map((t) => <option key={t.Id} value={t.Id}>{nombreTarjeta(t)}</option>)}
            <option value={TODAS}>Todas las tarjetas</option>
            {haySinTarjeta && <option value={SIN_TARJETA}>Sin tarjeta (sueldos, efectivo)</option>}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="eliminar-mes">Mes</Label>
          <select id="eliminar-mes" value={mes} disabled={eliminando} onChange={(e) => setMes(e.target.value)} className={SELECTOR}>
            <option value="">Todos los meses</option>
            {meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
          </select>
        </div>
        {tarjeta && (
          <div role="status" className="rounded-xl bg-muted p-3 text-sm">
            <p className="font-semibold">{elegidos.length ? contar(elegidos.length) : "No hay movimientos"}</p>
            {elegidos.length > 0 && <p className="text-muted-foreground">Gastos {formatMoney(sumar("G"))} · Ingresos {formatMoney(sumar("I"))}</p>}
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" className="h-12 sm:flex-1" disabled={eliminando} onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="button" className="h-12 text-destructive sm:flex-1" disabled={eliminando || !elegidos.length} onClick={() => void eliminar()}>
            {eliminando && <Loader2 className="animate-spin" />}
            {eliminando ? "Eliminando..." : elegidos.length ? `Eliminar ${elegidos.length}` : "Eliminar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
