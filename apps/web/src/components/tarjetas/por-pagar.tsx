/* Lo que se debe de una tarjeta: el proximo pago y sus compras en cuotas. */
import { useId, useState, type FormEvent } from "react";
import { clavePago, conBilleteras, porPagar, type CuotaTarjeta } from "@cf/shared";
import { BellRing, CircleCheck } from "lucide-react";
import { motion } from "motion/react";
import { Link } from "react-router";
import { toast } from "sonner";

import { Estado } from "@/components/comun";
import { MiniTarjeta } from "@/components/tarjetas/cara";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { nombreTarjeta } from "@/lib/bancos";
import { useTransacciones } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import type { Tarjeta, Transaccion } from "@/lib/types";
import { useUI } from "@/lib/ui-store";

const dia = (f: Date) => f.toLocaleDateString("es-PE", { day: "numeric", month: "short" }).replace(".", "");

/** Lo que falta del proximo pago; lo que indico la persona manda sobre lo detectado. */
function estadoPago(t: Tarjeta, movimientos: Transaccion[], pagos: Record<string, number>) {
  const hoy = new Date();
  const r = porPagar(t, movimientos, hoy);
  if (!r) return null;
  const { proximo: p } = r;
  const indicado = pagos[clavePago(t.Id, p.vence)];
  const pagado = indicado ?? p.pagado;
  const falta = Math.max(0, Math.round((p.total - pagado) * 100) / 100);
  const listo = !falta && (indicado != null || p.total > 0);
  const faltan = Math.round((p.vence.getTime() - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime()) / 86_400_000);
  return { ...r, t, pagado, falta, listo, faltan, /** El periodo cerro sin consumos registrados */ sinDatos: !p.abierto && p.consumos === 0 && !listo };
}
type EstadoDePago = NonNullable<ReturnType<typeof estadoPago>>;

/** El proximo pago de cada tarjeta de credito, primero el que vence antes. null mientras cargan los movimientos. */
export function usePagos(tarjetas: Tarjeta[]) {
  const { data: movimientos } = useTransacciones();
  const pagos = useUI((s) => s.pagosTarjeta);
  if (!movimientos) return null;
  return tarjetas.map((t) => estadoPago(t, conBilleteras(t.Id, tarjetas, movimientos), pagos)).filter((e) => e !== null).sort((a, b) => a.faltan - b.faltan);
}

function Plazo({ e: { listo, faltan } }: { e: EstadoDePago }) {
  if (listo) return <Estado tono="bien"><CircleCheck aria-hidden="true" /> Pagada</Estado>;
  return <Estado tono={faltan <= 3 ? "mal" : "neutro"}>{faltan === 0 ? "Vence hoy" : faltan === 1 ? "Vence mañana" : `Faltan ${faltan} días`}</Estado>;
}
const cifra = (e: EstadoDePago) => (!e.falta && e.sinDatos ? "Por confirmar" : formatMoney(e.falta));

