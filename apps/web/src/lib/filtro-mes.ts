import { useMemo, useState } from "react";
import { claveMes } from "@cf/shared";

import { parseDate } from "@/lib/format";

/* Filtro por mes y año que comparten Transacciones y Reportes. */

const PRIMER_ANIO = 2025;
const NOMBRES = Array.from({ length: 12 }, (_, i) => {
  const s = new Date(2025, i, 1).toLocaleDateString("es-PE", { month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
});
export const mesDe = (t: { Fecha: string }) => claveMes(parseDate(t.Fecha));

/** Empieza en el mes en curso y ofrece desde enero de 2025 hasta hoy, mas lo que tenga movimientos fuera de ese rango. */
export function useFiltroMes(transacciones: { Fecha: string }[], /** "2026-11" o "2026-", para no empezar en el mes en curso */ inicial?: string) {
  const mesActual = claveMes(new Date());
  // Sin elegir nada es el mes en curso, asi que cambia solo al empezar otro mes. Mes "" es todo el anio
  const [elegido, setElegido] = useState<{ anio: string; mes: string } | null>(inicial && inicial !== mesActual ? { anio: inicial.slice(0, 4), mes: inicial.slice(5) } : null);
  const { anio, mes } = elegido ?? { anio: mesActual.slice(0, 4), mes: mesActual.slice(5) };
  const conDatos = useMemo(() => new Set(transacciones.map(mesDe)), [transacciones]);
  const desde2025 = Array.from({ length: Number(mesActual.slice(0, 4)) - PRIMER_ANIO + 1 }, (_, i) => String(PRIMER_ANIO + i));
  const anios = [...new Set([...desde2025, ...[...conDatos].map((m) => m.slice(0, 4))])].sort().reverse();
  const mesesDe = (a: string) =>
    NOMBRES.map((nombre, i) => ({ nombre, valor: String(i + 1).padStart(2, "0") }))
      .filter(({ valor }) => `${a}-${valor}` <= mesActual || conDatos.has(`${a}-${valor}`));
  const elegir = (a: string, m: string) => {
    const valido = mesesDe(a).some((x) => x.valor === m) ? m : "";
    setElegido(`${a}-${valido}` === mesActual ? null : { anio: a, mes: valido });
  };
  return {
    anio, mes, anios, meses: mesesDe(anio), elegir,
    /** "2026-12", o "2026-" si es todo el anio */
    clave: `${anio}-${mes}`,
    esActual: `${anio}-${mes}` === mesActual,
    /** "Diciembre de 2026", o "" si es todo el anio */
    nombre: mes ? `${NOMBRES[Number(mes) - 1]} de ${anio}` : "",
  };
}
