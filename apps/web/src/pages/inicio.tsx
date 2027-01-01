import { entra } from "@cf/shared";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowDownRight, ArrowUpRight, Banknote, PiggyBank, Plus, Trash2, WalletCards, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { Segmentos } from "@/components/comun";
import { IconoCategoria } from "@/components/icono-categoria";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { AbonoDialog } from "@/components/ahorros/meta-form";
import { Anillo } from "@/components/ahorros/anillo";
import { PrimerosPasos } from "@/components/primeros-pasos";
import { ProximosPagos } from "@/components/tarjetas/por-pagar";
import { Wallet } from "@/components/tarjetas/wallet";
import { useReabrir } from "@/lib/borrador";
import { TransaccionForm } from "@/components/transacciones/transaccion-form";
import { Grafico } from "@/components/charts/lazy";
import { apiRequest } from "@/lib/api";
import { dibujoDe } from "@/lib/categorias";
import { confirmar } from "@/lib/confirmar";
import { useAuth } from "@/lib/auth";
import { mensajeError, useCategorias, useMetas, usePlanMensual, useRefrescar, useTarjetas, useTransacciones } from "@/lib/data";
import { formatDate, formatHora, formatMoney, parseDate } from "@/lib/format";
import { variacion, rango } from "@/lib/periodo";
import { limiteGasto } from "@/lib/plan";
import { useUI, type Periodo } from "@/lib/ui-store";
import type { MetaAhorro, Transaccion } from "@/lib/types";

/* ============================================================================
   PANEL PRINCIPAL: indicadores, flujo de caja, categorias, movimientos,
   tarjetas, proximos pagos y metas. Ocupa todo el ancho disponible.
============================================================================ */

type Filtro = "todos" | "I" | "G";
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const PERIODOS: { valor: Periodo; etiqueta: string }[] = [
  { valor: "year", etiqueta: "Año" },
  { valor: "month", etiqueta: "Mes" },
  { valor: "week", etiqueta: "Semana" },
];
const DEL_PERIODO: Record<Periodo, string> = { year: "del año", month: "del mes", week: "de la semana" };

