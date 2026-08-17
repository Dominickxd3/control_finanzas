"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, PiggyBank, Plus, Receipt, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { Chart } from "chart.js/auto";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TransaccionForm } from "@/components/transacciones/transaccion-form";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDate, formatMoney } from "@/lib/format";
import type { Categoria, MetaAhorro, Transaccion } from "@/lib/types";

/* ============================================================================
   PAGINA: INICIO (/) - dashboard "Dashboard Financiero SaaS"
   ----------------------------------------------------------------------------
   Diseno del prototipo (sidebar blanca, header sticky, KPIs, Chart.js, lista
   de transacciones y metas) conectado a la API real:
   - KPIs calculados en cliente desde /transacciones segun periodo (anio/mes/semana).
   - Grafico de barras (4 meses ingresos vs gastos) y dona por categorias.
   - Lista de ultimas transacciones con filtros y eliminacion.
   - Metas de ahorro con progreso, deposito y "Ahorro total".
   - Modal "Nuevo Registro" reutilizando TransaccionForm (POST real).
============================================================================ */

type Periodo = "year" | "month" | "week";
type FiltroTx = "all" | "income" | "expense";

const NOMBRES_MES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const PALETA_DONA = ["#2563eb", "#3b82f6", "#60a5fa", "#93c5fd", "#f59e0b", "#ec4899", "#64748b"];

