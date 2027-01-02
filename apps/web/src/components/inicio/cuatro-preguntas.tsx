import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { CalendarDays, ChartPie, ChevronRight, CreditCard, FileUp, Landmark, Plus, SlidersHorizontal, type LucideIcon } from "lucide-react";

import { ProximosPagos, usePagos } from "@/components/tarjetas/por-pagar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { nombreTarjeta } from "@/lib/bancos";
import { usePlanMensual } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { limiteGasto, resumenMes } from "@/lib/plan";
import { useSaldo } from "@/lib/saldo-cuenta";
import type { Tarjeta, Transaccion } from "@/lib/types";
import { cn } from "@/lib/utils";

/* Lo primero del Inicio: cuanto me queda, cuanto tengo, cuanto debo y cuando pago. Siempre del mes en curso.
   A la vista solo el monto; el detalle se abre al tocar. */

const sumar = (l: number[]) => Math.round(l.reduce((s, v) => s + v, 0) * 100) / 100;
const deTarjeta = (t?: Tarjeta) => `/tarjetas?tarjeta=${t?.Id}`;

export function CuatroPreguntas({ tarjetas, transacciones }: { /** null: no se pudieron consultar */ tarjetas: Tarjeta[] | null; transacciones: Transaccion[] }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
        <Queda transacciones={transacciones} />
        <Tengo tarjetas={tarjetas} />
        <Debo tarjetas={tarjetas} />
      </div>
      <ProximosPagos tarjetas={tarjetas ?? []} />
    </>
  );
}

function Queda({ transacciones }: { transacciones: Transaccion[] }) {
  const { data: plan, isLoading } = usePlanMensual();
  const dia = new Date().toDateString();
  const { ingresos, gastos, diasRestantes } = useMemo(() => resumenMes(transacciones, new Date(dia)), [transacciones, dia]);
  const limite = limiteGasto(plan);
  const queda = Math.round(((limite ?? ingresos) - gastos) * 100) / 100;
  const caja = { id: "queda", icono: ChartPie, titulo: "¿Cuánto me queda este mes?", className: "col-span-2" };
  if (isLoading) return <Pregunta {...caja}><Skeleton className="h-9 w-40" /></Pregunta>;
  if (!limite && !ingresos) return <Pregunta {...caja}><Falta titulo="Fije cuánto quiere gastar" a="/perfil" icono={SlidersHorizontal} boton="Fijar mi plan" /></Pregunta>;
  return (
    <Pregunta {...caja} detalle={
      <Filas filas={[
        limite ? ["Puede gastar al mes", formatMoney(limite)] : ["Recibió este mes", formatMoney(ingresos)],
        ["Gastó este mes", formatMoney(gastos)],
        [queda < 0 ? "Se pasó por" : "Le queda", formatMoney(Math.abs(queda))],
        ...(queda > 0 ? [["Por día, hasta fin de mes", formatMoney(queda / diasRestantes)] as Fila] : []),
      ]} />
    }>
      <p className={cn("text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl", queda < 0 && "text-destructive")}>{queda < 0 && <span className="text-base font-medium sm:text-lg">Se pasó por </span>}{formatMoney(Math.abs(queda))}</p>
      {limite ? <Progress value={Math.min((gastos / limite) * 100, 100)} aria-label="Gastado de su límite" className={`mt-1 h-2 ${queda < 0 ? "mes-pasado" : ""}`} /> : null}
    </Pregunta>
  );
}

function Tengo({ tarjetas }: { tarjetas: Tarjeta[] | null }) {
  const { saldo, fallo } = useSaldo();
  const faltan = (saldo?.sinSaldo ?? []).flatMap((id) => tarjetas?.find((t) => t.Id === id) ?? []);
  const caja = { id: "tengo", icono: Landmark, titulo: "¿Cuánto tengo?" };
  if (fallo) return <Pregunta {...caja}><Nota>No disponible por ahora</Nota></Pregunta>;
  if (!saldo) return <Pregunta {...caja}><Skeleton className="h-7 w-24" /></Pregunta>;
  if (saldo.total === null) return (
    <Pregunta {...caja}>
      {faltan.length ? <Falta titulo="Falta su saldo" a={deTarjeta(faltan[0])} icono={FileUp} boton="Subir estado" />
        : tarjetas?.some((t) => t.Tipo === "D") ? <Nota>Solo se calcula en soles</Nota>
        : <Falta titulo="Sin cuenta aún" a="/tarjetas" icono={Plus} boton="Agregar" />}
    </Pregunta>
  );
  return (
    <Pregunta {...caja} falta={faltan.length ? `Falta${faltan.length === 1 ? " 1 cuenta" : `n ${faltan.length} cuentas`}` : undefined} detalle={
      <>
        <Filas filas={[["Tiene", formatMoney(saldo.total)], ...(saldo.desde ? [["Saldo del banco al", formatDate(saldo.desde)] as Fila] : [])]} />
        <Nota>{saldo.desde ? "Al saldo de su estado de cuenta se le suma lo que recibió después y se le resta lo que gastó." : "Es el saldo de sus billeteras."}</Nota>
        {faltan.map((t) => <Accion key={t.Id} a={deTarjeta(t)} icono={FileUp}>Subir estado de {nombreTarjeta(t)}</Accion>)}
      </>
    }><Monto v={saldo.total} /></Pregunta>
  );
}

