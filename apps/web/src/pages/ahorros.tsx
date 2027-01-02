import { useState, type CSSProperties } from "react";
import { CalendarDays, HandCoins, Pencil, PiggyBank, Plus, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";

import { Encabezado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Anillo } from "@/components/ahorros/anillo";
import { AbonoDialog, MetaDialog, type BorradorAbono, type BorradorMeta } from "@/components/ahorros/meta-form";
import { apiRequest } from "@/lib/api";
import { confirmar } from "@/lib/confirmar";
import { useAuth } from "@/lib/auth";
import { mensajeError, useMetas, usePlanMensual, useRefrescar } from "@/lib/data";
import { formatDate, formatMoney, parseDate } from "@/lib/format";
import { useReabrir } from "@/lib/borrador";
import type { MetaAhorro } from "@/lib/types";

/* ============================================================================
   PAGINA: METAS DE AHORRO - CRUD contra /api/metas-ahorro
   ----------------------------------------------------------------------------
   - Resumen del total ahorrado y, por meta, avance, lo que falta y cuanto apartar al mes.
   - Crear o corregir meta, abonar (suma a MontoActual) y eliminar con confirmacion.
============================================================================ */

/** Cuanto apartar cada mes, contando el actual, para llegar a la fecha; null si no hay fecha o ya paso. */
function alMes(m: MetaAhorro): number | null {
  if (!m.FechaLimite) return null;
  const hoy = new Date();
  const fin = parseDate(m.FechaLimite);
  if (fin < new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) return null;
  const meses = (fin.getFullYear() - hoy.getFullYear()) * 12 + fin.getMonth() - hoy.getMonth() + 1;
  return Math.ceil(((m.MontoObjetivo - m.MontoActual) / meses) * 100) / 100;
}

export default function AhorrosPage() {
  const { token } = useAuth();

  const consulta = useMetas();
  const refrescar = useRefrescar();
  const metas = consulta.data ?? [];
  const loading = consulta.isLoading;
  const error = consulta.error ? mensajeError(consulta.error, "Error al cargar metas") : null;
  const cargar = () => refrescar("metas-ahorro");
  const [ficha, setFicha] = useState<{ abierto: boolean; meta: MetaAhorro | null }>({ abierto: false, meta: null });
  const crear = () => setFicha({ abierto: true, meta: null });
  const [abono, setAbono] = useState<{ abierto: boolean; meta: MetaAhorro | null }>({
    abierto: false,
    meta: null,
  });

  useReabrir<BorradorMeta>("meta", !!consulta.data, ({ id }) => {
    const meta = metas.find((m) => m.Id === id) ?? null;
    if (!id || meta) setFicha({ abierto: true, meta });
  });
  useReabrir<BorradorAbono>("abono", !!consulta.data, ({ id }) => {
    const meta = metas.find((m) => m.Id === id);
    if (meta) setAbono({ abierto: true, meta });
  });

  async function eliminar(meta: MetaAhorro) {
    if (!token) return;
    if (!(await confirmar("¿Eliminar meta?", `Se eliminará "${meta.Nombre}" con ${formatMoney(meta.MontoActual)} ahorrados. No se puede deshacer.`))) return;
    try {
      await apiRequest(`/metas-ahorro/${meta.Id}`, { method: "DELETE", token });
      toast.success("Meta eliminada", { description: meta.Nombre });
      await cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
    }
  }

  const resto = (m: MetaAhorro) => m.MontoObjetivo - m.MontoActual;
  const ahorrado = metas.reduce((s, m) => s + m.MontoActual, 0);
  const objetivo = metas.reduce((s, m) => s + m.MontoObjetivo, 0);
  const falta = metas.reduce((s, m) => s + Math.max(0, resto(m)), 0);
  const { data: plan } = usePlanMensual();
  const segunPlan = plan?.Ingreso && plan.Gasto ? plan.Ingreso - plan.Gasto : 0;
  const cumplidas = metas.filter((m) => m.Progreso >= 100).length;

  return (
    <div className="flex flex-col gap-4">
      <Encabezado
        titulo="Metas de ahorro"
        detalle={
          loading ? "Cargando…" : error ? undefined : metas.length === 0
            ? "Sin metas por ahora"
            : `${metas.length} meta${metas.length === 1 ? "" : "s"} · ${cumplidas} cumplida${cumplidas === 1 ? "" : "s"}`
        }
        accion={
          <Button className="h-11 px-5" onClick={crear}>
            <Plus /> Nueva meta
          </Button>
        }
      />

      {/* ======= Listado ======= */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <Card className="items-center gap-3 p-6 text-center">
          <p role="alert" className="text-destructive">{error}</p>
          <Button onClick={() => void cargar()} className="h-11 px-5">
            Reintentar
          </Button>
        </Card>
      ) : metas.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <PiggyBank className="size-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Aún no hay metas. Cree la primera para empezar a ahorrar.
          </p>
          <Button className="h-11 px-5" onClick={crear}>
            <Plus /> Nueva meta
          </Button>
        </Card>
      ) : (
        <>
          <section aria-label="Total ahorrado" className="entra flex items-center gap-4 rounded-xl border border-border bg-card p-5 max-[359px]:gap-3 max-[359px]:p-4">
            <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-positivo/12 text-positivo">
              <PiggyBank className="size-7" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted-foreground">Total ahorrado</p>
              <p className="truncate text-2xl font-semibold tabular-nums max-[359px]:text-xl md:text-3xl">{formatMoney(ahorrado)}</p>
              <p className="text-sm text-muted-foreground tabular-nums">
                {falta > 0 ? `Faltan ${formatMoney(falta)} para sus metas` : "Cumplió todas sus metas"}
                {falta > 0 && segunPlan > 0 && ` · su plan le deja ${formatMoney(segunPlan)} al mes`}
              </p>
            </div>
            <Anillo porcentaje={((objetivo - falta) / objetivo) * 100} className="hidden size-20 sm:block" />
          </section>

          <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {metas.map((m, i) => {
              const cumplida = m.Progreso >= 100;
              const mensual = cumplida ? null : alMes(m);
              return (
                <li key={m.Id} data-guia="meta" style={{ "--i": i + 1 } as CSSProperties} className="entra flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center gap-4">
                    <Anillo porcentaje={m.Progreso} className="size-16" />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-semibold" title={m.Nombre}>{m.Nombre}</h3>
                      <p className="truncate text-xl font-semibold tabular-nums">{formatMoney(m.MontoActual)}</p>
                      <p className="truncate text-sm text-muted-foreground tabular-nums">de {formatMoney(m.MontoObjetivo)}</p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 rounded-lg bg-muted px-3 py-2.5 text-sm">
                    {cumplida ? (
                      <p className="flex items-center gap-2 font-medium"><Trophy className="size-4 shrink-0 text-positivo" aria-hidden="true" /> ¡Meta completada!</p>
                    ) : (
                      <p className="flex items-center gap-2 font-medium tabular-nums"><PiggyBank className="size-4 shrink-0" aria-hidden="true" /> Le faltan {formatMoney(resto(m))}</p>
                    )}
                    {m.FechaLimite && !cumplida && (
                      <p className="flex gap-2 text-muted-foreground tabular-nums">
                        <CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        {mensual ? `Aparte ${formatMoney(mensual)} al mes hasta el ${formatDate(m.FechaLimite)}` : `La fecha límite era el ${formatDate(m.FechaLimite)}`}
                      </p>
                    )}
                  </div>

                  <div className="mt-auto flex gap-2">
                    <Button className="h-11 flex-1" disabled={cumplida} onClick={() => setAbono({ abierto: true, meta: m })}>
                      <HandCoins /> Abonar
                    </Button>
                    <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label={`Editar ${m.Nombre}`} onClick={() => setFicha({ abierto: true, meta: m })}>
                      <Pencil />
                    </Button>
                    <Button variant="outline" size="icon" className="size-11 shrink-0 text-destructive hover:text-destructive" aria-label={`Eliminar ${m.Nombre}`} onClick={() => void eliminar(m)}>
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/* ======= Dialogs ======= */}
      <MetaDialog
        meta={ficha.meta}
        open={ficha.abierto}
        onOpenChange={(abierto) => setFicha((f) => ({ ...f, abierto }))}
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