export default function HomePage() {
  const { token, user } = useAuth();

  const [transacciones, setTransacciones] = useState<Transaccion[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metas, setMetas] = useState<MetaAhorro[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [periodo, setPeriodo] = useState<Periodo>("month");
  const [filtro, setFiltro] = useState<FiltroTx>("all");
  const [modalAbierto, setModalAbierto] = useState(false);

  const barRef = useRef<HTMLCanvasElement | null>(null);
  const pieRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart[]>([]);

  /* ---------------- Carga de datos ---------------- */
  const cargar = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [t, c, m] = await Promise.all([
        apiRequest<Transaccion[]>("/transacciones", { token }),
        apiRequest<Categoria[]>("/categorias", { token }),
        apiRequest<MetaAhorro[]>("/metas-ahorro", { token }),
      ]);
      setTransacciones(t);
      setCategorias(c);
      setMetas(m);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar el resumen");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  /* ---------------- Derivados: KPI / graficos / listas ---------------- */
  const enPeriodo = useCallback(
    (fecha: string) => {
      const d = new Date(fecha);
      if (Number.isNaN(d.getTime())) return false;
      const ahora = new Date();
      if (periodo === "year") return d.getFullYear() === ahora.getFullYear();
      if (periodo === "week") {
        const diff = Math.abs(ahora.getTime() - d.getTime());
        return Math.ceil(diff / 86400000) <= 7;
      }
      return d.getMonth() === ahora.getMonth() && d.getFullYear() === ahora.getFullYear();
    },
    [periodo],
  );

  const kpis = useMemo(() => {
    const delPeriodo = transacciones.filter((t) => enPeriodo(t.Fecha));
    const income = delPeriodo.reduce(
      (acc, t) => acc + (t.categoria?.Tipo === "I" ? t.Monto : 0),
      0,
    );
    const expense = delPeriodo.reduce(
      (acc, t) => acc + (t.categoria?.Tipo === "G" ? t.Monto : 0),
      0,
    );
    const dias = periodo === "week" ? 7 : periodo === "year" ? 365 : Math.max(new Date().getDate(), 1);
    return {
      income,
      expense,
      net: income - expense,
      daily: dias > 0 ? expense / dias : 0,
    };
  }, [transacciones, enPeriodo, periodo]);

  const seriesMensual = useMemo(() => {
    const ahora = new Date();
    const mapa: { [k: string]: { income: number; expense: number } } = {};
    for (let i = 3; i >= 0; i--) {
      const d = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1);
      mapa[`${NOMBRES_MES[d.getMonth()]} ${d.getFullYear()}`] = { income: 0, expense: 0 };
    }
    transacciones.forEach((t) => {
      const d = new Date(t.Fecha);
      if (Number.isNaN(d.getTime())) return;
      const key = `${NOMBRES_MES[d.getMonth()]} ${d.getFullYear()}`;
      if (!mapa[key]) return;
      if (t.categoria?.Tipo === "I") mapa[key].income += t.Monto;
      else mapa[key].expense += t.Monto;
    });
    return mapa;
  }, [transacciones]);

  const dona = useMemo(() => {
    const gastos = transacciones.filter((t) => enPeriodo(t.Fecha) && t.categoria?.Tipo === "G");
    const agrupado: { [nombre: string]: { total: number; color: string } } = {};
    gastos.forEach((t) => {
      const nombre = t.categoria?.Nombre ?? "Otros";
      agrupado[nombre] = {
        total: (agrupado[nombre]?.total ?? 0) + t.Monto,
        color: t.categoria?.Color ?? PALETA_DONA[0],
      };
    });
    return Object.entries(agrupado)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 7);
  }, [transacciones, enPeriodo]);

  const listadoTx = useMemo(() => {
    const orden = [...transacciones].sort(
      (a, b) => new Date(b.Fecha).getTime() - new Date(a.Fecha).getTime(),
    );
    if (filtro === "income") return orden.filter((t) => t.categoria?.Tipo === "I");
    if (filtro === "expense") return orden.filter((t) => t.categoria?.Tipo === "G");
    return orden;
  }, [transacciones, filtro]);

  /* ---------------- Graficos Chart.js ---------------- */
  useEffect(() => {
    if (!barRef.current || !pieRef.current) return;
    chartRef.current.forEach((c) => c.destroy());
    chartRef.current = [];

    const labels = Object.keys(seriesMensual);
    const income = labels.map((l) => seriesMensual[l].income);
    const expense = labels.map((l) => seriesMensual[l].expense);

    chartRef.current.push(
      new Chart(barRef.current, {
        type: "bar",
        data: {
          labels,
          datasets: [
            {
              label: "Ingresos",
              data: income,
              backgroundColor: "#10b981",
              borderRadius: 6,
              barPercentage: 0.6,
              categoryPercentage: 0.6,
            },
            {
              label: "Gastos",
              data: expense,
              backgroundColor: "#f43f5e",
              borderRadius: 6,
              barPercentage: 0.6,
              categoryPercentage: 0.6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: true,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: "#0f172a",
              padding: 12,
              cornerRadius: 8,
              callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${formatMoney(ctx.raw as number)}` },
            },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: "#64748b", font: { size: 11 } } },
            y: {
              grid: { color: "#f1f5f9" },
              ticks: {
                color: "#64748b",
                font: { size: 11 },
                callback: (val) => `S/ ${val}`,
              },
            },
          },
        },
      }),
    );

    const donaLabels = dona.map(([nombre]) => nombre);
    const donaValues = dona.map(([, v]) => v.total);
    const donaColors = dona.map(([, v]) => v.color);

    chartRef.current.push(
      new Chart(pieRef.current, {
        type: "doughnut",
        data: {
          labels: donaLabels.length ? donaLabels : ["Sin datos"],
          datasets: [
            {
              data: donaValues.length ? donaValues : [1],
              backgroundColor: donaValues.length ? donaColors : ["#e2e8f0"],
              borderWidth: 2,
              borderColor: "#ffffff",
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: true,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: "#0f172a",
              padding: 10,
              callbacks: { label: (ctx) => ` ${ctx.label}: ${formatMoney(ctx.raw as number)}` },
            },
          },
          cutout: "72%",
        },
      }),
    );

    return () => {
      chartRef.current.forEach((c) => c.destroy());
      chartRef.current = [];
    };
  }, [seriesMensual, dona]);

  /* ---------------- Acciones ---------------- */
  async function eliminarTx(t: Transaccion) {
    if (!token) return;
    if (!window.confirm("¿Eliminar este movimiento?")) return;
    try {
      await apiRequest(`/transacciones/${t.Id}`, { method: "DELETE", token });
      toast.success("Movimiento eliminado");
      await cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
    }
  }

  async function depositar(meta: MetaAhorro) {
    if (!token) return;
    try {
      await apiRequest(`/metas-ahorro/${meta.Id}`, {
        method: "PATCH",
        body: { MontoActual: meta.MontoActual + 100 },
        token,
      });
      toast.success(`+100 agregados a "${meta.Nombre}"`);
      await cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo depositar");
    }
  }

  const periodoTexto =
    periodo === "year"
      ? `Año Fiscal ${new Date().getFullYear()}`
      : periodo === "week"
        ? "Últimos 7 Días"
        : new Date().toLocaleDateString("es-PE", { month: "long", year: "numeric" });

  return (
    <div className="space-y-5">
      {/* ======= Header sticky del dashboard ======= */}
      <header className="sticky top-0 z-10 -mx-4 mb-5 flex h-20 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 sm:-mx-6 sm:px-6">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold tracking-tight text-slate-900 lg:text-xl">
            Resumen Financiero
          </h1>
          <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-slate-500">
            {periodoTexto} · Actualizado en tiempo real
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {/* Selector de periodo */}
          <div className="hidden items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-medium sm:flex">
            {(
              [
                { valor: "year", etiqueta: "Año" },
                { valor: "month", etiqueta: "Mes" },
                { valor: "week", etiqueta: "Semana" },
              ] as { valor: Periodo; etiqueta: string }[]
            ).map(({ valor, etiqueta }) => (
              <button
                key={valor}
                type="button"
                onClick={() => setPeriodo(valor)}
                className={`rounded-lg px-3 py-1.5 transition-all ${
                  periodo === valor
                    ? "bg-white font-semibold text-blue-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {etiqueta}
              </button>
            ))}
          </div>

          {/* Actualizar */}
          <Button
            variant="outline"
            className="h-10 gap-2 border-slate-200 px-3"
            onClick={() => void cargar()}
          >
            <RefreshCw className="size-4" />
            <span className="hidden sm:inline">Actualizar</span>
          </Button>

          {/* Accion principal */}
          <Button className="h-10 gap-2 px-4" onClick={() => setModalAbierto(true)}>
            <Plus className="size-4" />
            <span className="hidden sm:inline">Nuevo Registro</span>
            <span className="sm:hidden">Registro</span>
          </Button>
        </div>
      </header>

      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-rose-600">{error}</p>
          <Button onClick={() => void cargar()} className="mt-4 h-12">
            Reintentar
          </Button>
        </Card>
      ) : (
        <>
          {/* ======= KPIs: Ingreso Neto y Gastos Estimados ======= */}
          <section className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Card className="p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Ingreso Neto
                </span>
                <span
                  className={`flex size-9 items-center justify-center rounded-xl border text-sm font-bold ${
                    kpis.net >= 0
                      ? "border-emerald-100 bg-emerald-50 text-emerald-600"
                      : "border-rose-100 bg-rose-50 text-rose-600"
                  }`}
                >
                  {kpis.net >= 0 ? (
                    <ArrowUpRight className="size-4" />
                  ) : (
                    <ArrowDownRight className="size-4" />
                  )}
                </span>
              </div>

              <div className="my-4">
                <p className="text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums lg:text-4xl">
                  {formatMoney(kpis.net)}
                </p>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  Balance del {periodoTexto.toLowerCase()}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <Badge
                  variant="outline"
                  className={`rounded-md ${
                    kpis.net >= 0
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {kpis.net >= 0 ? "Flujo Positivo" : "Déficit Registrado"}
                </Badge>
                <span className="font-semibold text-slate-500">
                  Ingresos Totales: {formatMoney(kpis.income)}
                </span>
              </div>
            </Card>

            <Card className="p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Gastos Estimados
                </span>
                <span className="flex size-9 items-center justify-center rounded-xl border border-rose-100 bg-rose-50 text-rose-600">
                  <Receipt className="size-4" />
                </span>
              </div>

              <div className="my-4">
                <p className="text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums lg:text-4xl">
                  {formatMoney(kpis.expense)}
                </p>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  Total de salidas en el periodo
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <span className="font-medium text-slate-500">Promedio Diario:</span>
                <span className="font-bold text-rose-600 tabular-nums">{formatMoney(kpis.daily)} / día</span>
              </div>
            </Card>
          </section>

          {/* ======= Graficos: barras (2 cols) + dona ======= */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="p-6 lg:col-span-2">
              <div className="mb-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <ArrowUpRight className="size-4 text-blue-600" />
                    Comparativa Mensual de Ingresos vs. Gastos
                  </h2>
                  <p className="text-xs text-slate-500">
                    Evolución de entradas y salidas por mes
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-semibold text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block size-3 rounded-sm bg-emerald-500" /> Ingresos
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block size-3 rounded-sm bg-rose-500" /> Gastos
                  </span>
                </div>
              </div>

              <div className="relative h-64 w-full">
                <canvas ref={barRef} />
              </div>

              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>Totales Acumulados:</span>
                <div className="flex gap-4">
                  <span className="font-bold text-emerald-700">
                    Ingresos: {formatMoney(kpis.income)}
                  </span>
                  <span className="font-bold text-rose-600">
                    Gastos: {formatMoney(kpis.expense)}
                  </span>
                </div>
              </div>
            </Card>

            <Card className="p-6">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Receipt className="size-4 text-blue-600" />
                  Categorías de Gasto
                </h2>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                  Porcentaje
                </span>
              </div>
              <p className="mb-4 text-xs text-slate-500">Principales fuentes de consumo</p>

              <div className="relative flex h-48 w-full items-center justify-center">
                <canvas ref={pieRef} />
              </div>

              <div className="mt-2 max-h-40 space-y-1 overflow-y-auto border-t border-slate-100 pt-3">
                {dona.length === 0 ? (
                  <p className="py-2 text-center text-xs text-slate-400">
                    Sin gastos registrados en el periodo.
                  </p>
                ) : (
                  dona.map(([nombre, val]) => {
                    const pct = kpis.expense > 0 ? Math.round((val.total / kpis.expense) * 100) : 0;
                    return (
                      <div
                        key={nombre}
                        className="flex items-center justify-between rounded-lg p-1.5 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2 truncate">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: val.color }}
                          />
                          <span className="truncate font-medium text-slate-700">{nombre}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {formatMoney(val.total)}
                          </span>
                          <span className="text-[10px] font-medium text-slate-400">({pct}%)</span>
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>
          </section>

          {/* ======= Transacciones recientes y Metas ======= */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Ultimas transacciones */}
            <Card className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <Trash2 className="size-4 text-blue-600" />
                    Últimas Transacciones
                  </h2>
                  <p className="text-xs text-slate-500">Histórico reciente de movimientos</p>
                </div>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  {listadoTx.length} registro{listadoTx.length === 1 ? "" : "s"}
                </span>
              </div>

              {/* Filtros */}
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-200/60 bg-slate-100/80 p-1 text-xs font-medium">
                {(
                  [
                    { valor: "all", etiqueta: "Todas" },
                    { valor: "income", etiqueta: "Ingresos" },
                    { valor: "expense", etiqueta: "Gastos" },
                  ] as { valor: FiltroTx; etiqueta: string }[]
                ).map(({ valor, etiqueta }) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setFiltro(valor)}
                    className={`flex-1 rounded-lg py-1.5 transition-all ${
                      filtro === valor
                        ? "bg-white font-semibold text-blue-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {etiqueta}
                  </button>
                ))}
              </div>

              <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
                {listadoTx.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No hay movimientos registrados.
                  </p>
                ) : (
                  listadoTx.slice(0, 10).map((t) => {
                    const esIngreso = t.categoria?.Tipo === "I";
                    return (
                      <div
                        key={t.Id}
                        className="group flex items-center justify-between rounded-xl border border-slate-200/60 bg-slate-50/80 p-3 transition-all hover:border-slate-300 hover:bg-slate-100/80"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                              esIngreso
                                ? "bg-emerald-50 text-emerald-600"
                                : "bg-rose-50 text-rose-600"
                            }`}
                          >
                            {esIngreso ? (
                              <ArrowUpRight className="size-4" />
                            ) : (
                              <ArrowDownRight className="size-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-800">
                              {t.Descripcion || t.categoria?.Nombre || "Movimiento"}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {t.categoria?.Nombre} · {formatDate(t.Fecha)}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`text-xs font-bold tabular-nums ${
                              esIngreso ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {esIngreso ? "+" : "-"}
                            {formatMoney(t.Monto)}
                          </span>
                          <button
                            type="button"
                            onClick={() => void eliminarTx(t)}
                            title="Eliminar"
                            className="p-1 text-slate-400 opacity-0 transition-all hover:text-rose-600 group-hover:opacity-100"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                <span>Mostrando registros recientes</span>
                <button
                  type="button"
                  onClick={() => setModalAbierto(true)}
                  className="flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                >
                  + Agregar movimiento
                </button>
              </div>
            </Card>

            {/* Metas de ahorro */}
            <Card className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <PiggyBank className="size-4 text-blue-600" />
                    Metas de Ahorro
                  </h2>
                  <p className="text-xs text-slate-500">Objetivos financieros y avance programado</p>
                </div>
                <Button asChild variant="outline" className="h-9 gap-1 border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                  <Link href="/ahorros">
                    <Plus className="size-3.5" /> Crear Meta
                  </Link>
                </Button>
              </div>

              <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
                {metas.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Aún no tienes metas. Crealas desde Ahorros.
                  </p>
                ) : (
                  metas.map((m) => {
                    const pct = Math.min(
                      100,
                      Math.round((m.MontoActual / m.MontoObjetivo) * 100),
                    );
                    const restante = Math.max(0, m.MontoObjetivo - m.MontoActual);
                    return (
                      <div key={m.Id} className="space-y-2 rounded-xl border border-slate-200/60 bg-slate-50/80 p-3.5">
                        <div className="flex items-center justify-between">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
                              <PiggyBank className="size-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-800">{m.Nombre}</p>
                              <p className="truncate text-[11px] text-slate-400">
                                Meta: {formatMoney(m.MontoObjetivo)}
                              </p>
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className={`rounded-md ${
                              pct >= 100
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-blue-200 bg-blue-50 text-blue-700"
                            }`}
                          >
                            {pct}%
                          </Badge>
                        </div>

                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-1.5 rounded-full transition-all duration-500 ${
                              pct >= 100 ? "bg-emerald-500" : "bg-blue-600"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            Ahorrado:{" "}
                            <strong className="text-slate-800">{formatMoney(m.MontoActual)}</strong>
                            {!Number.isNaN(restante) && pct < 100 && (
                              <span className="ml-1">· faltan {formatMoney(restante)}</span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => void depositar(m)}
                            className="text-[11px] font-semibold text-blue-600 hover:underline"
                          >
                            + Depositar
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                <span>Ahorro total en metas:</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatMoney(metas.reduce((acc, m) => acc + m.MontoActual, 0))}
                </span>
              </div>
            </Card>
          </section>
        </>
      )}

      {/* ======= Modal "Nuevo Registro" (crea en la API real) ======= */}
      <TransaccionForm
        open={modalAbierto}
        onOpenChange={setModalAbierto}
        categorias={categorias}
        token={token ?? ""}
        onSaved={() => void cargar()}
      />
    </div>
  );
}

/* ======= Esqueleto de carga (evita saltos de layout) ======= */
function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Skeleton className="h-80 w-full rounded-2xl lg:col-span-2" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Skeleton className="h-80 w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    </div>
  );
}