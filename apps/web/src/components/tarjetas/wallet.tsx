import { useState, type CSSProperties } from "react";
import { consumoTarjeta, entra, esPagoTarjeta, parseDate } from "@cf/shared";
import { CircleCheck, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { Link } from "react-router";
import { proximaFecha } from "@/lib/periodo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useMovimientosDe } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { IconoCategoria } from "@/components/icono-categoria";
import { BarrasMes, Cuotas, PagoTarjeta, usePagos } from "@/components/tarjetas/por-pagar";
import { SaldoBilletera } from "@/components/tarjetas/billetera";
import { CaraTarjeta, fondoTarjeta } from "@/components/tarjetas/cara";
import { aliasSinBanco, colorTarjeta, disenoTarjeta } from "@/lib/bancos";
import type { Tarjeta } from "@/lib/types";
import { nombreTarjeta, TIPOS } from "@/lib/bancos";
import { toast } from "sonner";
import { useUI } from "@/lib/ui-store";

/* Tarjetas apiladas estilo Apple Pay, con el diseño de cada producto (lib/tarjetas-catalogo). Sin logos ni numeros completos. */

function importe(t: Tarjeta, valor: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: t.Moneda }).format(valor);
}

const dia = (f: Date) => f.toLocaleDateString("es-PE", { day: "numeric", month: "short" });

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
function Datos({ t: actual, lista }: { t: Tarjeta; lista?: boolean }) {
  return (
    <dl className={`border-t border-border ${lista ? "divide-y divide-border text-sm *:flex *:justify-between *:gap-3 *:py-3" : "flex flex-wrap justify-between gap-3 pt-4 text-xs"}`}>
      {actual.Tipo === "C" ? (
        <>
          <div>
            <dt className="text-muted-foreground">Línea</dt>
            <dd className="font-semibold whitespace-nowrap tabular-nums">
              {actual.LineaCredito == null ? "—" : importe(actual, actual.LineaCredito)}
            </dd>
          </div>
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
  const actual = elegida(tarjetas, id, useUI((s) => s.tarjetaPredeterminada));
  if (!actual) return null;
  return (
    <div className="mx-auto w-full max-w-sm">
      <Pila tarjetas={tarjetas} actual={actual} onElegir={setId} />
      <div className="mt-4 flex flex-col gap-4">
        <p className="text-sm font-medium">{tipo(actual)}</p>
        <Consumo t={actual} />
        <Datos t={actual} />
      </div>
    </div>
  );
}

const tipo = (t: Tarjeta) => `${TIPOS[t.Tipo]} · ${t.Moneda === "PEN" ? "Soles" : "Dólares"}`;

type Props = {
  tarjetas: Tarjeta[];
  /** Tarjeta que se abre al llegar desde un aviso o desde Inicio */
  inicial?: number | null;
  onGasto: (t: Tarjeta) => void;
  onImportar: (t: Tarjeta) => void;
  onEdit: (t: Tarjeta) => void;
  onDelete: (t: Tarjeta) => void;
};

/** Para las tarjetas sin cuotas: cuanto se gasto con ella en los ultimos seis meses. */
function GastoPorMes({ t }: { t: Tarjeta }) {
  const data = useMovimientosDe(t.Id);
  const hoy = new Date();
  const meses = Array.from({ length: 6 }, (_, i) => ({ mes: new Date(hoy.getFullYear(), hoy.getMonth() - 5 + i, 1), total: 0 }));
  for (const m of data) {
    if (m.TarjetaId !== t.Id || m.categoria?.Tipo !== "G" || esPagoTarjeta(m.Descripcion)) continue;
    const f = parseDate(m.Fecha);
    const mes = meses.find((x) => x.mes.getFullYear() === f.getFullYear() && x.mes.getMonth() === f.getMonth());
    if (mes) mes.total += m.Monto;
  }
  if (meses.every((m) => !m.total)) return null;
  return (
    <Card role="region" aria-label="Gasto por mes" className="min-w-0 gap-4 p-5 xl:p-6">
      <h3 className="text-base font-semibold">Gasto por mes (S/)</h3>
      <BarrasMes meses={meses} resaltado={5} />
    </Card>
  );
}

const ULTIMOS = 7;
/** Lo ultimo que se registro con la tarjeta. */
function Movimientos({ t }: { t: Tarjeta }) {
  const data = useMovimientosDe(t.Id);
  const lista = data.filter((m) => m.TarjetaId === t.Id).sort((a, b) => b.Fecha.localeCompare(a.Fecha));
  return (
    <Card role="region" aria-label={t.Tipo === "B" ? "Movimientos de la billetera" : "Movimientos de la tarjeta"} className="min-w-0 flex-1 gap-3 p-5 xl:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-base font-semibold">Últimos movimientos</h3>
        {lista.length > 0 && <Link to="/transacciones" className="text-sm font-medium underline-offset-4 hover:underline">Ver transacciones</Link>}
      </div>
      {lista.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">Aún no registra gastos con esta {t.Tipo === "B" ? "billetera" : "tarjeta"}. Importe su estado de cuenta para traerlos.</p>
      ) : (
        <ul className="flex flex-1 flex-col divide-y divide-border">
          {lista.slice(0, ULTIMOS).map((m) => (
            <li key={m.Id} className="flex max-h-20 flex-1 items-center gap-3 py-2.5 max-2xl:nth-[n+6]:hidden">
              <IconoCategoria categoria={m.categoria} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={m.Descripcion ?? undefined}>{m.Descripcion || m.categoria?.Nombre || "Sin descripción"}</p>
                <p className="truncate text-xs text-muted-foreground">{formatDate(m.Fecha)} · {m.categoria?.Nombre ?? "Sin categoría"}</p>
              </div>
              <span className={`shrink-0 text-sm font-semibold tabular-nums ${entra(m) ? "text-positivo" : ""}`}>{entra(m) && "+"}{formatMoney(Math.abs(m.Monto))}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Pantalla del Wallet. Jerarquia: tarjeta elegida, cuanto pagar, de que es la deuda (cuotas y movimientos) y uso de la linea. */
export function WalletDetalle({ tarjetas, inicial = null, onGasto, onImportar, onEdit, onDelete }: Props) {
  const [id, setElegida] = useState(inicial);
  const { tarjetaPredeterminada, setTarjetaPredeterminada } = useUI();
  const pagos = usePagos(tarjetas);
  const actual = elegida(tarjetas, id, tarjetaPredeterminada);
  if (!actual) return null;
  const predeterminada = actual.Id === tarjetaPredeterminada;
  const esBilletera = actual.Tipo === "B";
  const pago = pagos?.find((e) => e.t.Id === actual.Id);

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
        {/* Una al lado de la otra solo si hay ancho para leerlas; juntas llenan el alto que quede */}
        <div className="flex flex-1 flex-col gap-4 2xl:flex-row 2xl:gap-5 2xl:*:flex-1 2xl:*:basis-0">
          {pago?.cuotas.length ? <Cuotas lista={pago.cuotas} vence={pago.proximo.vence} /> : <GastoPorMes t={actual} />}
          <Movimientos t={actual} />
        </div>
      </motion.div>

      <Card className="gap-4 p-5 max-2xl:self-start lg:max-2xl:sticky lg:max-2xl:top-4 lg:col-start-1">
        <Consumo t={actual} />
        <Datos t={actual} lista />
        <div className="mt-auto grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-11" aria-label={`Editar ${actual.Alias}`} onClick={() => onEdit(actual)}><Pencil /> Editar</Button>
          <Button variant="outline" className="h-11 text-destructive hover:text-destructive" aria-label={`Eliminar ${actual.Alias}`} onClick={() => onDelete(actual)}><Trash2 /> Eliminar</Button>
        </div>
      </Card>
    </div>
  );
}
