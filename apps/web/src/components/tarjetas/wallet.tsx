import { useState, type CSSProperties } from "react";
import { claveMes, clavePago, consumidoSegunEstado, consumoTarjeta, deudaDelMes, entra, esPagoTarjeta, conBilleteras, gastoDelMes, parseDate, proximoDia } from "@cf/shared";
import { CircleCheck, FileUp, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { Link } from "react-router";
import { proximaFecha } from "@/lib/periodo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useEnviosPropios, useMovimientosDe, useTarjetas, useTransacciones } from "@/lib/data";
import { formatDate, formatHora, formatMoney } from "@/lib/format";
import { IconoCategoria } from "@/components/icono-categoria";
import { BarrasMes, Cuotas, PagoTarjeta, usePagos } from "@/components/tarjetas/por-pagar";
import { SaldoBilletera } from "@/components/tarjetas/billetera";
import { HistorialTarjeta } from "@/components/tarjetas/cambio";
import { CaraTarjeta, fondoTarjeta } from "@/components/tarjetas/cara";
import { aliasSinBanco, colorTarjeta, disenoTarjeta } from "@/lib/bancos";
import type { Categoria, Tarjeta } from "@/lib/types";
import { nombreTarjeta, TIPOS } from "@/lib/bancos";
import { toast } from "sonner";
import { INTERNOS, useInternos, useMovimientosInternos, usePagosDeTarjeta, usePagosHechos } from "@/lib/conciliacion";
import { dibujoDe, type Dibujo } from "@/lib/categorias";
import { useUI } from "@/lib/ui-store";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/* Tarjetas apiladas estilo Apple Pay, con el diseño de cada producto (lib/tarjetas-catalogo). Sin logos ni numeros completos. */

function importe(t: Tarjeta, valor: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: t.Moneda }).format(valor);
}

const dia = (f: Date) => f.toLocaleDateString("es-PE", { day: "numeric", month: "short" });
/** "20 de enero" */
const diaMes = (f: Date) => f.toLocaleDateString("es-PE", { day: "numeric", month: "long" }).toLowerCase();

/**
 * Cuanto de la linea esta ocupado: el pago de ahora, el del mes que sigue y las cuotas que faltan.
 * El total sale del ultimo estado de cuenta (su linea utilizada, menos lo pagado y mas lo nuevo) o, sin el, de lo registrado.
 * `lista`: con el detalle de cada parte.
 */
