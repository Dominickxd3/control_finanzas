import { useEffect, useMemo, useState } from "react";
import { importarSchema, leerEstado, sugerirCategoria, yaRegistrados, type Consumo, type Linea } from "@cf/shared";
import { Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Estado } from "@/components/comun";
import { SubirPdf } from "@/components/subir-pdf";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { nombreTarjeta } from "@/lib/bancos";
import { mensajeError, useCategorias, useRefrescar, useTransacciones } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import type { Tarjeta } from "@/lib/types";
import { validar } from "@/lib/validar";

type Fila = Consumo & { id: number; elegido: boolean; repetido: boolean; categoriaId: string; monto: string };

/** Lee el estado de cuenta, deja revisar la lista y guarda solo lo marcado. */
export function ImportarEstado({ tarjeta, onCerrar }: { tarjeta: Tarjeta | null; onCerrar: () => void }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const { data: categorias = [] } = useCategorias();
  const { data: movimientos } = useTransacciones();
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [ultimos4, setUltimos4] = useState<string | null>(null);
  const [vacio, setVacio] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    setFilas(null);
    setUltimos4(null);
    setVacio(false);
  }, [tarjeta]);

  function recibir(lineas: Linea[]) {
    const { consumos, ultimos4: leidos } = leerEstado(lineas);
    setVacio(consumos.length === 0);
    if (!consumos.length) return;
    const repetidos = yaRegistrados(consumos, movimientos ?? []);
    setUltimos4(leidos);
    setFilas(consumos.map((c, id) => ({
      ...c,
      id,
      repetido: repetidos.has(id),
      elegido: c.tipo !== "abono" && c.Moneda === "PEN" && !repetidos.has(id),
      categoriaId: String(sugerirCategoria(c.Descripcion, categorias, movimientos)?.Id ?? ""),
      monto: c.Moneda === "PEN" ? String(c.Monto) : "",
    })));
  }

  const cambiar = (id: number, dato: Partial<Fila>) => setFilas((l) => l && l.map((f) => (f.id === id ? { ...f, ...dato } : f)));
  const elegidas = useMemo(() => filas?.filter((f) => f.elegido) ?? [], [filas]);
  const total = elegidas.reduce((s, f) => s + (Number(f.monto) || 0), 0);
  const gastos = categorias.filter((c) => c.Tipo === "G");

  async function guardar() {
    if (!tarjeta) return;
    const incompleta = elegidas.find((f) => !Number(f.monto) || !f.categoriaId);
    if (incompleta) return void toast.error(`Complete el monto en soles y la categoría de "${incompleta.Descripcion}"`);
    const datos = validar(importarSchema, {
      TarjetaId: tarjeta.Id,
      Movimientos: elegidas.map((f) => ({ CategoriaId: Number(f.categoriaId), Monto: Number(f.monto), Fecha: f.Fecha, Descripcion: f.Descripcion })),
    });
    if (!datos) return;
    setGuardando(true);
    try {
      await apiRequest("/transacciones/importar", { method: "POST", body: datos, token });
      await refrescar("transacciones");
      toast.success(`${datos.Movimientos.length} gasto${datos.Movimientos.length === 1 ? "" : "s"} registrado${datos.Movimientos.length === 1 ? "" : "s"}`);
      onCerrar();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo registrar"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={!!tarjeta} onOpenChange={(a) => !a && !guardando && onCerrar()}>
      <DialogContent className={`flex max-h-[92dvh] flex-col overflow-hidden ${filas ? "sm:max-w-3xl" : "sm:max-w-md"}`}>
        <DialogHeader>
          <DialogTitle>{filas ? "Revise sus consumos" : "Importar estado de cuenta"}</DialogTitle>
          <DialogDescription>
            {tarjeta && nombreTarjeta(tarjeta)} · {filas ? "Marque solo lo que quiera registrar como gasto." : "Podrá revisar todo antes de guardar."}
          </DialogDescription>
        </DialogHeader>

        {!filas ? (
          <>
            {movimientos && categorias.length > 0 ? <SubirPdf onLineas={recibir} /> : <p className="py-8 text-center text-sm text-muted-foreground">Cargando sus movimientos...</p>}
            {vacio && <p role="alert" className="text-sm text-destructive">No se encontraron consumos en este archivo. Verifique que sea el estado de cuenta con el detalle de movimientos.</p>}
          </>
        ) : (
          <>
            {ultimos4 && tarjeta && ultimos4 !== tarjeta.Ultimos4 && (
              <p role="alert" className="flex gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
                El archivo menciona la tarjeta •• {ultimos4}, pero eligió la •• {tarjeta.Ultimos4}.
              </p>
            )}
            <ul aria-label="Consumos encontrados" className="-mx-1 min-h-0 flex-1 divide-y divide-border overflow-y-auto px-1">
              {filas.map((f) => (
                <li key={f.id} className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 py-3 sm:grid-cols-[auto_minmax(0,1fr)_11rem_8rem] sm:items-center ${f.elegido ? "" : "text-muted-foreground"}`}>
                  <label className="flex size-11 cursor-pointer items-center justify-center">
                    <input type="checkbox" checked={f.elegido} onChange={(e) => cambiar(f.id, { elegido: e.target.checked })} aria-label={`Registrar ${f.Descripcion}`} className="size-5 accent-primary" />
                  </label>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={f.Descripcion}>{f.Descripcion}</p>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                      {formatDate(f.Fecha)}
                      {f.repetido && <Estado tono="neutro">Ya registrado</Estado>}
                      {f.tipo === "abono" && <Estado tono="bien">Pago o devolución</Estado>}
                      {f.tipo === "cargo" && <Estado tono="mal">Interés o comisión</Estado>}
                      {f.cuota && <Estado tono="neutro">Cuota {f.cuota}</Estado>}
                      {f.Moneda === "USD" && <Estado tono="neutro">US$ {f.Monto.toFixed(2)}</Estado>}
                    </p>
                  </div>
                  <select aria-label={`Categoría de ${f.Descripcion}`} value={f.categoriaId} disabled={!f.elegido} onChange={(e) => cambiar(f.id, { categoriaId: e.target.value })}
                    className="col-start-2 h-11 w-full min-w-0 rounded-lg border border-border bg-card px-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:col-start-auto md:text-sm">
                    <option value="">Categoría</option>
                    {gastos.map((c) => <option key={c.Id} value={c.Id}>{c.Nombre}</option>)}
                  </select>
                  <Input aria-label={`Monto en soles de ${f.Descripcion}`} type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="En soles" value={f.monto} disabled={!f.elegido}
                    onChange={(e) => cambiar(f.id, { monto: e.target.value })}
                    className="col-start-2 h-11 text-right font-semibold tabular-nums [appearance:textfield] sm:col-start-auto [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                </li>
              ))}
            </ul>
            <DialogFooter className="flex-row flex-wrap items-center gap-2 border-t border-border pt-4 max-sm:[&>button]:flex-1 max-sm:[&>button]:px-3">
              <p aria-live="polite" className="basis-full text-sm tabular-nums sm:flex-1 sm:basis-auto">
                <strong className="font-semibold">{formatMoney(total)}</strong> <span className="text-muted-foreground">en {elegidas.length} de {filas.length}</span>
              </p>
              <Button type="button" variant="outline" className="h-11 px-5" disabled={guardando} onClick={() => setFilas(null)}>Otro archivo</Button>
              <Button type="button" className="h-11 px-5" disabled={guardando || !elegidas.length} onClick={() => void guardar()}>
                {guardando && <Loader2 className="animate-spin" />} Registrar gastos
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
