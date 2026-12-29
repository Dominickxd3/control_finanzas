import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Pencil, WalletCards, type LucideIcon } from "lucide-react";

import { PlanDialog } from "@/components/plan-mensual";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { usePlanMensual } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import { limiteGasto, resumenMes } from "@/lib/plan";
import type { Transaccion } from "@/lib/types";

/** El mes en curso dividido en tres: lo recibido, lo gastado y lo que queda. */
export function PlanMes({ transacciones }: { transacciones: Transaccion[] }) {
  const { data: plan } = usePlanMensual();
  const [editar, setEditar] = useState(false);
  const hoy = new Date();
  const dia = hoy.toDateString();
  const { ingresos, gastos, diasRestantes } = useMemo(() => resumenMes(transacciones, new Date(dia)), [transacciones, dia]);
  const limite = limiteGasto(plan);
  const queda = (limite ?? ingresos) - gastos;

  return (
    <section aria-label="Plan del mes" className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Este mes · {hoy.toLocaleDateString("es-PE", { month: "long" })}</h2>
        {plan && (
          <Button variant="outline" className="h-11 px-4" onClick={() => setEditar(true)}>
            <Pencil /> {plan.Ingreso ? "Editar plan" : "Fijar ingreso y gasto"}
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
        <Parte indice={0} icono={ArrowUpRight} titulo="Ingresos" valor={ingresos} color="text-positivo"
          pct={plan?.Ingreso ? (ingresos / plan.Ingreso) * 100 : null} barra="meta-cumplida"
          nota={plan?.Ingreso ? `de ${formatMoney(plan.Ingreso)} que espera recibir` : "Recibido este mes"} />
        <Parte indice={1} icono={ArrowDownRight} titulo="Gastos" valor={gastos} color="text-destructive"
          pct={limite ? (gastos / limite) * 100 : null} barra={limite && gastos > limite ? "mes-pasado" : ""}
          nota={limite ? `de ${formatMoney(limite)} como máximo` : "Gastado este mes"} />
        <Parte indice={2} icono={WalletCards} titulo={queda < 0 ? "Se pasó por" : "Le queda"} valor={Math.abs(queda)}
          color={queda < 0 ? "text-destructive" : ""}
          nota={!limite ? "Ingresos menos gastos" : queda <= 0 ? "Ya usó todo su límite del mes"
            : `${formatMoney(queda / diasRestantes)} por día · ${diasRestantes === 1 ? "último día" : `${diasRestantes} días restantes`}`} />
      </div>
      <PlanDialog open={editar} onOpenChange={setEditar} actual={plan} />
    </section>
  );
}

function Parte({ indice, icono: Icono, titulo, valor, color, nota, pct, barra }: {
  indice: number; icono: LucideIcon; titulo: string; valor: number; color: string; nota: ReactNode; pct?: number | null; barra?: string;
}) {
  return (
    <div className="entra flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-card p-3 last:col-span-2 md:p-4 md:last:col-span-1" style={{ "--i": indice } as CSSProperties}>
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground"><Icono className="size-4" aria-hidden="true" /></span>
        {titulo}
        {pct != null && <span className="ml-auto font-medium tabular-nums">{Math.round(pct)} %</span>}
      </p>
      <p className={`truncate text-lg font-semibold tabular-nums md:text-2xl ${color}`} title={formatMoney(valor)}>{formatMoney(valor)}</p>
      {pct != null && <Progress value={Math.min(pct, 100)} aria-label={titulo} className={`h-2 ${barra}`} />}
      <p className="t-nota text-muted-foreground tabular-nums">{nota}</p>
    </div>
  );
}
