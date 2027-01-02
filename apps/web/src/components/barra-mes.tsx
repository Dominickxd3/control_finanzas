import type { CSSProperties } from "react";
import { formatMoney } from "@/lib/format";

/* Monto exacto sobre la barra de un mes, siempre echado. En columnas muy angostas (doce meses en el celular) solo lo lleva el mes elegido.
   La columna lleva la clase `@container` y la barra, ALTO_BARRA con `parte()`. */

/** Deja sitio para el monto */
export const ALTO_BARRA = "h-[calc((100%-1.5rem)*var(--parte))]";
export const parte = (total: number, mayor: number) => ({ "--parte": Math.max(0, total) / mayor }) as CSSProperties;

export function MontoBarra({ total, fuerte }: { total: number; fuerte: boolean }) {
  return (
    <span className={`shrink-0 text-[11px] leading-4 tracking-tight whitespace-nowrap @min-[4rem]:text-xs @min-[4rem]:tracking-normal ${fuerte ? "font-semibold text-foreground" : "text-muted-foreground @max-[2.6rem]:hidden"}`}>
      {formatMoney(total).replace(/S\/\s/, "")}
    </span>
  );
}
