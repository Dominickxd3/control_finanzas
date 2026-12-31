import { useEffect, useMemo, useState } from "react";
import { Loader2, Tags } from "lucide-react";
import { toast } from "sonner";
import { porClasificar } from "@cf/shared";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { sinClasificar } from "@/lib/categorias";
import { mensajeError, useRefrescar } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import type { Categoria, Tarjeta, Transaccion } from "@/lib/types";

type Eleccion = { marcado: boolean; categoriaId: string };
const contar = (n: number) => `${n} gasto${n === 1 ? "" : "s"}`;

/** Avisa cuando hay gastos en "Otros gastos" cuyo motivo ya dice la categoria, y los pasa juntos tras revisarlos. */
export function ClasificarGastos({ transacciones, categorias, tarjetas, solo }: { transacciones: Transaccion[]; categorias: Categoria[]; tarjetas: Tarjeta[]; /** Los de la tarjeta elegida */ solo?: { nombre: string; Ids: Set<number> } }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [elecciones, setElecciones] = useState<Eleccion[]>([]);
  const todos = useMemo(() => porClasificar(transacciones, categorias, tarjetas.filter((t) => t.Tipo === "B").map((t) => t.Id)), [transacciones, categorias, tarjetas]);
  // Se agrupa con todo, para reconocer los parecidos, y luego se deja solo lo de esa tarjeta
  const grupos = useMemo(() => {
    if (!solo) return todos;
    const montos = new Map(transacciones.map((t) => [t.Id, t.Monto]));
    return todos.flatMap((g) => {
      const Ids = g.Ids.filter((id) => solo.Ids.has(id));
      return Ids.length ? [{ ...g, Ids, Total: Ids.reduce((s, id) => s + (montos.get(id) ?? 0), 0) }] : [];
    });
  }, [todos, solo, transacciones]);
  // Si los datos se actualizan con la ventana abierta, la lista que se esta revisando no cambia
  const [lista, setLista] = useState(grupos);

  useEffect(() => {
    if (!abierto) return;
    setLista(grupos);
    // Lo supuesto empieza sin marcar: lo decide la persona
    setElecciones(grupos.map((g) => ({ marcado: !!g.CategoriaId && !g.Supuesto, categoriaId: String(g.CategoriaId ?? "") })));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, [abierto]);

  const listos = grupos.filter((g) => g.CategoriaId).reduce((s, g) => s + g.Ids.length, 0);
  if (!listos && !abierto) return null;

  const opciones = categorias.filter((c) => c.Tipo === "G" && !sinClasificar(c));
  const elegidos = lista.filter((_, i) => elecciones[i]?.marcado && elecciones[i].categoriaId);
  const cuantos = elegidos.reduce((s, g) => s + g.Ids.length, 0);
  const cambiar = (i: number, e: Partial<Eleccion>) => setElecciones((l) => l.map((x, j) => (j === i ? { ...x, ...e } : x)));

  async function guardar() {
    setGuardando(true);
    let hechos = 0;
    try {
      for (const g of elegidos) {
        const CategoriaId = Number(elecciones[lista.indexOf(g)].categoriaId);
        // En grupos, por el limite de la API
        for (let i = 0; i < g.Ids.length; i += 1000) {
          const r = await apiRequest<{ clasificados: number }>("/transacciones/clasificar", { method: "POST", token, body: { Ids: g.Ids.slice(i, i + 1000), CategoriaId, ...(g.Supuesto ? { Motivo: g.Motivo } : {}) } });
          hechos += r.clasificados;
        }
      }
      toast.success(hechos === 1 ? "1 gasto clasificado" : `${hechos} gastos clasificados`);
      setAbierto(false);
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo clasificar"), hechos ? { description: `Se clasificaron ${hechos} de ${cuantos}.` } : undefined);
      setAbierto(false); // lo que falto vuelve a salir en la lista
    } finally {
      await refrescar("transacciones");
      setGuardando(false);
    }
  }

  const fila = (i: number) => {
    const g = lista[i];
    const e = elecciones[i];
    if (!e) return null;
    return (
      <li key={i} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
        <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
          <input type="checkbox" checked={e.marcado} disabled={guardando || !e.categoriaId} onChange={(x) => cambiar(i, { marcado: x.target.checked })} className="size-5 shrink-0 accent-primary" />
          <span className="min-w-0">
            <span className="block font-medium break-words">{g.Motivo}</span>
            <span className="block text-sm text-muted-foreground tabular-nums">{contar(g.Ids.length)} · {formatMoney(g.Total)}</span>
          </span>
        </label>
        <select aria-label={`Categoría de ${g.Motivo}`} value={e.categoriaId} disabled={guardando} onChange={(x) => cambiar(i, { categoriaId: x.target.value, marcado: !!x.target.value })}
          className="h-11 min-w-0 rounded-lg border border-border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-44 md:text-sm">
          <option value="">Otros gastos</option>
          {opciones.map((c) => <option key={c.Id} value={c.Id}>{c.Nombre}</option>)}
        </select>
      </li>
    );
  };
  const indices = lista.map((_, i) => i);
  const supuestos = indices.filter((i) => lista[i].Supuesto);

  return (
    <>
      <Card className="flex-row flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p className="flex min-w-0 items-center gap-3"><Tags className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" /> <span className="min-w-0">{contar(listos)} de «Otros gastos» {listos === 1 ? "puede" : "pueden"} tener su categoría{solo && ` · ${solo.nombre}`}</span></p>
        <Button variant="outline" className="h-11 px-5 max-sm:w-full" onClick={() => setAbierto(true)}>Clasificar</Button>
      </Card>
      <Dialog open={abierto} onOpenChange={(a) => !guardando && setAbierto(a)}>
        <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Clasificar gastos</DialogTitle>
            <DialogDescription>Según el motivo que usted escribió, en todos los meses{solo && ` · ${solo.nombre}`}.</DialogDescription>
          </DialogHeader>
          <ul className="divide-y divide-border">{indices.filter((i) => !lista[i].Supuesto).map(fila)}</ul>
          {supuestos.length > 0 && (
            <section aria-labelledby="supuestos">
              <h3 id="supuestos" className="font-semibold">Sin motivo, parecidos a esos</h3>
              <p className="text-sm text-muted-foreground">Misma persona o mismo monto. Si los marca, también se les pone el motivo.</p>
              <ul className="divide-y divide-border">{supuestos.map(fila)}</ul>
            </section>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-12 sm:flex-1" disabled={guardando} onClick={() => setAbierto(false)}>Cancelar</Button>
            <Button className="h-12 sm:flex-1" disabled={guardando || !cuantos} onClick={() => void guardar()}>{guardando && <Loader2 className="animate-spin" />} {cuantos ? `Clasificar ${cuantos}` : "Clasificar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