/** Inicio: cuanto dejar separado y para que tarjeta. Cada una abre su detalle en el Wallet. */
export function ProximosPagos({ tarjetas }: { tarjetas: Tarjeta[] }) {
  const lista = usePagos(tarjetas);
  if (!lista?.length) return null;
  return (
    <section aria-labelledby="proximos-pagos" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="proximos-pagos" className="text-sm font-semibold">Próximos pagos</h2>
          <p className="t-nota text-muted-foreground">Deje separado este monto para sus tarjetas</p>
        </div>
        <p className="t-titulo tabular-nums">{formatMoney(lista.reduce((s, e) => s + e.falta, 0))}</p>
      </div>
      <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {lista.map((e) => (
          <li key={e.t.Id}>
            <Link to={`/tarjetas?tarjeta=${e.t.Id}`} className="flex h-full items-center gap-3 rounded-xl border border-border p-3 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
              <MiniTarjeta t={e.t} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{nombreTarjeta(e.t)}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{cifra(e)}</span>
                </span>
                <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>Hasta el {dia(e.proximo.vence)}{e.cuotas.length > 0 && ` · ${e.cuotas.length} compra${e.cuotas.length === 1 ? "" : "s"} en cuotas`}</span>
                  <Plazo e={e} />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PagoTarjeta({ t, tarjetas }: { t: Tarjeta; tarjetas: Tarjeta[] }) {
  const lista = usePagos(tarjetas);
  const setPago = useUI((s) => s.setPagoTarjeta);
  const [abierto, setAbierto] = useState(false);
  const [monto, setMonto] = useState("");
  const id = useId();
  if (!lista || t.Tipo !== "C") return null;

  const e = lista.find((x) => x.t.Id === t.Id);
  if (!e) return (
    <Card role="region" aria-label="Por pagar" className="p-5">
      <p className="text-sm text-muted-foreground">Complete su día de corte y de pago con Editar para saber cuánto debe y recibir avisos.</p>
    </Card>
  );
  const { proximo: p, siguiente, pagado, falta, listo, sinDatos } = e;
  const porCargar = p.cuotas.reduce((s, c) => s + c.Monto, 0);
  const debe = lista.map((x) => x.falta).filter((v) => v > 0);

  function guardar(ev: FormEvent) {
    ev.preventDefault();
    const valor = Math.round(Number(monto) * 100) / 100;
    if (monto === "" || !(valor >= 0)) return void toast.error("Escriba cuánto pagó");
    setPago(clavePago(t.Id, p.vence), valor);
    setAbierto(false);
    toast.success("Pago anotado", { description: `${nombreTarjeta(t)} · ${formatMoney(valor)}. No se resta otra vez de sus gastos.` });
  }

  return (
    <Card role="region" aria-label="Por pagar" className="grid grid-cols-1 gap-x-10 gap-y-5 p-5 xl:p-6 2xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-base">Pague hasta el <strong className="font-semibold">{dia(p.vence)}</strong></p>
          <Plazo e={e} />
        </div>
        <p className={`text-4xl font-semibold tracking-tight tabular-nums ${listo ? "text-positivo" : ""}`}>{cifra(e)}</p>
        {sinDatos && <p className="text-sm font-medium">Falta importar el estado que cerró el {dia(p.cierre)} para saber el monto real.</p>}
        {abierto ? (
          <form onSubmit={guardar} className="flex flex-col gap-2">
            <Label htmlFor={id}>¿Cuánto pagó en total?</Label>
            <div className="relative">
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-muted-foreground">S/</span>
              <Input id={id} autoFocus type="number" inputMode="decimal" min="0" step="0.01" value={monto} onChange={(ev) => setMonto(ev.target.value)} className="h-11 bg-card pl-9 text-right font-semibold tabular-nums" />
            </div>
            <div className="flex gap-3">
              <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => setAbierto(false)}>Cancelar</Button>
              <Button type="submit" className="h-11 flex-1">Guardar</Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" className="mt-1 h-11 w-full" onClick={() => { setMonto((pagado || p.total).toFixed(2)); setAbierto(true); }}>
            <CircleCheck /> {pagado || listo ? "Cambiar lo pagado" : "Ya pagué"}
          </Button>
        )}
        {!listo && <p className="flex gap-1.5 text-xs text-muted-foreground"><BellRing className="mt-0.5 size-3 shrink-0" aria-hidden="true" /> Le avisaremos 7 y 3 días antes, y el mismo día.</p>}
      </div>
      <dl className="flex min-w-0 flex-col divide-y divide-border border-t border-border text-sm tabular-nums 2xl:border-t-0 2xl:border-l 2xl:pl-10 *:flex *:items-baseline *:justify-between *:gap-4 *:py-2.5 [&_dd]:shrink-0 [&_dd]:font-semibold [&_dt]:text-muted-foreground">
        <div><dt>Consumos del {dia(p.desde)} al {dia(p.cierre)}{p.abierto && ", aún abierto"}</dt><dd>{formatMoney(p.consumos)}</dd></div>
        {porCargar > 0 && <div><dt>Cuotas que faltan cargar</dt><dd>{formatMoney(porCargar)}</dd></div>}
        {pagado > 0 && <div><dt>Ya pagó</dt><dd className="text-positivo">-{formatMoney(pagado)}</dd></div>}
        {siguiente && siguiente.total > 0 && <div><dt>Va para el pago del {dia(siguiente.vence)}</dt><dd>{formatMoney(siguiente.total)}</dd></div>}
        {debe.length > 1 && <div><dt>Debe entre todas sus tarjetas</dt><dd>{formatMoney(debe.reduce((s, v) => s + v, 0))}</dd></div>}
      </dl>
    </Card>
  );
}

/** Una barra por mes, con su monto en soles enteros; el exacto sale al pasar el mouse. */
export function BarrasMes({ meses, resaltado }: { meses: { mes: Date; total: number }[]; /** Indice del mes que se paga o corre ahora */ resaltado: number }) {
  const mayor = Math.max(...meses.map((m) => m.total), 1);
  return (
    <ol className="flex min-h-36 flex-1 gap-2 sm:gap-3">
      {meses.map(({ mes, total }, i) => (
        <li key={mes.getTime()} title={formatMoney(total)} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-xs tabular-nums">
          <div className="flex w-full flex-1 flex-col items-center justify-end gap-1">
            <span className={i === resaltado ? "font-semibold" : "text-muted-foreground"}>{Math.round(total).toLocaleString("es-PE")}</span>
            <div className="relative min-h-0 w-full max-w-14" style={{ height: `${(Math.max(0, total) / mayor) * 80}%` }}>
              <motion.div initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.35, delay: i * 0.04 }} className={`absolute inset-0 origin-bottom rounded-t-md ${i === resaltado ? "bg-(--tarjeta)" : "bg-(--tarjeta)/35"}`} />
            </div>
          </div>
          <span className={`w-full border-t border-border pt-1.5 text-center ${i === resaltado ? "font-semibold" : "text-muted-foreground"}`}>{mes.toLocaleDateString("es-PE", { month: "short" }).replace(".", "")}</span>
        </li>
      ))}
    </ol>
  );
}

const RADIO = 23;
function Anillo({ n, de }: { n: number; de: number }) {
  return (
    <span aria-hidden="true" className="relative grid size-14 shrink-0 place-items-center">
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="5">
        <circle cx="28" cy="28" r={RADIO} className="stroke-foreground/10" />
        <motion.circle cx="28" cy="28" r={RADIO} strokeLinecap="round" className="stroke-(--tarjeta)" initial={{ pathLength: 0 }} animate={{ pathLength: n / de }} transition={{ duration: 0.5 }} />
      </svg>
      <span className="text-xs font-semibold tabular-nums">{n}/{de}</span>
    </span>
  );
}

const MESES = 7;
/** Solo aparece si la tarjeta tiene compras en cuotas vigentes. `vence` es el proximo pago. */
export function Cuotas({ lista, vence }: { lista: CuotaTarjeta[]; vence: Date }) {
  const enPago = (k: number) => lista.reduce((s, c) => s + (k <= c.quedan ? c.Monto : 0), 0);
  const cuantos = Math.min(MESES, Math.max(...lista.map((c) => c.quedan)) + 1);
  const meses = Array.from({ length: cuantos }, (_, k) => ({ mes: new Date(vence.getFullYear(), vence.getMonth() + k, 1), total: enPago(k) }));
  const resta = lista.reduce((s, c) => s + c.resta, 0);
  return (
    <Card role="region" aria-label="Compras en cuotas" className="min-w-0 gap-4 p-5 xl:p-6">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-base font-semibold">Compras en cuotas</span>
        <span className="text-sm text-muted-foreground tabular-nums">{formatMoney(enPago(0))} en este pago</span>
      </p>
      <ul className="divide-y divide-border">
        {lista.map((c) => (
          <li key={`${c.nombre}|${c.de}|${c.Monto}`} className="flex items-center gap-4 py-3 first:pt-0">
            <Anillo n={c.n} de={c.de} />
            <div className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">
              <p className="flex items-baseline justify-between gap-3 text-sm text-foreground">
                <span className="min-w-0 truncate font-medium" title={c.nombre}>{c.nombre}</span>
                <span className="shrink-0 font-semibold">{formatMoney(c.Monto)}</span>
              </p>
              <p className="mt-0.5">Cuota {c.n} de {c.de}{c.quedan === 0 && <span className="font-medium text-foreground"> · Es la última</span>}</p>
              {c.quedan > 0 && <p>{c.quedan === 1 ? "Queda 1 más" : `Quedan ${c.quedan} más`}: {formatMoney(c.resta)}, hasta {c.termina.toLocaleDateString("es-PE", { month: "short", year: "numeric" })}</p>}
            </div>
          </li>
        ))}
      </ul>
      {meses.length > 1 && (
        <section aria-label="Cuotas de los próximos meses" className="flex flex-1 flex-col gap-3 border-t border-border pt-4">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="font-medium">Cuotas que vienen (S/)</span>
            <span className="text-xs text-muted-foreground tabular-nums">Después de este pago: {formatMoney(resta)}</span>
          </p>
          <BarrasMes meses={meses} resaltado={0} />
          <p className="text-xs text-muted-foreground">Calculado con las cuotas de su estado de cuenta. No incluye compras nuevas.</p>
        </section>
      )}
    </Card>
  );
}
