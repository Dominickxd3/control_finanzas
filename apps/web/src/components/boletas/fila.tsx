import type { ReactNode } from "react";
import { pagoFinal } from "@cf/shared";
import { ChevronDown, CircleCheck, Pencil, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Estado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { claveBoleta, type Deposito, nombreBoleta, nombreMes, tipoDe, TIPOS } from "@/lib/boletas";
import { formatDate, formatMoney } from "@/lib/format";
import type { Boleta, Transaccion } from "@/lib/types";

const quitado = (b: Boleta) => Math.round((b.Ingresos - b.Neto) * 100) / 100;

function Nombre({ b }: { b: Boleta }) {
  return <span className="flex flex-wrap items-center gap-x-2 gap-y-1">{nombreMes(b.Mes)}{tipoDe(b) !== "M" && <Estado tono="neutro">{TIPOS[tipoDe(b)].nombre}</Estado>}</span>;
}

/** Una boleta de la lista. En pantallas angostas su detalle (children) se abre debajo; en las anchas va al costado. */
export function FilaBoleta({ b, abierta, alCostado, onAbrir, children }: { b: Boleta; abierta: boolean; alCostado: boolean; onAbrir: () => void; children?: ReactNode }) {
  const clave = claveBoleta(b);
  return (
    <li id={`boleta-${clave}`} className="scroll-mt-4">
      <h3>
        <button type="button" onClick={onAbrir} {...(alCostado ? { "aria-pressed": abierta } : { "aria-expanded": abierta, "aria-controls": `detalle-${clave}` })}
          className={`flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left text-sm tabular-nums outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5 ${alCostado && abierta ? "bg-muted" : ""}`}>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-4">
            <span className={`min-w-0 sm:flex-1 ${abierta ? "font-semibold" : "font-medium"}`}><Nombre b={b} /></span>
            <span className="text-xs font-normal whitespace-nowrap text-muted-foreground sm:text-sm">{quitado(b) > 0 ? `Descuentos: ${formatMoney(quitado(b))}` : "Sin descuentos"}</span>
          </span>
          <span className="shrink-0 text-right text-base font-semibold sm:w-28">{formatMoney(b.Neto)}</span>
          {!alCostado && <ChevronDown aria-hidden="true" className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${abierta ? "rotate-180" : ""}`} />}
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {abierta && !alCostado && (
          <motion.div id={`detalle-${clave}`} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease: "easeOut" }} className="overflow-hidden">
            <div className="px-4 pt-2 pb-5 sm:px-5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/** De donde sale el neto de una boleta. conTitulo: va sola, al costado de la lista. */
export function DetalleBoleta({ b, anterior, ingreso, pagos, conTitulo, onEditar, onEliminar, children }: {
  b: Boleta; /** La del sueldo anterior, para comparar */ anterior?: Boleta; ingreso?: Transaccion; /** Cada adelanto y el pago final, buscados en sus ingresos */ pagos: Deposito[]; conTitulo?: boolean;
  onEditar: () => void; onEliminar: () => void; /** Acciones propias de esta boleta */ children?: ReactNode;
}) {
  const adelantos = b.Descuentos.filter((d) => d.Adelanto);
  const sueltos: (Pick<Deposito, "nombre" | "monto"> & Partial<Deposito>)[] = [...adelantos.map((d) => ({ nombre: d.Nombre, monto: d.Monto })), { nombre: "Pago final", monto: pagoFinal(b.Ingresos, b.Descuentos) }];
  const cambio = anterior ? Math.round((b.Neto - anterior.Neto) * 100) / 100 : 0;
  const parte = b.Ingresos > 0 ? Math.min(100, Math.max(0, (b.Neto / b.Ingresos) * 100)) : 100;
  return (
    <div className="flex min-w-0 flex-col gap-5 text-sm tabular-nums">
      {conTitulo && (
        <div className="flex flex-col gap-1">
          <h2 className="font-medium"><Nombre b={b} /></h2>
          <p className="text-3xl font-semibold tracking-tight">{formatMoney(b.Neto)}</p>
        </div>
      )}
      {cambio !== 0 && <p className={`text-muted-foreground ${conTitulo ? "-mt-4" : ""}`}>{formatMoney(Math.abs(cambio))} {cambio > 0 ? "más" : "menos"} que en {nombreMes(anterior!.Mes).toLowerCase()}</p>}
      {quitado(b) > 0 && (
        <div className="flex flex-col gap-2">
          <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
            <span className={`${TIPOS[tipoDe(b)].relleno} transition-[width] duration-300`} style={{ width: `${parte}%` }} />
            <span className="flex-1 bg-foreground/15" />
          </div>
          <p className="flex justify-between gap-4 text-xs text-muted-foreground"><span>Recibe {Math.round(parte)} %</span><span>Le descuentan {100 - Math.round(parte)} %</span></p>
        </div>
      )}
      <dl className="flex flex-col divide-y divide-border border-y border-border *:flex *:justify-between *:gap-4 *:py-2.5 [&_dd]:shrink-0">
        <div><dt>{tipoDe(b) === "M" ? "Sueldo bruto" : "Ingresos"}</dt><dd>{formatMoney(b.Ingresos)}</dd></div>
        {b.Descuentos.filter((d) => !d.Adelanto).map((d, k) => <div key={k} className="text-muted-foreground"><dt className="min-w-0 truncate" title={d.Nombre}>{d.Nombre}</dt><dd>-{formatMoney(d.Monto)}</dd></div>)}
        <div className="font-semibold"><dt>{tipoDe(b) === "M" ? "Ingreso neto del mes" : "Recibe"}</dt><dd>{formatMoney(b.Neto)}</dd></div>
      </dl>
      {adelantos.length > 0 && (
        <section aria-label="Cómo lo recibió" className="flex flex-col gap-1">
          <h3 className="font-medium">Cómo lo recibió</h3>
          <ul className="divide-y divide-border">
            {(pagos.length > 1 ? pagos : sueltos).map((p, k) => {
              const visto = p.propio ?? p.otros?.find((t) => Math.abs(t.Monto - p.monto) < 0.005);
              return (
                <li key={k} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1"><span className="block truncate" title={p.nombre}>{p.nombre}</span>
                    <span className="block text-xs text-muted-foreground">{visto ? `En sus ingresos el ${formatDate(visto.Fecha)}` : "Sin ingreso registrado"}</span></span>
                  {visto && <CircleCheck className="size-4 shrink-0 text-positivo" aria-hidden="true" />}
                  <span className="shrink-0 font-semibold">{formatMoney(p.monto)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {ingreso && !adelantos.length && <p className="flex gap-2"><CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Registrado como ingreso el {formatDate(ingreso.Fecha)}</p>}
      <div className="flex flex-col gap-2">
        {children}
        <div className="flex gap-2">
          <Button variant="outline" className="h-11 flex-1" aria-label={`Editar ${nombreBoleta(b)}`} onClick={onEditar}><Pencil /> Editar</Button>
          <Button variant="outline" className="h-11 flex-1 text-destructive hover:text-destructive" aria-label={`Eliminar ${nombreBoleta(b)}`} onClick={onEliminar}><Trash2 /> Eliminar</Button>
        </div>
      </div>
    </div>
  );
}
