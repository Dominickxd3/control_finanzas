/* Calculo del reporte: lo mismo que se ve en pantalla es lo que sale en Excel, en PDF y en el bot de Telegram. */
import { formatDate, parseDate, toDateInputValue } from "./formato.js";

type Tarjeta = { Id: number; Banco: string; Alias: string; Ultimos4?: string | null };
type Transaccion = { Monto: number; Fecha: string | Date; Descripcion?: string | null; Motivo?: string | null; TarjetaId?: number | null; categoria?: { Nombre: string; Tipo: string } | null };
const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** "Interbank •• 0937"; una billetera, "Yape" o "Yape · PERSONAL" */
export const nombreTarjeta = (t: Omit<Tarjeta, "Id">) =>
  t.Ultimos4 ? `${t.Banco} •• ${t.Ultimos4}` : normalizar(t.Alias) === normalizar(t.Banco) ? t.Banco : `${t.Banco} · ${t.Alias}`;

export type FilaReporte = { fecha: string; descripcion: string; categoria: string; tipo: "Ingreso" | "Gasto"; medio: string; monto: number };
export type Grupo = { nombre: string; total: number; cuantos: number };
export type Reporte = { desde: string; hasta: string; filas: FilaReporte[]; ingresos: number; gastos: number; balance: number; categorias: Grupo[]; medios: Grupo[] };

export const EFECTIVO = "Efectivo u otro medio";
const centimos = (n: number) => Math.round(n * 100) / 100;

export function agrupar(filas: FilaReporte[], de: (f: FilaReporte) => string): Grupo[] {
  const m = new Map<string, Grupo>();
  for (const f of filas) {
    const g = m.get(de(f)) ?? { nombre: de(f), total: 0, cuantos: 0 };
    m.set(g.nombre, { ...g, total: centimos(g.total + f.monto), cuantos: g.cuantos + 1 });
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

/** Un dia o un mes del grafico, con lo gastado por categoria (la mayor primero) */
export type Tramo = { clave: string; nombre: string; corto: string; total: number; partes: Grupo[] };

/** La clave del tramo es el comienzo de la fecha: "2026-11-05" o "2026-11". Hasta 62 dias se ve por dia; mas, por mes. */
export function porTiempo(gastos: FilaReporte[], desde: string, hasta: string): Tramo[] {
  const [a, b] = [parseDate(desde), parseDate(hasta)];
  const porDia = (b.getTime() - a.getTime()) / 86_400_000 < 62;
  const largo = porDia ? 10 : 7;
  const grupos = new Map<string, FilaReporte[]>();
  for (const g of gastos) {
    const clave = g.fecha.slice(0, largo);
    grupos.set(clave, [...(grupos.get(clave) ?? []), g]);
  }
  const tramos: Tramo[] = [];
  for (let f = porDia ? a : new Date(a.getFullYear(), a.getMonth(), 1); f <= b; f = porDia ? new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1) : new Date(f.getFullYear(), f.getMonth() + 1, 1)) {
    const clave = toDateInputValue(f).slice(0, largo);
    const partes = agrupar(grupos.get(clave) ?? [], (x) => x.categoria);
    tramos.push({
      clave, partes, total: centimos(partes.reduce((s, p) => s + p.total, 0)),
      nombre: porDia ? formatDate(f) : f.toLocaleDateString("es-PE", { month: "long", year: "numeric" }),
      corto: porDia ? String(f.getDate()) : f.toLocaleDateString("es-PE", { month: "short" }),
    });
  }
  return tramos;
}

/** El mismo tramo justo antes, para comparar. Si el periodo sigue en curso, solo hasta el dia equivalente. */
export function periodoAnterior(desde: string, hasta: string, hoy: string): [string, string] {
  const [a, b] = [parseDate(desde), parseDate(hasta)];
  const enCurso = hoy >= desde && hoy < hasta;
  const fin = enCurso ? parseDate(hoy) : b;
  const mesesEnteros = a.getDate() === 1 && new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).getDate() === 1;
  if (!mesesEnteros) {
    const dias = Math.round((fin.getTime() - a.getTime()) / 86_400_000) + 1;
    const mover = (f: Date, n: number) => toDateInputValue(new Date(f.getFullYear(), f.getMonth(), f.getDate() - n));
    return [mover(a, dias), mover(a, 1)];
  }
  const meses = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1;
  const ultimo = new Date(fin.getFullYear(), fin.getMonth() - meses + 1, 0).getDate();
  return [
    toDateInputValue(new Date(a.getFullYear(), a.getMonth() - meses, 1)),
    toDateInputValue(new Date(fin.getFullYear(), fin.getMonth() - meses, enCurso ? Math.min(fin.getDate(), ultimo) : ultimo)),
  ];
}

/** Fechas AAAA-MM-DD, ambas incluidas. */
export function armarReporte(transacciones: Transaccion[], tarjetas: Tarjeta[], desde: string, hasta: string): Reporte {
  const nombres = new Map(tarjetas.map((t) => [t.Id, nombreTarjeta(t)]));
  const filas = transacciones
    .map((t): FilaReporte => {
      const ingreso = t.categoria?.Tipo === "I";
      return {
        fecha: toDateInputValue(t.Fecha),
        descripcion: [t.Descripcion, t.Motivo].filter(Boolean).join(" · "),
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

export function variacion(actual: number, anterior: number): number | null {
  if (!anterior) return null;
  return Math.round(((actual - anterior) / Math.abs(anterior)) * 100);
}
