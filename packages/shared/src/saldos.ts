import { conBilleteras, saldoBilletera } from "./pagos.js";
import type { MovimientoInterno } from "./conciliacion.js";

type Medio = { Id: number; Tipo: string; Moneda?: string; VinculadaId?: number | null; Fondos?: number | null };
type Movimiento = { TarjetaId?: number | null; Monto: number; Fecha: string; categoria?: { Tipo: string } | null };
const centimos = (v: number) => Math.round(v * 100) / 100;

/**
 * Cuanto tiene: el ultimo saldo de cada estado de cuenta, mas lo que entro y menos lo que salio despues, y el saldo propio de sus billeteras.
 * `desde`: la fecha del saldo mas antiguo que se uso. `sinSaldo`: cuentas de las que aun no se sabe. total null: no se sabe de ninguna.
 */
export function saldoEnCuentas(
  tarjetas: Medio[], movimientos: Movimiento[], internos: Record<number, MovimientoInterno[]>, estados: Record<number, { cierres: { hasta: string; total: number | null }[] }>,
): { total: number | null; desde: string | null; sinSaldo: number[] } {
  let total: number | null = null;
  let desde: string | null = null;
  const sinSaldo: number[] = [];
  for (const t of tarjetas) {
    if (t.Tipo === "B" && !t.VinculadaId) {
      const { saldo } = saldoBilletera(t, movimientos as Parameters<typeof saldoBilletera>[1]);
      if (saldo !== null) total = (total ?? 0) + Math.max(0, saldo);
    }
    if (t.Tipo !== "D" || (t.Moneda ?? "PEN") !== "PEN") continue;
    const ultimo = (estados[t.Id]?.cierres ?? []).reduce<{ hasta: string; total: number } | null>((m, { hasta, total }) => (total !== null && (!m || hasta > m.hasta) ? { hasta, total } : m), null);
    if (!ultimo) { sinSaldo.push(t.Id); continue; }
    let saldo = ultimo.total;
    for (const m of conBilleteras(t.Id, tarjetas, movimientos)) if (m.TarjetaId === t.Id && m.Fecha.slice(0, 10) > ultimo.hasta) saldo += m.categoria?.Tipo === "I" ? m.Monto : -m.Monto;
    for (const m of internos[t.Id] ?? []) if (m.Fecha.slice(0, 10) > ultimo.hasta) saldo += m.tipo === "saca" ? m.Monto : -m.Monto;
    total = (total ?? 0) + saldo;
    if (!desde || ultimo.hasta < desde) desde = ultimo.hasta;
  }
  return { total: total === null ? null : centimos(total), desde, sinSaldo };
}