function LineaUsada({ t, pago: { falta, adelanto, adelantada, listo, sinDatos, proximo, siguiente, luego, tarde }, lista }: { t: Tarjeta; pago: Pago; lista?: boolean }) {
  const data = useMovimientosDe(t.Id);
  const estado = useUI((s) => s.lineaEstado[t.Id]);
  const pagos = usePagosHechos();
  const segunBanco = estado ? consumidoSegunEstado({ ...t, DiaCorte: t.DiaCorte ?? null, DiaPago: t.DiaPago ?? null }, data, estado, (vence) => pagos[clavePago(t.Id, vence)], new Date()) : null;
  const registrado = Math.round((falta + luego.siguiente + luego.despues - adelanto) * 100) / 100;
  const usada = segunBanco == null ? registrado : Math.round((segunBanco + tarde) * 100) / 100; // lo que ese estado aun no cobraba tambien ocupa la linea
  const sinRegistrar = Math.round((usada - registrado) * 100) / 100;
  const linea = t.LineaCredito;
  const libre = linea == null ? null : Math.round((linea - usada) * 100) / 100;
  const pct = linea ? (usada / linea) * 100 : null;
  const { vence } = proximo;
  const venceDespues = siguiente?.vence ?? proximoDia(t.DiaPago!, new Date(vence.getFullYear(), vence.getMonth(), vence.getDate() + 1));
  const abierto = proximo.abierto ? proximo : siguiente;
  const crece = abierto && `Puede subir hasta el ${diaMes(abierto.cierre)}`;
  return (
    <section aria-label="Línea de la tarjeta" className="flex flex-col gap-2">
      <dl className="flex justify-between gap-3 tabular-nums [&_dd]:text-lg [&_dd]:font-semibold [&_dd]:whitespace-nowrap [&_dt]:text-sm [&_dt]:text-muted-foreground">
        <div><dt>Debe en total</dt><dd>{formatMoney(usada)}</dd></div>
        {libre != null && <div className="text-right"><dt>{libre < 0 ? "Se pasó por" : "Le queda para usar"}</dt><dd className={libre < 0 ? "text-destructive" : ""}>{formatMoney(Math.abs(libre))}</dd></div>}
      </dl>
      {pct != null && linea != null && (
        <>
          <Progress value={Math.min(pct, 100)} aria-label="Línea usada" className={`h-2 bg-border ${pct > 100 ? "mes-pasado" : ""}`} />
          <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular-nums"><span>Línea de crédito: {formatMoney(linea)}</span><span>{pct > 0 && pct < 1 ? "<1" : Math.round(pct)} %</span></p>
        </>
      )}
      {lista && (
        <dl className="mt-2 flex flex-col divide-y divide-border border-t border-border text-sm tabular-nums *:flex *:items-baseline *:justify-between *:gap-3 *:py-3 [&_dd]:shrink-0 [&_dd]:font-semibold [&_dt]:text-muted-foreground">
          <div>
            <dt>Pago del {diaMes(vence)}{proximo.abierto && <span className="block text-xs">{crece}</span>}</dt>
            <dd>{listo ? <span className="inline-flex items-center gap-1 text-positivo"><CircleCheck className="size-4" aria-hidden="true" /> Pagado</span> : sinDatos && !falta ? "Por confirmar" : formatMoney(falta)}</dd>
          </div>
          {(siguiente || luego.siguiente > 0) && (
            <div>
              <dt>Pago del {diaMes(venceDespues)}{!proximo.abierto && crece && <span className="block text-xs">{crece}</span>}</dt>
              <dd>{formatMoney(luego.siguiente)}</dd>
            </div>
          )}
          {luego.despues > 0 && <div><dt>Desde {nombreMes(new Date(venceDespues.getFullYear(), venceDespues.getMonth() + 1, 1))}, en cuotas</dt><dd>{formatMoney(luego.despues)}</dd></div>}
          {adelanto >= 1 && <div><dt>Adelantó a {adelantada?.nombre ?? "sus cuotas"}<span className="block text-xs">Su próximo estado dirá cómo queda la cuota</span></dt><dd className="text-positivo">-{formatMoney(adelanto)}</dd></div>}
          {/* Menos de un sol es solo el redondeo de las cuotas */}
          {sinRegistrar >= 1 && <div><dt>Otros, según su banco</dt><dd>{formatMoney(sinRegistrar)}</dd></div>}
          {libre != null && falta > 0 && <div><dt>Le quedará cuando pague</dt><dd>{formatMoney(libre + falta)}</dd></div>}
        </dl>
      )}
      {segunBanco != null && <p className="text-xs text-muted-foreground">Según su estado de cuenta del {dia(parseDate(estado.hasta))}</p>}
    </section>
  );
}

/** Lo pagado con la tarjeta segun los gastos registrados; no es el saldo del banco. */
function Consumo({ t }: { t: Tarjeta }) {
  const data = useMovimientosDe(t.Id);
  const { total, desde, anterior } = consumoTarjeta(t, data, new Date());
  // Los gastos se registran en soles: con una linea en dolares no hay porcentaje
  const pct = t.Tipo === "C" && t.Moneda === "PEN" && t.LineaCredito ? (total / t.LineaCredito) * 100 : null;
  return (
    <section aria-label={t.Tipo === "B" ? "Consumo de la billetera" : "Consumo de la tarjeta"} className="flex flex-col gap-2">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">Usado {t.DiaCorte ? `desde el ${dia(desde)}` : "este mes"}</span>
        <strong className="shrink-0 text-lg font-semibold whitespace-nowrap tabular-nums">{formatMoney(total)}</strong>
      </p>
      {pct != null && (
        <>
          <Progress value={Math.min(pct, 100)} aria-label="Línea usada" className={`h-2 bg-border ${pct > 100 ? "mes-pasado" : ""}`} />
          <p className="text-xs text-muted-foreground tabular-nums">{pct > 0 && pct < 1 ? "Menos de 1" : Math.round(pct)} % de su línea, según los gastos que registró</p>
        </>
      )}
      {anterior.total > 0 && !t.DiaPago && (
        <p className="mt-1 flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Periodo anterior ({dia(anterior.desde)} al {dia(anterior.hasta)})</span>
          <span className="shrink-0 font-semibold tabular-nums">{formatMoney(anterior.total)}</span>
        </p>
      )}
    </section>
  );
}

