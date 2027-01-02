import { useEffect, useState, type FormEvent } from "react";
import { ArrowDownRight, ArrowUpRight, Info, Loader2, PiggyBank, TriangleAlert, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { planMensualSchema, totalDescuentos } from "@cf/shared";

import { CampoMonto } from "@/components/campo-monto";
import { aDescuentos, aFilas, FilasDescuentos, type FilaDescuento } from "@/components/descuentos";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { mensajeError, usePlanMensual, useRefrescar } from "@/lib/data";
import { useRecorridoPendiente } from "@/lib/recorrido";
import { useVideoPendiente } from "@/lib/videos";
import { formatMoney } from "@/lib/format";
import type { PlanMensual } from "@/lib/types";
import { validar } from "@/lib/validar";

const RAPIDOS = [50, 70, 80, 90];

type Props = { open: boolean; onOpenChange: (abierto: boolean) => void; actual?: PlanMensual };

export function PlanDialog({ open, onOpenChange, actual }: Props) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [sueldo, setSueldo] = useState("");
  const [descuentos, setDescuentos] = useState<FilaDescuento[]>([]);
  const [otroMonto, setOtroMonto] = useState(false);
  const [ingresoMes, setIngresoMes] = useState("");
  const [gasto, setGasto] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const base = actual?.Sueldo ?? actual?.Ingreso;
    setSueldo(base ? String(base) : "");
    setDescuentos(aFilas(actual?.Descuentos));
    setOtroMonto(!!actual?.IngresoMes);
    setIngresoMes(actual?.IngresoMes ? String(actual.IngresoMes) : "");
    setGasto(actual?.Gasto ? String(actual.Gasto) : "");
  }, [open, actual]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const datos = validar(planMensualSchema, {
      Sueldo: Number(sueldo),
      Descuentos: aDescuentos(descuentos),
      ...(otroMonto ? { IngresoMes: Number(ingresoMes) } : {}),
      ...(gasto ? { Gasto: Number(gasto) } : {}),
    });
    if (!datos) return;
    setGuardando(true);
    try {
      await apiRequest("/plan-mensual", { method: "PUT", body: datos, token });
      await refrescar("plan-mensual");
      toast.success("Plan del mes guardado", { description: gasto ? `Gasto máximo: ${formatMoney(Number(gasto))}` : undefined });
      onOpenChange(false);
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo guardar"));
    } finally {
      setGuardando(false);
    }
  }

  const fijado = !!actual?.Ingreso;
  const quitado = totalDescuentos(aDescuentos(descuentos));
  const neto = Math.round(((Number(sueldo) || 0) - quitado) * 100) / 100;
  const boleta = actual?.Boleta ?? null;
  const recibe = Math.max(0, boleta !== null ? boleta : otroMonto ? Number(ingresoMes) || 0 : neto);
  const mes = new Date().toLocaleDateString("es-PE", { month: "long" }).toLowerCase();
  const parte = (pct: number) => String(Math.round(recibe * pct) / 100);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-md">
        <DialogHeader className="flex-row items-center gap-3 pr-10">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground" aria-hidden="true">
            <WalletCards className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle>{fijado ? "Editar plan del mes" : "Arme su plan del mes"}</DialogTitle>
            <DialogDescription>{actual?.DeBoletas ? `${actual.DeBoletas === 1 ? "Según su boleta" : `Promedio de sus ${actual.DeBoletas} boletas`}. Cambie lo que necesite.` : "Verá cuánto le queda y le avisaremos antes de pasarse."}</DialogDescription>
          </div>
        </DialogHeader>
        <form onSubmit={guardar} className="mt-1 flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="ingreso-mensual" className="font-semibold">
              <ArrowUpRight className="size-4 text-positivo" aria-hidden="true" /> Sueldo mensual
              <span className="font-normal text-muted-foreground">(antes de descuentos)</span>
            </Label>
            <CampoMonto id="ingreso-mensual" required autoFocus value={sueldo} onChange={(e) => setSueldo(e.target.value)} />
          </div>

          <FilasDescuentos filas={descuentos} onChange={setDescuentos} maximo={10} nota="(opcional, según su boleta)" />

          {quitado > 0 && (
            <p aria-live="polite" className={`flex items-baseline justify-between gap-3 border-y border-border py-3 text-sm ${neto <= 0 ? "text-destructive" : ""}`}>
              <span>{neto <= 0 ? "Los descuentos superan su sueldo" : "Su neto al mes"}</span>
              <strong className="text-lg font-semibold tabular-nums">{formatMoney(neto)}</strong>
            </p>
          )}

          {boleta !== null ? (
            <p className="flex items-baseline justify-between gap-3 rounded-xl bg-muted p-4 text-sm">
              <span>En {mes} se usa su boleta</span>
              <strong className="font-semibold tabular-nums">{formatMoney(boleta)}</strong>
            </p>
          ) : <div className="flex flex-col gap-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
              <input type="checkbox" checked={otroMonto} onChange={(e) => setOtroMonto(e.target.checked)} className="size-5 shrink-0 accent-primary" />
              En {mes} recibí otro monto
            </label>
            {otroMonto && (
              <>
                <CampoMonto id="ingreso-mes" aria-label={`Recibido en ${mes}`} required value={ingresoMes} onChange={(e) => setIngresoMes(e.target.value)} />
                <p className="text-xs text-muted-foreground">Vale solo para {mes}. El próximo mes vuelve a su neto.</p>
              </>
            )}
          </div>}

          <div className="flex flex-col gap-2">
            <Label htmlFor="gasto-mensual" className="font-semibold">
              <ArrowDownRight className="size-4 text-destructive" aria-hidden="true" /> Gasto máximo
              <span className="font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <CampoMonto id="gasto-mensual" value={gasto} onChange={(e) => setGasto(e.target.value)} />
            <div role="group" aria-label="Porcentaje de lo que recibe" className="grid grid-cols-4 gap-2">
              {RAPIDOS.map((pct) => (
                <button key={pct} type="button" disabled={!recibe} aria-pressed={!!recibe && gasto === parte(pct)} onClick={() => setGasto(parte(pct))}
                  className="h-11 rounded-full border border-border text-sm font-medium tabular-nums transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-pressed:border-foreground aria-pressed:bg-muted aria-pressed:font-semibold">
                  {pct} %
                </button>
              ))}
            </div>
          </div>

          <Reparto ingreso={recibe} gasto={Number(gasto) || 0} />

          <p className="flex gap-2 text-xs text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            Es solo una referencia: no se suma a su saldo. Registre su sueldo cuando lo reciba.
          </p>
          <DialogFooter className="flex-row gap-2 sm:gap-2">
            <Button type="button" variant="outline" className="h-12 flex-1" onClick={() => onOpenChange(false)}>
              {fijado ? "Cancelar" : "Ahora no"}
            </Button>
            <Button type="submit" disabled={guardando} className="h-12 flex-1">
              {guardando && <Loader2 className="animate-spin" />}
              {guardando ? "Guardando..." : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Como se divide el ingreso entre gasto y ahorro, mientras escribe. */
export function Reparto({ ingreso, gasto }: { ingreso: number; gasto: number }) {
  const ahorro = ingreso - gasto;
  const pct = ingreso ? Math.min(100, (gasto / ingreso) * 100) : 0;
  const listo = ingreso > 0 && gasto > 0;
  return (
    <div className="rounded-xl bg-muted p-4">
      <p aria-live="polite" className={`flex items-center gap-2 text-sm font-semibold ${listo && ahorro < 0 ? "text-destructive" : ""}`}>
        {listo && ahorro < 0 ? <TriangleAlert className="size-4 shrink-0" aria-hidden="true" /> : <PiggyBank className="size-4 shrink-0" aria-hidden="true" />}
        <span>
          {!ingreso ? "Escriba su sueldo para ver el resultado"
            : !gasto ? "Sin gasto máximo, el límite será lo que recibe"
            : ahorro < 0 ? `Gastaría ${formatMoney(-ahorro)} más de lo que recibe`
            : ahorro === 0 ? "Gastaría todo lo que recibe"
            : `Podría ahorrar ${formatMoney(ahorro)} al mes`}
        </span>
      </p>
      <div aria-hidden="true" className="mt-3 flex h-3 overflow-hidden rounded-full bg-border">
        <span className={`transition-[width] duration-300 ease-out motion-reduce:transition-none ${ahorro < 0 ? "bg-destructive" : "bg-primary"}`} style={{ width: `${pct}%` }} />
        <span className="bg-positivo transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${listo ? 100 - pct : 0}%` }} />
      </div>
      {listo && ahorro >= 0 && (
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />Gasto {Math.round(pct)} %</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-positivo" />Ahorro {100 - Math.round(pct)} %</span>
        </div>
      )}
    </div>
  );
}

const LUEGO = "cf_plan_luego";

/** Al ingresar, lo pide si falta. "Ahora no" vale hasta el siguiente inicio de sesion. */
export function PedirPlan() {
  const { data } = usePlanMensual();
  const recorrido = useRecorridoPendiente();
  const video = useVideoPendiente();
  const sesion = useAuth((s) => s.token)?.slice(-12) ?? "";
  const [luego, setLuego] = useState(() => sessionStorage.getItem(LUEGO));
  return (
    <PlanDialog
      open={!recorrido && video === null && data?.Ingreso === null && luego !== sesion}
      onOpenChange={() => {
        sessionStorage.setItem(LUEGO, sesion);
        setLuego(sesion);
      }}
    />
  );
}
