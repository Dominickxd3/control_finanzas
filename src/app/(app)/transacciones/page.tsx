"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TransaccionForm } from "@/components/transacciones/transaccion-form";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDate, formatMoney } from "@/lib/format";
import type { Categoria, Transaccion } from "@/lib/types";

/* ============================================================================
   PAGINA: TRANSACCIONES - CRUD funcional contra /api/transacciones
   ----------------------------------------------------------------------------
   - Filtros rapidos: Todas / Ingresos / Gastos (client-side).
   - Crear, editar y eliminar con Dialog + toasts de confirmacion.
   - Listado con categoria, descripcion, fecha y monto con signo.
============================================================================ */

type Filtro = "TODAS" | "I" | "G";

export default function TransaccionesPage() {
  const { token } = useAuth();

  const [transacciones, setTransacciones] = useState<Transaccion[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [filtro, setFiltro] = useState<Filtro>("TODAS");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dialog: null = cerrado, {transaccion} = editar, sinonimo de crear
  const [dialog, setDialog] = useState<{ abierto: boolean; item: Transaccion | null }>({
    abierto: false,
    item: null,
  });

  const cargar = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [t, c] = await Promise.all([
        apiRequest<Transaccion[]>("/transacciones", { token }),
        apiRequest<Categoria[]>("/categorias", { token }),
      ]);
      setTransacciones(t);
      setCategorias(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar transacciones");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function eliminar(item: Transaccion) {
    if (!token) return;
    if (!window.confirm("¿Eliminar esta transaccion?")) return;
    try {
      await apiRequest(`/transacciones/${item.Id}`, { method: "DELETE", token });
      toast.success("Transaccion eliminada");
      await cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
    }
  }

  const visibles = useMemo(() => {
    if (filtro === "TODAS") return transacciones;
    return transacciones.filter((t) => t.categoria?.Tipo === filtro);
  }, [transacciones, filtro]);

  const total = useMemo(
    () => visibles.reduce((acc, t) => acc + (t.categoria?.Tipo === "I" ? t.Monto : -t.Monto), 0),
    [visibles],
  );

  return (
    <div className="space-y-6">
      {/* ======= Encabezado + accion ======= */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transacciones</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {visibles.length} movimiento{visibles.length === 1 ? "" : "s"} ·{" "}
            <span className={total >= 0 ? "text-emerald-600" : "text-rose-600"}>
              {formatMoney(total)}
            </span>
          </p>
        </div>
        <Button
          className="h-12 w-full sm:w-auto"
          onClick={() => setDialog({ abierto: true, item: null })}
        >
          <Plus /> Nueva transaccion
        </Button>
      </section>

      {/* ======= Filtros rapidos ======= */}
      <section className="flex gap-2">
        {(
          [
            { valor: "TODAS", etiqueta: "Todas" },
            { valor: "I", etiqueta: "Ingresos" },
            { valor: "G", etiqueta: "Gastos" },
          ] as { valor: Filtro; etiqueta: string }[]
        ).map(({ valor, etiqueta }) => (
          <Button
            key={valor}
            variant={filtro === valor ? "default" : "outline"}
            className="h-12 flex-1 sm:flex-none sm:px-6"
            onClick={() => setFiltro(valor)}
          >
            {etiqueta}
          </Button>
        ))}
      </section>

      {/* ======= Listado ======= */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button onClick={() => void cargar()} className="mt-4 h-12">
            Reintentar
          </Button>
        </Card>
      ) : visibles.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          No hay transacciones para mostrar.
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {visibles.map((t) => {
            const esIngreso = t.categoria?.Tipo === "I";
            return (
              <li
                key={t.Id}
                className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3"
              >
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: t.categoria?.Color ?? "#6B7280" }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium">
                      {t.categoria?.Nombre ?? "Sin categoria"}
                    </p>
                    <Badge
                      variant="outline"
                      className={`hidden shrink-0 rounded-full sm:inline-flex ${
                        esIngreso
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-rose-200 bg-rose-50 text-rose-700"
                      }`}
                    >
                      {esIngreso ? "Ingreso" : "Gasto"}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {t.Descripcion ? `${t.Descripcion} · ` : ""}
                    {formatDate(t.Fecha)}
                  </p>
                </div>

                <span
                  className={`shrink-0 text-sm font-semibold tabular-nums ${
                    esIngreso ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  {esIngreso ? "+" : "-"}
                  {formatMoney(t.Monto)}
                </span>

                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-12"
                    aria-label={`Editar ${t.categoria?.Nombre}`}
                    onClick={() => setDialog({ abierto: true, item: t })}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-12 text-destructive hover:text-destructive"
                    aria-label={`Eliminar ${t.categoria?.Nombre}`}
                    onClick={() => void eliminar(t)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* ======= Dialog crear/editar ======= */}
      <TransaccionForm
        open={dialog.abierto}
        onOpenChange={(abierto) => setDialog((d) => ({ ...d, abierto }))}
        categorias={categorias}
        transaccion={dialog.item}
        token={token ?? ""}
        onSaved={() => void cargar()}
      />
    </div>
  );
}