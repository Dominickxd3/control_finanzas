import type { TipoBoleta } from "@cf/shared";
import type { Boleta } from "@/lib/types";

/** `categoria` es la del ingreso que registra; `relleno`, su color en los graficos */
export const TIPOS: Record<TipoBoleta, { nombre: string; categoria: string; relleno: string }> = {
  M: { nombre: "Sueldo", categoria: "Sueldo", relleno: "bg-sueldo" },
  G: { nombre: "Gratificación", categoria: "Gratificacion", relleno: "bg-gratificacion" },
  C: { nombre: "CTS", categoria: "CTS", relleno: "bg-cts" },
};
export const tipoDe = (b: { Tipo?: TipoBoleta }): TipoBoleta => b.Tipo ?? "M";
export const claveBoleta = (b: { Tipo?: TipoBoleta; Mes: string }) => `${b.Mes}${tipoDe(b)}`;

export const nombreMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  const s = new Date(a, m - 1, 1).toLocaleDateString("es-PE", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const nombreBoleta = (b: { Tipo?: TipoBoleta; Mes: string }) => (tipoDe(b) === "M" ? nombreMes(b.Mes) : `${TIPOS[tipoDe(b)].nombre} de ${nombreMes(b.Mes).toLowerCase()}`);

export const sumaNeto = (lista: Boleta[]) => Math.round(lista.reduce((s, b) => s + b.Neto, 0) * 100) / 100;
