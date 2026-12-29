/* Sueldo neto y consumo por tarjeta. Los usan la web y la API. */
import { proximoDia } from "./avisos.js";
import { parseDate } from "./formato.js";

export type Descuento = { Nombre: string; Monto: number };

const centimos = (v: number) => Math.round(v * 100) / 100;

export const totalDescuentos = (descuentos: Descuento[] = []) => centimos(descuentos.reduce((s, d) => s + d.Monto, 0));

/** Lo que queda del sueldo despues de los descuentos. */
export const sueldoNeto = (sueldo: number, descuentos: Descuento[] = []) => centimos(sueldo - totalDescuentos(descuentos));

/** "2026-12" en hora local */
export const claveMes = (f: Date) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`;

type Movimiento = { Monto: number; Fecha: string | Date; TarjetaId?: number | null; categoria?: { Tipo: string } | null };

/**
 * Gastos pagados con la tarjeta en el periodo abierto: desde el dia siguiente al ultimo
 * corte hasta el proximo corte. Sin dia de corte (o en debito), el mes en curso.
 */
export function consumoTarjeta(tarjeta: { Id: number; DiaCorte: number | null }, movimientos: Movimiento[], ahora: Date) {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  let desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  let hasta = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
  if (tarjeta.DiaCorte) {
    hasta = proximoDia(tarjeta.DiaCorte, hoy);
    const ultimo = new Date(hasta.getFullYear(), hasta.getMonth(), 0).getDate(); // ultimo dia del mes anterior
    desde = new Date(hasta.getFullYear(), hasta.getMonth() - 1, Math.min(tarjeta.DiaCorte, ultimo) + 1);
  }
  let total = 0;
  for (const m of movimientos) {
    if (m.TarjetaId !== tarjeta.Id || m.categoria?.Tipo !== "G") continue;
    const f = parseDate(m.Fecha);
    const dia = new Date(f.getFullYear(), f.getMonth(), f.getDate());
    if (dia >= desde && dia <= hasta) total += m.Monto;
  }
  return { total: centimos(total), desde };
}
