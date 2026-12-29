/* Calculo del reporte: lo mismo que se ve en pantalla es lo que sale en Excel y PDF. */
import { toDateInputValue } from "@/lib/format";
import { nombreTarjeta } from "@/lib/bancos";
import type { Tarjeta, Transaccion } from "@/lib/types";

export type FilaReporte = { fecha: string; descripcion: string; categoria: string; tipo: "Ingreso" | "Gasto"; medio: string; monto: number };
export type Grupo = { nombre: string; total: number; cuantos: number };
export type Reporte = { desde: string; hasta: string; filas: FilaReporte[]; ingresos: number; gastos: number; balance: number; categorias: Grupo[]; medios: Grupo[] };

export const EFECTIVO = "Efectivo u otro medio";
const centimos = (n: number) => Math.round(n * 100) / 100;

function agrupar(filas: FilaReporte[], de: (f: FilaReporte) => string): Grupo[] {
  const m = new Map<string, Grupo>();
  for (const f of filas) {
    const g = m.get(de(f)) ?? { nombre: de(f), total: 0, cuantos: 0 };
    m.set(g.nombre, { ...g, total: centimos(g.total + f.monto), cuantos: g.cuantos + 1 });
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

/** Fechas AAAA-MM-DD, ambas incluidas. */
export function armarReporte(transacciones: Transaccion[], tarjetas: Tarjeta[], desde: string, hasta: string): Reporte {
  const nombres = new Map(tarjetas.map((t) => [t.Id, nombreTarjeta(t)]));
  const filas = transacciones
    .map((t): FilaReporte => {
      const ingreso = t.categoria?.Tipo === "I";
      return {
        fecha: toDateInputValue(t.Fecha),
        descripcion: t.Descripcion ?? "",
        categoria: t.categoria?.Nombre ?? "Sin categoría",
        tipo: ingreso ? "Ingreso" : "Gasto",
        medio: ingreso ? "" : (nombres.get(t.TarjetaId ?? 0) ?? EFECTIVO),
        monto: t.Monto,
      };
    })
    .filter((f) => f.fecha >= desde && f.fecha <= hasta)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const suma = (tipo: FilaReporte["tipo"]) => centimos(filas.reduce((s, f) => s + (f.tipo === tipo ? f.monto : 0), 0));
  const [ingresos, gastos] = [suma("Ingreso"), suma("Gasto")];
  const soloGastos = filas.filter((f) => f.tipo === "Gasto");
  return { desde, hasta, filas, ingresos, gastos, balance: centimos(ingresos - gastos), categorias: agrupar(soloGastos, (f) => f.categoria), medios: agrupar(soloGastos, (f) => f.medio) };
}
