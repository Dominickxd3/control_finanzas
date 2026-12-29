/* Cuanto hay que pagar por cada tarjeta de credito y hasta cuando, segun los gastos registrados. */
import { proximoDia } from "./avisos.js";
import { comercio, leerCuota } from "./documentos.js";
import { parseDate, toDateInputValue } from "./formato.js";
import { esPagoTarjeta } from "./neto.js";

type Tarjeta = { Id: number; Tipo: string; DiaCorte: number | null; DiaPago: number | null };
type Movimiento = { Descripcion?: string | null; Monto: number; Fecha: string | Date; TarjetaId?: number | null; categoria?: { Tipo: string } | null };

export type PeriodoPago = {
  desde: Date;
  cierre: Date;
  vence: Date;
  /** Aun no llega el corte: el monto puede crecer */
  abierto: boolean;
  /** Consumos registrados del periodo */
  consumos: number;
  /** Cuotas que siguen a las ya registradas y todavia no se importan */
  cuotas: { nombre: string; cuota: string; Monto: number }[];
  /** consumos + cuotas */
  total: number;
  /** Pagos de esta tarjeta registrados despues del vencimiento anterior */
  pagado: number;
};

/** Una compra en cuotas y por cual va en el proximo pago */
export type CuotaTarjeta = { nombre: string; n: number; de: number; Monto: number; quedan: number; resta: number; termina: Date };

/**
 * Movimientos vistos desde una tarjeta: lo pagado con una billetera vinculada a ella cuenta como suyo,
 * porque el dinero sale de ahi. El gasto sigue siendo uno solo.
 */
export function conBilleteras<M extends { TarjetaId?: number | null }>(tarjetaId: number, tarjetas: { Id: number; VinculadaId?: number | null }[], movimientos: M[]): M[] {
  const billeteras = new Set(tarjetas.filter((t) => t.VinculadaId === tarjetaId).map((t) => t.Id));
  return billeteras.size ? movimientos.map((m) => (m.TarjetaId && billeteras.has(m.TarjetaId) ? { ...m, TarjetaId: tarjetaId } : m)) : movimientos;
}

/** Billetera con saldo propio: lo gastado con ella y lo que le queda (null si no se anoto su saldo). */
export function saldoBilletera(billetera: { Id: number; Fondos?: number | null }, movimientos: Movimiento[]): { gastado: number; saldo: number | null } {
  const gastado = centimos(movimientos.reduce((s, m) => s + (m.TarjetaId === billetera.Id && m.categoria?.Tipo === "G" ? m.Monto : 0), 0));
  return { gastado, saldo: billetera.Fondos == null ? null : centimos(billetera.Fondos - gastado) };
}

/** Identifica un pago: tarjeta y vencimiento. "3:2027-01-12" */
export const clavePago = (tarjetaId: number, vence: Date) => `${tarjetaId}:${toDateInputValue(vence)}`;

const centimos = (v: number) => Math.round(v * 100) / 100;

/**
 * El proximo pago y, si ese periodo ya cerro, lo que se va juntando para el siguiente.
 * null si no es de credito o le faltan los dias de corte y de pago.
 */
export function porPagar(tarjeta: Tarjeta, movimientos: Movimiento[], ahora: Date): { proximo: PeriodoPago; siguiente: PeriodoPago | null; cuotas: CuotaTarjeta[] } | null {
  const { DiaCorte: corte, DiaPago: pago } = tarjeta;
  if (tarjeta.Tipo !== "C" || !corte || !pago) return null;
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());

  // Cada periodo se identifica por el mes en que cierra: anio * 12 + mes
  const cierre = (p: number) => {
    const [a, m] = [Math.floor(p / 12), p % 12];
    return new Date(a, m, Math.min(corte, new Date(a, m + 1, 0).getDate()));
  };
  const despues = (f: Date) => new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1);
  const vence = (p: number) => proximoDia(pago, despues(cierre(p)));
  const periodo = (f: Date) => {
    const p = f.getFullYear() * 12 + f.getMonth();
    return f > cierre(p) ? p + 1 : p;
  };

  const propios = movimientos.filter((m) => m.TarjetaId === tarjeta.Id && m.categoria?.Tipo === "G").map((m) => {
    const f = parseDate(m.Fecha);
    const fecha = new Date(f.getFullYear(), f.getMonth(), f.getDate());
    return { ...m, fecha, periodo: periodo(fecha), esPago: esPagoTarjeta(m.Descripcion) };
  });
  const compras = propios.filter((m) => !m.esPago);

  // La ultima cuota registrada de cada compra dice cuales faltan
  const planes = new Map<string, { nombre: string; n: number; de: number; periodo: number; Monto: number }>();
  for (const m of compras) {
    const cuota = leerCuota(m.Descripcion ?? "");
    if (!cuota || m.Monto < 0) continue;
    const [n, de] = cuota.split("/").map(Number);
    const nombre = comercio(m.Descripcion ?? "");
    const clave = `${nombre}|${de}|${Math.round(m.Monto)}`;
    if ((planes.get(clave)?.periodo ?? 0) < m.periodo) planes.set(clave, { nombre, n, de, periodo: m.periodo, Monto: m.Monto });
  }

  const armar = (p: number): PeriodoPago => {
    const consumos = centimos(compras.reduce((s, m) => s + (m.periodo === p ? m.Monto : 0), 0));
    const cuotas = [...planes.values()].filter((c) => c.periodo < p && c.n + p - c.periodo <= c.de)
      .map((c) => ({ nombre: c.nombre, cuota: `${c.n + p - c.periodo}/${c.de}`, Monto: c.Monto }));
    const venceAntes = vence(p - 1);
    return {
      desde: despues(cierre(p - 1)), cierre: cierre(p), vence: vence(p), abierto: cierre(p) >= hoy, consumos, cuotas,
      total: centimos(consumos + cuotas.reduce((s, c) => s + c.Monto, 0)),
      pagado: centimos(propios.reduce((s, m) => s + (m.esPago && m.fecha > venceAntes && m.fecha <= vence(p) ? m.Monto : 0), 0)),
    };
  };
  const abierto = periodo(hoy);
  const cerrado = vence(abierto - 1) >= hoy;
  const actual = cerrado ? abierto - 1 : abierto;
  const cuotas = [...planes.values()].map((c) => {
    const n = c.n + Math.max(0, actual - c.periodo);
    const quedan = c.de - n;
    return { nombre: c.nombre, n, de: c.de, Monto: c.Monto, quedan, resta: centimos(c.Monto * quedan), termina: vence(c.periodo + c.de - c.n) };
  }).filter((c) => c.quedan >= 0).sort((a, b) => a.termina.getTime() - b.termina.getTime());
  return { proximo: armar(actual), siguiente: cerrado ? armar(abierto) : null, cuotas };
}