function Debo({ tarjetas }: { tarjetas: Tarjeta[] | null }) {
  const lista = usePagos(tarjetas ?? []);
  const credito = tarjetas?.filter((t) => t.Tipo === "C") ?? [];
  const caja = { id: "debo", icono: CreditCard, titulo: "¿Cuánto debo?" };
  if (!tarjetas) return <Pregunta {...caja}><Nota>No disponible por ahora</Nota></Pregunta>;
  if (!lista) return <Pregunta {...caja}><Skeleton className="h-7 w-24" /></Pregunta>;
  /** Cerro su periodo sin consumos registrados: no se sabe cuanto es */
  const dudosas = lista.filter((e) => e.sinDatos && !e.falta).map((e) => e.t);
  const sinFechas = credito.filter((t) => !lista.some((e) => e.t.Id === t.Id));
  const debe = sumar(lista.map((e) => e.falta));
  const luego = sumar(lista.map((e) => e.siguiente?.total ?? 0));
  if (credito.length && !lista.length) return <Pregunta {...caja}><Falta titulo="Falta el día de pago" a={deTarjeta(credito[0])} icono={CalendarDays} boton="Completar" /></Pregunta>;
  if (dudosas.length && !debe) return <Pregunta {...caja}><Falta titulo="Por confirmar" a={deTarjeta(dudosas[0])} icono={FileUp} boton="Subir estado" /></Pregunta>;
  const faltan = dudosas.length + sinFechas.length;
  return (
    <Pregunta {...caja} falta={faltan ? `Falta${faltan === 1 ? " 1 tarjeta" : `n ${faltan} tarjetas`}` : undefined} detalle={
      <>
        {credito.length ? <Filas filas={[...lista.filter((e) => e.falta > 0).map((e): Fila => [nombreTarjeta(e.t), formatMoney(e.falta)]), ["Próximo pago", formatMoney(debe)], ...(luego > 0 ? [["Después de ese pago", formatMoney(luego)] as Fila] : [])]} />
          : <Nota>No tiene tarjetas de crédito.</Nota>}
        {dudosas.map((t) => <Accion key={t.Id} a={deTarjeta(t)} icono={FileUp}>Subir estado de {nombreTarjeta(t)}</Accion>)}
        {sinFechas.map((t) => <Accion key={t.Id} a={deTarjeta(t)} icono={CalendarDays}>Día de pago de {nombreTarjeta(t)}</Accion>)}
      </>
    }><Monto v={debe} /></Pregunta>
  );
}

/** Con `detalle`, toda la caja se toca y lo abre en una ventana */
function Pregunta({ id, icono: Icono, titulo, className, falta, detalle, children }: { id: string; icono: LucideIcon; titulo: string; className?: string; falta?: string; detalle?: ReactNode; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <section aria-labelledby={`inicio-${id}`} className={cn("relative flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 transition-colors sm:p-4", detalle && "hover:bg-muted/50", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground max-[359px]:hidden sm:size-8"><Icono className="size-4" aria-hidden="true" /></span>
        <h2 id={`inicio-${id}`} className="min-w-0 flex-1 text-[13px] leading-tight font-medium tracking-tight text-muted-foreground sm:text-sm">{titulo}</h2>
        {detalle && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </div>
      {children}
      {falta && <p className="t-nota font-medium text-amber-800 dark:text-amber-300">{falta}</p>}
      {detalle && (
        <>
          <button type="button" aria-label={`Ver detalle: ${titulo}`} onClick={() => setAbierto(true)} className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <Dialog open={abierto} onOpenChange={setAbierto}>
            <DialogContent>
              <DialogHeader><DialogTitle>{titulo}</DialogTitle><DialogDescription className="sr-only">De dónde sale este monto</DialogDescription></DialogHeader>
              <div className="flex flex-col gap-4">{detalle}</div>
            </DialogContent>
          </Dialog>
        </>
      )}
    </section>
  );
}

type Fila = [string, string];
const Filas = ({ filas }: { filas: Fila[] }) => (
  <dl className="divide-y divide-border">{filas.map(([nombre, valor]) => <div key={nombre} className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm"><dt className="min-w-0 text-muted-foreground">{nombre}</dt><dd className="shrink-0 font-semibold tabular-nums">{valor}</dd></div>)}</dl>
);
/** Lo que falta para responder la pregunta, con el boton que lo resuelve */
const Falta = ({ titulo, a, icono, boton }: { titulo: string; a: string; icono: LucideIcon; boton: string }) => (
  <><p className="text-base leading-tight font-semibold tracking-tight">{titulo}</p><Accion a={a} icono={icono}>{boton}</Accion></>
);
function Accion({ a, icono: Icono, children }: { a: string; icono: LucideIcon; children: ReactNode }) {
  return <Button asChild variant="outline" className="mt-auto h-11 w-full min-w-0 px-3"><Link to={a}><Icono aria-hidden="true" /><span className="truncate">{children}</span></Link></Button>;
}
const Monto = ({ v }: { v: number }) => <p className={cn("text-xl font-semibold tracking-tight break-words tabular-nums max-[359px]:text-lg sm:text-2xl", v < 0 && "text-destructive")}>{formatMoney(v)}</p>;
const Nota = ({ children }: { children: ReactNode }) => <p className="t-nota text-muted-foreground">{children}</p>;
