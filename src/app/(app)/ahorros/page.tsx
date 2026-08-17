"use client";

import { useCallback, useEffect, useState } from "react";
import { HandCoins, PiggyBank, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { AbonoDialog, NuevoMetaDialog } from "@/components/ahorros/meta-form";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDate, formatMoney } from "@/lib/format";
import type { MetaAhorro } from "@/lib/types";

/* ============================================================================
   PAGINA: METAS DE AHORRO - CRUD contra /api/metas-ahorro
   ----------------------------------------------------------------------------
   - Listado con barra de progreso + monto actual/objetivo + fecha limite.
   - Crear meta, abonar (suma a MontoActual) y eliminar con confirmacion.
============================================================================ */

export default function AhorrosPage() {
  const { token } = useAuth();

  const [metas, setMetas] = useState<MetaAhorro[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [crear, setCrear] = useState(false);
  const [abono, setAbono] = useState<{ abierto: boolean; meta: MetaAhorro | null }>({
    abierto: false,
    meta: null,
  });

  const cargar = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setMetas(await apiRequest<MetaAhorro[]>("/metas-ahorro", { token }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar metas");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function eliminar(meta: MetaAhorro) {
    if (!token) return;
    if (!window.confirm(`¿Eliminar la meta "${meta.Nombre}"?`)) return;
    try {
      await apiRequest(`/metas-ahorro/${meta.Id}`, { method: "DELETE", token });
      toast.success("Meta eliminada");
      await cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
    }
  }

  const resto = (m: MetaAhorro) => m.MontoObjetivo - m.MontoActual;
  const cumplidas = metas.filter((m) => m.Progreso >= 100).length;

  return (
    <div className="space-y-6">
      {/* ======= Encabezado + accion ======= */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Metas de ahorro</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {metas.length === 0
              ? "Sin metas por ahora"
              : `${metas.length} meta${metas.length === 1 ? "" : "s"} · ${cumplidas} cumplida${cumplidas === 1 ? "" : "s"}`}
          </p>
        </div>
        <Button className="h-12 w-full sm:w-auto" onClick={() => setCrear(true)}>
          <Plus /> Nueva meta
        </Button>
      </section>

      {/* ======= Listado ======= */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button onClick={() => void cargar()} className="mt-4 h-12">
            Reintentar
          </Button>
        </Card>
      ) : metas.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <PiggyBank className="size-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Aun no tienes metas. Crea la primera y empieza a ahorrar.
          </p>
          <Button className="h-12" onClick={() => setCrear(true)}>
            <Plus /> Nueva meta
          </Button>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {metas.map((m) => {
            const cumplida = m.Progreso >= 100;
            return (
              <li key={m.Id} className="rounded-xl border bg-card p-4">
                {/* Fila superior: nombre + estado + acciones */}
                <div className="flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-base font-semibold">{m.Nombre}</h3>
                  {cumplida ? (
                    <Badge className="rounded-full border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950">
                      Completada
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="rounded-full">
                      {m.Progreso}%
                    </Badge>
                  )}
                </div>

                {/* Progreso */}
                <Progress
                  value={m.Progreso}
                  className={`mt-3 h-3 ${cumplida ? "meta-cumplida" : ""}`}
                />

                {/* Monto */}
                <p className="mt-2 text-sm">
                  <span className="font-semibold">{formatMoney(m.MontoActual)}</span>
                  <span className="text-muted-foreground"> / {formatMoney(m.MontoObjetivo)}</span>
                  {!cumplida && (
                    <span className="text-muted-foreground"> · faltan {formatMoney(resto(m))}</span>
                  )}
                </p>

                {m.FechaLimite && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Limite: {formatDate(m.FechaLimite)}
                  </p>
                )}

                {/* Acciones */}
                <div className="mt-4 flex gap-2">
                  <Button
                    className="h-12 flex-1"
                    disabled={cumplida}
                    onClick={() => setAbono({ abierto: true, meta: m })}
                  >
                    <HandCoins /> Abonar
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-12 shrink-0 text-destructive hover:text-destructive"
                    aria-label={`Eliminar ${m.Nombre}`}
                    onClick={() => void eliminar(m)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* ======= Dialogs ======= */}
      <NuevoMetaDialog
        open={crear}
        onOpenChange={setCrear}
        token={token ?? ""}
        onSaved={() => void cargar()}
      />
      <AbonoDialog
        meta={abono.meta}
        open={abono.abierto}
        onOpenChange={(abierto) => setAbono((a) => ({ ...a, abierto }))}
        token={token ?? ""}
        onSaved={() => void cargar()}
      />
    </div>
  );
}