export default function Inicio() {
  const { token } = useAuth();
  const qTx = useTransacciones();
  const qCat = useCategorias();
  const qMetas = useMetas();
  const qTarjetas = useTarjetas();
  const limite = limiteGasto(usePlanMensual().data);
  const refrescar = useRefrescar();
  const { periodo, setPeriodo, tema } = useUI();

  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [modal, setModal] = useState(false);
  useReabrir("transaccion", !!qCat.data, () => setModal(true));
  const [abono, setAbono] = useState<MetaAhorro | null>(null);

  const transacciones = useMemo(() => qTx.data ?? [], [qTx.data]);
  const metas = qMetas.data ?? [];
  const tarjetas = qTarjetas.isError ? null : (qTarjetas.data ?? []);
  const cargando = qTx.isLoading || qCat.isLoading || qMetas.isLoading;
  const fallo = qTx.error ?? qCat.error ?? qMetas.error;

  const resumen = useMemo(() => {
    const { actual, anterior } = rango(periodo, new Date());
    const sumar = ([desde, hasta]: [Date, Date]) => {
      const lista = transacciones.filter((t) => {
        const d = parseDate(t.Fecha);
        return d >= desde && d <= hasta;
      });
      const total = (tipo: "I" | "G") =>
        lista.reduce((acc, t) => acc + (t.categoria?.Tipo === tipo ? t.Monto : 0), 0);
      return { lista, ingresos: total("I"), gastos: total("G") };
    };
    return { actual: sumar(actual), anterior: sumar(anterior) };
  }, [transacciones, periodo]);

  const { ingresos, gastos, lista: delPeriodo } = resumen.actual;
  const ahorrado = metas.reduce((acc, m) => acc + m.MontoActual, 0);

  const categorias = useMemo(() => {
    const grupos = new Map<string, { total: number; color: string }>();
    for (const t of delPeriodo) {
      if (t.categoria?.Tipo !== "G") continue;
      const g = grupos.get(t.categoria.Nombre) ?? { total: 0, color: t.categoria.Color ?? "#52525b" };
      g.total += t.Monto;
      grupos.set(t.categoria.Nombre, g);
    }
    // Si le devolvieron mas de lo que gasto en una categoria, no hay gasto que mostrar
    return [...grupos].filter(([, g]) => g.total > 0).sort((a, b) => b[1].total - a[1].total).slice(0, 6);
  }, [delPeriodo]);

  const meses = useMemo(() => {
    const hoy = new Date();
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(hoy.getFullYear(), hoy.getMonth() - 11 + i, 1);
      const fila = { mes: MESES[d.getMonth()], ingresos: 0, gastos: 0 };
      for (const t of transacciones) {
        const f = parseDate(t.Fecha);
        if (f.getMonth() !== d.getMonth() || f.getFullYear() !== d.getFullYear()) continue;
        if (t.categoria?.Tipo === "I") fila.ingresos += t.Monto;
        else fila.gastos += t.Monto;
      }
      return fila;
    });
  }, [transacciones]);

  const color = tema === "oscuro"
    ? { texto: "#a1a1aa", linea: "#303238", fondo: "#191b1f", ingreso: "#4ade80", gasto: "#f87171" }
    : { texto: "#60646c", linea: "#eeeef0", fondo: "#ffffff", ingreso: "#15803d", gasto: "#b91c1c" };

  // Flujo: ingresos hacia arriba, gastos hacia abajo
  const opcionFlujo = useMemo(
    () => ({
      grid: { left: 0, right: 0, top: 16, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        renderMode: "richText",
        valueFormatter: (v: unknown) => formatMoney(Math.abs(Number(v))),
      },
      xAxis: {
        type: "category",
        data: meses.map((m) => m.mes),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: { color: color.texto },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: color.linea } },
        axisLabel: { color: color.texto, formatter: (v: number) => Math.abs(v).toLocaleString("es-PE") },
      },
      series: [
        { name: "Ingresos", type: "bar", stack: "f", barMaxWidth: 28, data: meses.map((m) => m.ingresos), itemStyle: { color: color.ingreso, borderRadius: [4, 4, 0, 0] } },
        { name: "Gastos", type: "bar", stack: "f", barMaxWidth: 28, data: meses.map((m) => -m.gastos), itemStyle: { color: color.gasto, borderRadius: [0, 0, 4, 4] } },
      ],
    }),
    [meses, color.texto, color.linea, color.ingreso, color.gasto],
  );

  const opcionDona = useMemo(
    () => ({
      tooltip: { trigger: "item", renderMode: "richText", valueFormatter: (v: unknown) => formatMoney(Number(v)) },
      series: [
        {
          type: "pie",
          radius: ["70%", "94%"],
          label: { show: false },
          itemStyle: { borderColor: color.fondo, borderWidth: 3 },
          data: categorias.map(([name, v]) => ({ name, value: v.total, itemStyle: { color: v.color } })),
        },
      ],
    }),
    [categorias, color.fondo],
  );

  const movimientos = useMemo(
    () =>
      [...transacciones]
        .filter((t) => filtro === "todos" || t.categoria?.Tipo === filtro)
        .sort((a, b) => b.Fecha.localeCompare(a.Fecha))
        .slice(0, 8),
    [transacciones, filtro],
  );

  async function eliminar(t: Transaccion) {
    if (!(await confirmar("¿Eliminar movimiento?", `${t.Descripcion || t.categoria?.Nombre || "Movimiento"} · ${formatMoney(Math.abs(t.Monto))} · ${formatDate(t.Fecha)}. No se puede deshacer.`))) return;
    try {
      await apiRequest(`/transacciones/${t.Id}`, { method: "DELETE", token });
      toast.success("Movimiento eliminado", { description: `${t.Descripcion || t.categoria?.Nombre || "Sin descripción"} · ${formatMoney(Math.abs(t.Monto))}` });
      await refrescar("transacciones");
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo eliminar"));
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="t-titulo">Resumen financiero</h1>
          <p className="t-nota text-muted-foreground">
            {qTx.dataUpdatedAt > 0 &&
              `Actualizado ${new Date(qTx.dataUpdatedAt).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmentos etiqueta="Periodo" opciones={PERIODOS} valor={periodo} onChange={setPeriodo} />
          <Button data-guia="registrar" className="t-nota h-11 gap-2 px-4 max-sm:flex-1 max-sm:px-2.5" onClick={() => setModal(true)}>
            <Plus className="size-4" />
            Nuevo registro
          </Button>
        </div>
      </header>

      {cargando ? (
        <Esqueleto />
      ) : fallo ? (
        <Panel titulo="No se pudo cargar el resumen">
          <p className="t-texto text-destructive">{mensajeError(fallo, "Error al cargar")}</p>
          <Button onClick={() => void refrescar()} className="h-11 self-start px-6">
            Reintentar
          </Button>
        </Panel>
      ) : (
        <>
          <PrimerosPasos onRegistrar={() => setModal(true)} />
          {/* En el celular, primero lo que hay que pagar */}
          <div className="flex flex-col gap-4 max-sm:flex-col-reverse">
          <section aria-label="Resumen del periodo" className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4">
            {/* Solo del periodo: sumar todo lo registrado engaña si los gastos empiezan antes que los ingresos */}
            <Indicador icono={WalletCards} titulo={`Balance ${DEL_PERIODO[periodo]}`} valor={ingresos - gastos}
              nota="Ingresos − gastos" />
            <Indicador icono={ArrowUpRight} titulo="Ingresos" valor={ingresos}
              cambio={variacion(ingresos, resumen.anterior.ingresos)} />
            <Indicador icono={ArrowDownRight} titulo="Gastos" valor={gastos} menosEsMejor
              cambio={variacion(gastos, resumen.anterior.gastos)} />
            <Indicador icono={PiggyBank} titulo="En sus metas" valor={ahorrado}
              nota={`${metas.length} meta${metas.length === 1 ? "" : "s"}`} />
          </section>

          <ProximosPagos tarjetas={tarjetas ?? []} />
          </div>

          {limite ? <DelMes limite={limite} gastado={meses[11].gastos} /> : null}

          <section className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-12">
            <Panel
              className="xl:col-span-9"
              titulo="Flujo de caja · últimos 12 meses"
              accion={
                <span className="t-nota flex gap-4 text-muted-foreground">
                  <Leyenda color={color.ingreso} texto="Ingresos" />
                  <Leyenda color={color.gasto} texto="Gastos" />
                </span>
              }
            >
              {meses.every((m) => !m.ingresos && !m.gastos) ? (
                <Vacio texto="Registre su primer movimiento para ver el flujo." />
              ) : (
                <Grafico option={opcionFlujo} className="min-h-72 w-full flex-1" />
              )}
            </Panel>

            <Panel className="xl:col-span-3" titulo="Gasto por categoría">
              {categorias.length === 0 ? (
                <Vacio texto="Sin gastos en el periodo." />
              ) : (
                <>
                  <Grafico option={opcionDona} className="h-44 w-full" />
                  <ul className="divide-y divide-border">
                    {categorias.map(([nombre, v]) => (
                      <li key={nombre} className="flex h-10 items-center gap-2">
                        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: v.color }} />
                        <span className="t-nota min-w-0 flex-1 truncate text-muted-foreground">{nombre}</span>
                        <span className="t-nota font-medium tabular-nums">{formatMoney(v.total)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Panel>

            <Panel
              className="xl:col-span-6"
              titulo="Movimientos recientes"
              accion={
                <Segmentos
                  etiqueta="Tipo"
                  opciones={[
                    { valor: "todos", etiqueta: "Todos" },
                    { valor: "I", etiqueta: "Ingresos" },
                    { valor: "G", etiqueta: "Gastos" },
                  ]}
                  valor={filtro}
                  onChange={setFiltro}
                />
              }
            >
              {movimientos.length === 0 ? (
                <Vacio texto="No hay movimientos registrados." />
              ) : (
                <table className="w-full table-fixed">
                  <thead>
                    <tr className="t-nota border-b border-border text-left text-muted-foreground">
                      <th className="py-2 font-normal">Descripción</th>
                      <th className="hidden w-32 py-2 font-normal md:table-cell">Fecha</th>
                      <th className="w-32 py-2 text-right font-normal">Importe</th>
                      <th className="w-11"><span className="sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody key={filtro} className="divide-y divide-border">
                    {movimientos.map((t, i) => {
                      const ingreso = entra(t);
                      const nombre = t.Descripcion || t.categoria?.Nombre || "Movimiento";
                      return (
                        <tr key={t.Id} className="entra h-14" style={{ "--i": i } as CSSProperties}>
                          <td className="pr-4">
                            <div className="flex items-center gap-3">
                              <IconoCategoria categoria={t.categoria} dibujo={dibujoDe(t, tarjetas ?? [])} />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{nombre}</p>
                                <p className="t-nota truncate text-muted-foreground">{t.Motivo && `${t.Motivo} · `}{t.categoria?.Nombre}</p>
                              </div>
                            </div>
                          </td>
                          <td className="t-nota hidden text-muted-foreground md:table-cell">{formatDate(t.Fecha)}{t.Hora && <p className="text-xs">{formatHora(t.Hora)}</p>}</td>
                          <td className={`text-right text-sm font-medium tabular-nums ${ingreso ? "text-positivo" : ""}`}>
                            {ingreso ? "+" : "-"}
                            {formatMoney(Math.abs(t.Monto))}
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => void eliminar(t)}
                              aria-label={`Eliminar ${nombre}`}
                              className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Panel>

            <Panel className="xl:col-span-3" titulo="Wallet" accion={<Enlace to="/tarjetas">Administrar</Enlace>}>
              {tarjetas === null ? (
                <p className="t-nota text-destructive">No disponible por ahora. Intente más tarde.</p>
              ) : tarjetas.length === 0 ? (
                <Vacio texto="Aún no tiene tarjetas." />
              ) : (
                <Wallet tarjetas={tarjetas} />
              )}
            </Panel>

            <Panel className="xl:col-span-3" titulo="Metas de ahorro" accion={<Enlace to="/ahorros">Ver metas</Enlace>}>
              {metas.length === 0 ? (
                <Vacio texto="Aún no tiene metas." />
              ) : (
                <ul className="divide-y divide-border">
                  {metas.slice(0, 4).map((m) => (
                    <li key={m.Id} className="flex items-center gap-4 py-2">
                      <Anillo porcentaje={(m.MontoActual / m.MontoObjetivo) * 100} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{m.Nombre}</p>
                        <p className="t-nota truncate text-muted-foreground">
                          {formatMoney(m.MontoActual)} de {formatMoney(m.MontoObjetivo)}
                        </p>
                      </div>
                      <Button variant="outline" size="icon" className="size-11" aria-label={`Depositar en ${m.Nombre}`} onClick={() => setAbono(m)}>
                        <Plus className="size-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </section>
        </>
      )}

      <AbonoDialog meta={abono} open={abono !== null} onOpenChange={(a) => !a && setAbono(null)} token={token ?? ""} onSaved={() => void refrescar("metas-ahorro")} />
      <TransaccionForm open={modal} onOpenChange={setModal} tarjetas={tarjetas ?? []}
        categorias={qCat.data ?? []} token={token ?? ""} onSaved={() => void refrescar("transacciones")} />
    </div>
  );
}

function Indicador({ icono: Icono, titulo, valor, cambio, nota, menosEsMejor }: {
  icono: LucideIcon;
  titulo: string;
  valor: number;
  cambio?: number | null;
  nota?: string;
  menosEsMejor?: boolean;
}) {
  const bueno = cambio != null && (menosEsMejor ? cambio <= 0 : cambio >= 0);
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-card p-3 sm:gap-2 sm:p-4">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground sm:size-8">
          <Icono className="size-4" aria-hidden="true" />
        </span>
        <p className="t-nota min-w-0 text-muted-foreground">{titulo}</p>
      </div>
      <p className="truncate text-lg font-semibold tracking-tight tabular-nums sm:text-2xl" title={formatMoney(valor)}>{formatMoney(valor)}</p>
      <p className={`t-nota ${cambio == null ? "text-muted-foreground" : bueno ? "text-positivo" : "text-destructive"}`}>
        {nota ?? (cambio == null ? "Sin datos anteriores" : `${cambio > 0 ? "▲" : cambio < 0 ? "▼" : "="} ${Math.abs(cambio)} % vs. antes`)}
      </p>
    </div>
  );
}

/** Gastos del mes en curso frente al limite fijado, sin importar el periodo elegido. */
function DelMes({ limite, gastado }: { limite: number; gastado: number }) {
  const resta = limite - gastado;
  const pct = Math.round((gastado / limite) * 100);
  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label="Plan del mes">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent"><Banknote className="size-4" aria-hidden="true" /></span>
          {resta >= 0 ? "Le quedan" : "Se pasó por"}{" "}
          <span className={`tabular-nums ${resta >= 0 ? "text-positivo" : "text-destructive"}`}>{formatMoney(Math.abs(resta))}</span> este mes
        </p>
        <p className="t-nota text-muted-foreground tabular-nums">
          Gastó {formatMoney(gastado)} de {formatMoney(limite)} · {pct} %
        </p>
      </div>
      <Progress value={Math.min(pct, 100)} aria-label="Gastado de su límite" className={`mt-3 h-2 ${resta < 0 ? "mes-pasado" : ""}`} />
    </section>
  );
}

function Panel({ titulo, accion, className = "", children }: {
  titulo: string;
  accion?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-4 ${className}`}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  );
}

function Leyenda({ color, texto }: { color: string; texto: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
      {texto}
    </span>
  );
}

function Enlace({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="t-nota flex h-11 items-center font-medium text-primary hover:underline">
      {children}
    </Link>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <p className="t-nota flex min-h-32 flex-1 items-center justify-center text-center text-muted-foreground">{texto}</p>;
}

function Esqueleto() {
  return (
    <div className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-4">
      {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
      <Skeleton className="h-96 rounded-xl xl:col-span-3" />
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}