/** Fondo del panel con el color de la tarjeta elegida; se desvanece antes de los datos. El padre debe ser `relative isolate`. */
function Fondo({ t }: { t: Tarjeta }) {
  return (
    <motion.div key={t.Id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} aria-hidden="true"
      className="absolute inset-x-0 top-0 -z-10 h-80 mask-b-from-20%"
      style={{ background: `color-mix(in srgb, ${colorTarjeta(t)} 60%, var(--secondary))` }}
    >
      <svg viewBox="0 0 800 320" preserveAspectRatio="xMidYMid slice" className="size-full" fill="none" stroke="white" strokeOpacity="0.16" strokeWidth="1.5">
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M-20 ${40 + i * 22} C 180 ${-60 + i * 30}, 420 ${230 + i * 10}, 820 ${10 + i * 26}`} />
        ))}
      </svg>
    </motion.div>
  );
}

function elegida(tarjetas: Tarjeta[], id: number | null, predeterminada: number | null) {
  return tarjetas.find((t) => t.Id === id) ?? tarjetas.find((t) => t.Id === predeterminada) ?? tarjetas[tarjetas.length - 1];
}

function Pila({ tarjetas, actual, onElegir }: { tarjetas: Tarjeta[]; actual: Tarjeta; onElegir: (id: number) => void }) {
  const pila = [...tarjetas.filter((t) => t.Id !== actual.Id), actual]; // la elegida pasa al frente
  return (
    <div>
      {pila.map((t, i) => {
        return (
        <motion.button
          layout
          transition={{ duration: 0.2 }}
          key={t.Id}
          type="button"
          aria-pressed={t.Id === actual.Id}
          onClick={() => onElegir(t.Id)}
          style={{
            background: fondoTarjeta(t),
            // La sombra de arriba separa dos tarjetas del mismo color
            boxShadow: `0 -2px 8px rgb(0 0 0 / 0.22), 0 10px 24px -10px ${colorTarjeta(t)}`,
            // Deja a la vista el encabezado de la tarjeta de atras
            marginTop: i > 0 ? "calc(-63.05% + 52px)" : undefined,
          }}
          className="relative block aspect-[1.586] w-full overflow-hidden rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <CaraTarjeta t={t} />
        </motion.button>
        );
      })}
    </div>
  );
}

/** `lista`: un dato por fila, para el detalle; si no, los tres en linea. */
function Datos({ t: actual, lista, sinLinea }: { t: Tarjeta; lista?: boolean; /** Ya se ve arriba */ sinLinea?: boolean }) {
  return (
    <dl className={`border-t border-border ${lista ? "divide-y divide-border text-sm *:flex *:justify-between *:gap-3 *:py-3" : "flex flex-wrap justify-between gap-3 pt-4 text-xs"}`}>
      {actual.Tipo === "C" ? (
        <>
          {!sinLinea && (
            <div>
              <dt className="text-muted-foreground">Línea</dt>
              <dd className="font-semibold whitespace-nowrap tabular-nums">{actual.LineaCredito == null ? "—" : importe(actual, actual.LineaCredito)}</dd>
            </div>
          )}
          <div>
            <dt className="text-muted-foreground">Próximo corte</dt>
            <dd className="font-semibold whitespace-nowrap">{actual.DiaCorte ? proximaFecha(actual.DiaCorte) : "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Próximo pago</dt>
            <dd className="font-semibold whitespace-nowrap">{actual.DiaPago ? proximaFecha(actual.DiaPago) : "—"}</dd>
          </div>
        </>
      ) : (
        <div className="text-muted-foreground">{actual.Tipo !== "B" ? "Débito: sin fechas de corte ni de pago." : actual.VinculadaId ? "Se descuenta de otra de sus tarjetas." : "Se descuenta de su propio saldo."}</div>
      )}
    </dl>
  );
}

/** Resumen para Inicio: la pila y lo usado de la elegida. */
export function Wallet({ tarjetas }: { tarjetas: Tarjeta[] }) {
  const [id, setId] = useState<number | null>(null);
  const pagos = usePagos(tarjetas);
  const actual = elegida(tarjetas, id, useUI((s) => s.tarjetaPredeterminada));
  if (!actual) return null;
  return (
    <div className="mx-auto w-full max-w-sm">
      <Pila tarjetas={tarjetas} actual={actual} onElegir={setId} />
      <div className="mt-4 flex flex-col gap-4">
        <p className="text-sm font-medium">{tipo(actual)}</p>
        <Uso t={actual} pago={pagos?.find((e) => e.t.Id === actual.Id)} />
        <Datos t={actual} />
      </div>
    </div>
  );
}

const tipo = (t: Tarjeta) => `${TIPOS[t.Tipo]} · ${t.Moneda === "PEN" ? "Soles" : "Dólares"}`;

/** En que se fue el mes en una cuenta de debito: por Yape, por Plin u otra billetera, y el resto. Lo recibido, los pagos de tarjeta y el Wardadito van aparte: no se suman. */
function useDetalleMes(t: Tarjeta, mes: string) {
  const data = useMovimientosDe(t.Id);
  const { data: tarjetas } = useTarjetas();
  const { data: originales } = useTransacciones();
  const internos = useInternos()[t.Id];
  if (t.Tipo !== "D") return [];
  const billetera = new Map(tarjetas?.filter((b) => b.VinculadaId === t.Id).map((b) => [b.Id, b.Banco]));
  const medio = new Map(originales?.map((m) => [m.Id, billetera.get(m.TarjetaId ?? 0)]));
  const grupos = new Map<string, number>();
  let recibido = 0;
  const apartado = { tarjeta: 0, saca: 0, guarda: 0 };
  for (const m of internos ?? []) if (m.Fecha.startsWith(mes)) apartado[m.tipo] += m.Monto;
  for (const m of data) {
    if (m.TarjetaId !== t.Id || claveMes(parseDate(m.Fecha)) !== mes || esPagoTarjeta(m.Descripcion)) continue;
    if (m.categoria?.Tipo === "I") { recibido += m.Monto; continue; }
    const texto = m.Descripcion ?? "";
    const nombre = medio.get(m.Id) ?? (/\bYAPE\b/i.test(texto) ? "Yape" : /\bPLIN\b/i.test(texto) ? "Plin" : "");
    grupos.set(nombre, (grupos.get(nombre) ?? 0) + m.Monto);
  }
  const filas = [...grupos].filter(([n]) => n).sort((a, b) => b[1] - a[1]).map(([n, monto]) => [`Con ${n}`, monto] as const);
  return [...filas, [filas.length ? "Otras compras y pagos" : "Compras y pagos", grupos.get("") ?? 0] as const, ["Recibido en el mes", recibido] as const,
    ["Pagó a sus tarjetas", apartado.tarjeta] as const, ["Sacó del Wardadito", apartado.saca] as const, ["Guardó en el Wardadito", apartado.guarda] as const].filter(([, monto]) => monto);
}

/** Lo consumido en el mes que se toco en el grafico. El disponible de entonces no se sabe: depende de los pagos de esas fechas. */
function ConsumoMes({ t, mes }: { t: Tarjeta; mes: string }) {
  const { total, compras, cuotas } = gastoDelMes(t.Id, useMovimientosDe(t.Id), mes, new Date());
  const enCuotas = cuotas.reduce((s, c) => s + c.Monto, 0);
  const detalle = useDetalleMes(t, mes);
  const filas = detalle.length ? detalle : enCuotas > 0 ? ([["Compras del mes", compras], ["Cuotas", enCuotas]] as const).filter(([, monto]) => monto) : [];
  const pct = t.Tipo === "C" && t.Moneda === "PEN" && t.LineaCredito ? (total / t.LineaCredito) * 100 : null;
  return (
    <section aria-label={t.Tipo === "B" ? "Consumo de la billetera" : t.Tipo === "C" ? "Línea de la tarjeta" : "Consumo de la tarjeta"} className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">Consumido en {nombreMes(parseDate(`${mes}-01`))}</p>
      <p className="-mt-2 text-lg font-semibold tabular-nums">{formatMoney(total)}</p>
      {pct != null && (
        <>
          <Progress value={Math.min(Math.max(pct, 0), 100)} aria-label="Parte de su línea" className="h-2 bg-border" />
          <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular-nums"><span>Línea de crédito: {formatMoney(t.LineaCredito!)}</span><span>{pct > 0 && pct < 1 ? "<1" : Math.round(pct)} %</span></p>
        </>
      )}
      {filas.length > 0 && (
        <dl className="mt-1 flex flex-col gap-2 text-sm tabular-nums *:flex *:justify-between *:gap-3 [&_dd]:shrink-0 [&_dd]:font-semibold [&_dt]:text-muted-foreground">
          {filas.map(([nombre, monto]) => <div key={nombre}><dt>{nombre}</dt><dd>{formatMoney(monto)}</dd></div>)}
        </dl>
      )}
      {t.Tipo === "C" && <DeudaMes t={t} mes={mes} />}
    </section>
  );
}

/** Lo que se debia al cerrar ese mes y con que se pago: cada pago, y cuanto de el salio del Wardadito. */
function DeudaMes({ t, mes }: { t: Tarjeta; mes: string }) {
  const estado = useUI((s) => s.estadosTarjeta[t.Id]);
  const d = deudaDelMes(t, mes, estado, usePagosDeTarjeta(t.Id), useMovimientosDe(t.Id), new Date());
  if (!d || (!d.debia && !d.pagos.length)) return null;
  return (
    <>
    <dl aria-label="Deuda y pagos del mes" className="mt-1 flex flex-col gap-2 border-t border-border pt-3 text-sm tabular-nums *:flex *:justify-between *:gap-3 [&_dd]:shrink-0 [&_dd]:font-semibold [&_dt]:text-muted-foreground">
      {!d.incompleto && <div><dt>{d.delBanco ? "Debía" : "Debía, según lo registrado,"} al {dia(parseDate(d.hasta))}</dt><dd>{formatMoney(d.debia)}</dd></div>}
      {d.pagos.map((p, i) => (
        <div key={i}>
          <dt>Pagó el {dia(parseDate(p.Fecha))}{p.wardadito > 0 && <span className="block text-xs">{p.wardadito < p.Monto ? `${formatMoney(p.wardadito)} de su Wardadito` : "De su Wardadito"}</span>}</dt>
          <dd className="text-positivo">-{formatMoney(p.Monto)}</dd>
        </div>
      ))}
      {d.pagos.length > 0 && !d.incompleto && <div className="border-t border-border pt-2"><dt>{d.falta > 0 ? "Faltó pagar" : d.falta < 0 ? "Pagó de más" : "Quedó pagado"}</dt><dd>{formatMoney(Math.abs(d.falta))}</dd></div>}
    </dl>
    {d.incompleto && <p className="mt-1 rounded-lg border border-border p-3 text-sm">Falta importar el estado de cuenta de {nombreMes(parseDate(`${mes}-01`))}. Con él sabrá cuánto debía y qué compró.</p>}
    </>
  );
}

type Pago = NonNullable<ReturnType<typeof usePagos>>[number];
/** La linea se compara en soles, como los gastos. Sin fechas de corte y pago, solo se sabe lo consumido. */
function Uso({ t, pago, lista, mes }: { t: Tarjeta; pago?: Pago; lista?: boolean; mes?: string | null }) {
  if (mes) return <ConsumoMes t={t} mes={mes} />;
  return pago && t.Moneda === "PEN" ? <LineaUsada t={t} pago={pago} lista={lista} /> : <Consumo t={t} />;
}

type Props = {
  tarjetas: Tarjeta[];
  /** Tarjeta que se abre al llegar desde un aviso o desde Inicio */
  inicial?: number | null;
  onGasto: (t: Tarjeta) => void;
  onImportar: (t: Tarjeta) => void;
  onEdit: (t: Tarjeta) => void;
  onDelete: (t: Tarjeta) => void;
  onCambiar: (t: Tarjeta) => void;
};

const nombreMes = (f: Date) => f.toLocaleDateString("es-PE", { month: "long" }).toLowerCase();
const MESES_GASTO = 8;
/** Cuanto se gasto con ella cada mes, del 1 al ultimo dia. Empieza en la primera compra: una tarjeta nueva, o entregada a mitad de mes, no muestra meses vacios antes. */
function GastoPorMes({ t, elegido, onElegir }: { t: Tarjeta; /** "2026-07" */ elegido: string | null; onElegir: (mes: string | null) => void }) {
  const data = useMovimientosDe(t.Id);
  const hoy = new Date();
  const todos = Array.from({ length: MESES_GASTO }, (_, i) => {
    const mes = new Date(hoy.getFullYear(), hoy.getMonth() - MESES_GASTO + 1 + i, 1);
    const { total, porCargar } = gastoDelMes(t.Id, data, claveMes(mes), hoy);
    return { mes, total, detalle: porCargar > 0 ? `${formatMoney(total)}, incluye ${formatMoney(porCargar)} en cuotas por cargar` : undefined };
  });
  const primero = todos.findIndex((m) => m.total);
  if (primero < 0) return null;
  const meses = todos.slice(primero);
  const desde = data.filter((m) => m.TarjetaId === t.Id && m.categoria?.Tipo === "G" && !esPagoTarjeta(m.Descripcion)).reduce((min, m) => { const f = parseDate(m.Fecha); return f < min ? f : min; }, hoy);
  const total = meses.reduce((s, m) => s + m.total, 0);
  const indice = meses.findIndex((m) => claveMes(m.mes) === elegido);
  const visto = meses[indice];
  return (
    <Card role="region" aria-label="Gasto por mes" className="min-w-0 gap-4 p-5 xl:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-base font-semibold">Gasto por mes (S/)</h3>
        <span className="text-sm text-muted-foreground tabular-nums">{visto ? `${formatMoney(visto.total)} en ${nombreMes(visto.mes)}` : <>{formatMoney(total)} {desde < todos[0].mes ? `en ${MESES_GASTO} meses` : `desde el ${dia(desde)}`}</>}</span>
      </div>
      <BarrasMes meses={meses} resaltado={meses.length - 1} elegido={indice < 0 ? null : indice} onElegir={(i) => onElegir(i == null ? null : claveMes(meses[i].mes))} />
    </Card>
  );
}

const ULTIMOS = 7;
type FilaMovimiento = { clave: string; fecha: string; hora?: string | null; titulo: string; detalle: string; monto: number; entra: boolean; categoria?: Categoria; dibujo?: Dibujo;
  /** Pago que no se sabe a que tarjeta fue: la persona la elige */ elegir?: { valor?: number; alElegir: (id: number) => void } };

/** Pagos de tarjeta y Wardadito de la cuenta. */
function useFilasInternas(t: Tarjeta): FilaMovimiento[] {
  const suyos = useMovimientosInternos().filter((m) => m.cuentaId === t.Id);
  const guardados = useUI((s) => s.internos[t.Id]);
  const setInternos = useUI((s) => s.setInternos);
  return suyos.map(({ indice, porElegir, tarjetaId, ...m }) => ({
    ...m, entra: false,
    elegir: porElegir ? { valor: tarjetaId, alElegir: (id) => setInternos(t.Id, (guardados ?? []).map((x, j) => (j === indice ? { ...x, tarjetaId: id } : x))) } : undefined,
  }));
}

/** Lo ultimo de la tarjeta, o todo lo del mes que se toco en el grafico. */
function Movimientos({ t, mes, cuantos = ULTIMOS }: { t: Tarjeta; mes: string | null; cuantos?: number }) {
  const data = useMovimientosDe(t.Id);
  const internas = useFilasInternas(t);
  const { data: tarjetas } = useTarjetas();
  const propios = conBilleteras(t.Id, tarjetas ?? [], useEnviosPropios() ?? []).filter((m) => m.TarjetaId === t.Id);
  const gastos = data.filter((m) => m.TarjetaId === t.Id && (!mes || (claveMes(parseDate(m.Fecha)) === mes && !esPagoTarjeta(m.Descripcion))));
  const lista = [
    ...[...internas, ...propios.map((m): FilaMovimiento => ({ clave: String(m.Id), fecha: m.Fecha.slice(0, 10), hora: m.Hora, monto: m.Monto, entra: false, categoria: INTERNOS.propio.categoria, titulo: m.Descripcion ?? INTERNOS.propio.titulo, detalle: INTERNOS.propio.titulo }))].filter((f) => !mes || f.fecha.startsWith(mes)),
    ...gastos.map((m): FilaMovimiento => ({ clave: String(m.Id), fecha: m.Fecha.slice(0, 10), hora: m.Hora, monto: Math.abs(m.Monto), entra: entra(m), categoria: m.categoria, dibujo: dibujoDe(m, tarjetas),
      titulo: m.Descripcion || m.categoria?.Nombre || "Sin descripción", detalle: [m.Motivo, m.categoria?.Nombre ?? "Sin categoría"].filter(Boolean).join(" · ") })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.hora ?? "").localeCompare(a.hora ?? ""));
  const creditos = tarjetas?.filter((c) => c.Tipo === "C") ?? [];
  return (
    <Card role="region" aria-label={t.Tipo === "B" ? "Movimientos de la billetera" : "Movimientos de la tarjeta"} className="min-w-0 flex-1 gap-3 p-5 xl:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-base font-semibold">{mes ? `Movimientos de ${nombreMes(parseDate(`${mes}-01`))}` : "Últimos movimientos"}</h3>
        {gastos.length > 0 && <Link to="/transacciones" state={mes ? { clave: mes, medio: t.Id } : undefined} className="text-sm font-medium underline-offset-4 hover:underline">{mes ? (gastos.length === 1 ? "Ver en transacciones" : `Ver los ${gastos.length} en transacciones`) : "Ver transacciones"}</Link>}
      </div>
      {lista.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">{mes ? (t.Tipo === "C" ? `Aún no tiene compras de ${nombreMes(parseDate(`${mes}-01`))} en la app. Si las hizo, importe su estado de cuenta.` : "No hay gastos registrados en ese mes.") : `Aún no registra gastos con esta ${t.Tipo === "B" ? "billetera" : "tarjeta"}. Importe su estado de cuenta para traerlos.`}</p>
      ) : (
        <div className={mes ? "relative flex-1 2xl:min-h-80" : "contents"}>
        {/* Un mes puede traer cientos: la lista se desplaza dentro de la tarjeta, sin alargar la pantalla */}
        <ul key={mes} tabIndex={mes ? 0 : undefined} aria-label={mes ? "Todos los movimientos del mes" : undefined} className={mes ? "-mr-3 max-h-112 divide-y divide-border overflow-y-auto rounded-md pr-3 outline-none focus-visible:ring-2 focus-visible:ring-ring 2xl:absolute 2xl:inset-0 2xl:max-h-none" : "flex flex-1 flex-col divide-y divide-border"}>
          {(mes ? lista : lista.slice(0, cuantos)).map((m) => (
            <li key={m.clave} className={`flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 ${mes ? "" : `flex-1 max-2xl:nth-[n+6]:hidden ${m.elegir ? "" : "max-h-20"}`}`}>
              <IconoCategoria categoria={m.categoria} dibujo={m.dibujo} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={m.titulo}>{m.titulo}</p>
                <p className="truncate text-xs text-muted-foreground">{formatDate(m.fecha)}{m.hora && `, ${formatHora(m.hora)}`} · {m.detalle}</p>
              </div>
              <span className={`shrink-0 text-sm font-semibold tabular-nums ${m.entra ? "text-positivo" : ""}`}>{m.entra && "+"}{formatMoney(m.monto)}</span>
              {m.elegir && (
                <Select value={m.elegir.valor ? String(m.elegir.valor) : ""} onValueChange={(v) => m.elegir?.alElegir(Number(v))}>
                  <SelectTrigger aria-label="Tarjeta que pagó" className="h-11 w-full"><SelectValue placeholder="¿Qué tarjeta pagó?" /></SelectTrigger>
                  <SelectContent>{creditos.map((c) => <SelectItem key={c.Id} value={String(c.Id)}>{nombreTarjeta(c)}</SelectItem>)}</SelectContent>
                </Select>
              )}
            </li>
          ))}
        </ul>
        </div>
      )}
    </Card>
  );
}

/** Pantalla del Wallet. Jerarquia: tarjeta elegida, cuanto pagar, de que es la deuda (cuotas y movimientos) y uso de la linea. */
export function WalletDetalle({ tarjetas, inicial = null, onGasto, onImportar, onEdit, onDelete, onCambiar }: Props) {
  const [id, setElegida] = useState(inicial);
  const { tarjetaPredeterminada, setTarjetaPredeterminada } = useUI();
  const [mesTocado, setMesTocado] = useState<{ tarjeta: number; mes: string } | null>(null);
  const pagos = usePagos(tarjetas);
  const actual = elegida(tarjetas, id, tarjetaPredeterminada);
  const movimientos = useMovimientosDe(actual?.Id ?? 0);
  if (!actual) return null;
  const predeterminada = actual.Id === tarjetaPredeterminada;
  const esBilletera = actual.Tipo === "B";
  const pago = pagos?.find((e) => e.t.Id === actual.Id);
  const mes = mesTocado?.tarjeta === actual.Id ? mesTocado.mes : null; // otra tarjeta empieza sin mes elegido
  const delMes = mes ? gastoDelMes(actual.Id, movimientos, mes, new Date()) : null;
  const gasto = <GastoPorMes t={actual} elegido={mes} onElegir={(m) => setMesTocado(m ? { tarjeta: actual.Id, mes: m } : null)} />;

  return (
    <div className="grid grid-cols-1 gap-4 2xl:min-h-[calc(100dvh-8rem)] 2xl:gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] 2xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
      <Card className="relative isolate overflow-hidden bg-secondary p-5">
        <Fondo t={actual} />
        <div className="mx-auto w-full max-w-sm">
          <Pila tarjetas={tarjetas} actual={actual} onElegir={setElegida} />
          <div className="mt-4 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="text-sm font-medium">{tipo(actual)}</p>
            <Button variant={predeterminada ? "default" : "outline"} className="h-11 px-4" title="Sale ya elegida al registrar un gasto"
              onClick={() => {
                setElegida(actual.Id); // al quitarla, sigue al frente
                setTarjetaPredeterminada(predeterminada ? null : actual.Id);
                if (predeterminada) toast.success(`Ya no hay ${esBilletera ? "billetera" : "tarjeta"} predeterminada`);
                else toast.success(`${esBilletera ? "Billetera" : "Tarjeta"} predeterminada guardada`, { description: `${nombreTarjeta(actual)} saldrá ya elegida al registrar un gasto.` });
              }}>
              {predeterminada && <CircleCheck />} {predeterminada ? "Predeterminada" : "Usar como predeterminada"}
            </Button>
          </div>
        </div>
      </Card>

      <motion.div key={actual.Id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} style={{ "--tarjeta-base": colorTarjeta(actual) } as CSSProperties} className="color-tarjeta flex min-w-0 flex-col gap-4 2xl:gap-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {/* Si no caben en una fila, las acciones van al final: primero se lee cuanto pagar */}
        <div className="flex flex-col gap-3 max-2xl:order-last 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <h2 className="min-w-0 truncate text-lg font-semibold max-2xl:hidden">{nombreTarjeta(actual)}{!esBilletera && ` · ${aliasSinBanco(actual.Banco, actual.Alias)}`}</h2>
          <div className="grid grid-cols-1 gap-2 xl:grid-cols-2 2xl:flex">
            <Button className="h-11 px-4 max-[359px]:text-[13px]" onClick={() => onGasto(actual)}><Plus /> Registrar gasto con esta {esBilletera ? "billetera" : "tarjeta"}</Button>
            <Button variant="outline" className="h-11 px-4" onClick={() => onImportar(actual)}><FileUp /> Importar estado de cuenta</Button>
          </div>
        </div>
        {esBilletera ? <SaldoBilletera key={actual.Id} t={actual} tarjetas={tarjetas} onEdit={onEdit} /> : <PagoTarjeta t={actual} tarjetas={tarjetas} />}
        {/* Una al lado de la otra solo si hay ancho para leerlas; la ultima llena el alto que quede */}
        {pago?.cuotas.length ? (
          <>
            {gasto}
            {/* En pantallas angostas las cuotas van antes que los movimientos; a lo ancho, a su derecha */}
            <div className="flex flex-1 flex-col gap-4 2xl:flex-row-reverse 2xl:gap-5 2xl:*:basis-0 2xl:*:first:grow-2 2xl:*:last:grow-3">
              <Cuotas lista={delMes?.cuotas ?? pago.cuotas} mes={mes ? nombreMes(parseDate(`${mes}-01`)) : undefined} pagadas={!mes && pago.listo ? pago.siguiente?.vence : undefined} adelanto={!mes && pago.adelantada ? { a: pago.adelantada, Monto: pago.adelanto } : undefined} />
              <Movimientos t={actual} mes={mes} cuantos={5} />
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col gap-4 2xl:flex-row 2xl:gap-5 2xl:*:flex-1 2xl:*:basis-0">
            {gasto}
            <Movimientos t={actual} mes={mes} />
          </div>
        )}
      </motion.div>

      <Card className="gap-4 p-5 max-2xl:self-start lg:max-2xl:sticky lg:max-2xl:top-4 lg:col-start-1">
        <Uso t={actual} pago={pago} lista mes={mes} />
        {/* Con los pagos a la vista, sus fechas ya van junto a cada monto; en un mes elegido no vienen al caso */}
        {!(actual.Tipo === "C" && (mes || (pago && actual.Moneda === "PEN"))) && <Datos t={actual} lista sinLinea={!!pago && actual.Moneda === "PEN" && actual.LineaCredito != null} />}
        <HistorialTarjeta t={actual} />
        <div className="mt-auto grid grid-cols-2 gap-2">
          {!esBilletera && <Button variant="outline" className="col-span-2 h-11" onClick={() => onCambiar(actual)}><RefreshCw /> Me cambiaron la tarjeta</Button>}
          <Button variant="outline" className="h-11" aria-label={`Editar ${actual.Alias}`} onClick={() => onEdit(actual)}><Pencil /> Editar</Button>
          <Button variant="outline" className="h-11 text-destructive hover:text-destructive" aria-label={`Eliminar ${actual.Alias}`} onClick={() => onDelete(actual)}><Trash2 /> Eliminar</Button>
        </div>
      </Card>
    </div>
  );
}
