import { proximoDia } from "@cf/shared";
import type { Periodo } from "@/lib/ui-store";

/** Rango del periodo en curso y del mismo tramo anterior (hasta el dia equivalente). */
export function rango(periodo: Periodo, hoy: Date): Record<"actual" | "anterior", [Date, Date]> {
  const y = hoy.getFullYear();
  const m = hoy.getMonth();
  const d = hoy.getDate();
  const fin = (a: number, mes: number, dia: number) => new Date(a, mes, dia, 23, 59, 59);
  if (periodo === "week") {
    return {
      actual: [new Date(y, m, d - 6), fin(y, m, d)],
      anterior: [new Date(y, m, d - 13), fin(y, m, d - 7)],
    };
  }
  if (periodo === "year") {
    const ultimo = new Date(y - 1, m + 1, 0).getDate();
    return {
      actual: [new Date(y, 0, 1), fin(y, 11, 31)],
      anterior: [new Date(y - 1, 0, 1), fin(y - 1, m, Math.min(d, ultimo))],
    };
  }
  const ultimo = new Date(y, m, 0).getDate();
  return {
    actual: [new Date(y, m, 1), new Date(y, m + 1, 0, 23, 59, 59)],
    anterior: [new Date(y, m - 1, 1), fin(y, m - 1, Math.min(d, ultimo))],
  };
}

export { proximoDia };

export const proximaFecha = (dia: number) =>
  proximoDia(dia).toLocaleDateString("es-PE", { day: "2-digit", month: "short" });

/** Variacion porcentual; null si no hay base para comparar. */
export function variacion(actual: number, anterior: number): number | null {
  if (!anterior) return null;
  return Math.round(((actual - anterior) / Math.abs(anterior)) * 100);
}
