"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, RefreshCw, Target } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDate, formatMoney } from "@/lib/format";
import type { ResumenDashboard } from "@/lib/types";

/* ============================================================================
   PAGINA: INICIO (/) - dashboard conectado a /api/dashboard/resumen
   ----------------------------------------------------------------------------
   - Balance, ingresos/gastos del mes, ultimas 5 transacciones,
     top 5 gastos por categoria y metas con progreso.
   - Estados: cargando (skeletons) / error (con reintentar) / datos.
============================================================================ */

export default function HomePage() {
  const { token, user } = useAuth();
  const [data, setData] = useState<ResumenDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const resumen = await apiRequest<ResumenDashboard>("/dashboard/resumen", { token });
      setData(resumen);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar el resumen");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Variantes mostradas en espanol (hoy mas legible que INS/OUT)
  const hoy = new Date().toLocaleDateString("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-6">
      {/* ======= Saludo ======= */}
      <section className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight">
            Hola, {user?.nombre?.split(" ")[0] ?? "bienvenido"}
          </h1>
          <p className="mt-1 text-sm capitalize text-muted-foreground">{hoy}</p>
        </div>
        {!loading && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void cargar()}
            aria-label="Actualizar resumen"
            className="size-12 shrink-0"
          >
            <RefreshCw />
          </Button>
        )}
      </section>

      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button onClick={() => void cargar()} className="mt-4 h-12">
            Reintentar
          </Button>
        </Card>
      ) : data ? (
        <>
          {/* ======= Balance total (gradiente marca) ======= */}
          <Card className="border-none bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-600/20">
            <CardHeader>
              <CardTitle className="text-sm font-medium uppercase tracking-wide text-indigo-100/80">
                Balance total
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <p className="text-4xl font-bold tracking-tight">
                {formatMoney(data.balanceTotal)}
              </p>
              <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
                <div>
                  <p className="flex items-center gap-1 text-xs text-indigo-100/80">
                    <ArrowUpRight className="size-3.5" /> Ingresos del mes
                  </p>
                  <p className="mt-1 text-lg font-semibold text-emerald-300">
                    {formatMoney(data.ingresosMes)}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1 text-xs text-indigo-100/80">
                    <ArrowDownRight className="size-3.5" /> Gastos del mes
                  </p>
                  <p className="mt-1 text-lg font-semibold text-rose-300">
                    {formatMoney(data.gastosMes)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            {/* ======= Ultimas transacciones ======= */}
            <Card>
              <CardHeader>
                <CardTitle>Ultimas transacciones</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col">
                {data.ultimasTransacciones.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Aun no hay movimientos registrados.
                  </p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border">
                    {data.ultimasTransacciones.map((t) => (
                      <li key={t.Id} className="flex items-center gap-3 py-3">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: t.categoria?.Color ?? "#6B7280" }}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {t.categoria?.Nombre ?? "Sin categoria"}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {t.Descripcion || formatDate(t.Fecha)}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-sm font-semibold ${
                            t.categoria?.Tipo === "I" ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          {t.categoria?.Tipo === "I" ? "+" : "-"}
                          {formatMoney(t.Monto)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* ======= Gastos por categoria (top 5 del mes) ======= */}
            <Card>
              <CardHeader>
                <CardTitle>Gastos por categoria</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {data.gastosPorCategoria.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Sin gastos registrados este mes.
                  </p>
                ) : (
                  data.gastosPorCategoria.map((g) => {
                    const max = Math.max(
                      ...data.gastosPorCategoria.map((x) => x.total),
                      1,
                    );
                    return (
                      <div key={g.categoria} className="flex items-center gap-3">
                        <span className="w-32 truncate text-sm text-muted-foreground">
                          {g.categoria}
                        </span>
                        <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.max(6, (g.total / max) * 100)}%`,
                              backgroundColor: g.color ?? "#6366F1",
                            }}
                          />
                        </span>
                        <span className="w-20 shrink-0 text-right text-sm font-medium">
                          {formatMoney(g.total)}
                        </span>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* ======= Metas de ahorro ======= */}
            <Card className="md:col-span-2">
              <CardHeader className="flex-row items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <Target className="size-4 text-primary" /> Metas de ahorro
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {data.metas.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Aun no tienes metas. Crealas desde la seccion Ahorros.
                  </p>
                ) : (
                  data.metas.map((m) => (
                    <div key={m.id} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{m.nombre}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {formatMoney(m.montoActual)} / {formatMoney(m.montoObjetivo)}
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                          style={{ width: `${m.progreso}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ======= Esqueleto de carga (evita saltos de layout) ======= */
function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-40 w-full rounded-2xl" />
      <div className="grid gap-6 md:grid-cols-2">
        <Skeleton className="h-52 w-full rounded-2xl" />
        <Skeleton className="h-52 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl md:col-span-2" />
      </div>
    </div>
  );
}