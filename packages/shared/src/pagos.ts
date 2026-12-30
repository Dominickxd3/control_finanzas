/* Cuanto hay que pagar por cada tarjeta de credito y hasta cuando, segun los gastos registrados. */
import { proximoDia } from "./avisos.js";
import { comercio, leerCuota, type LineaEstado } from "./documentos.js";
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
export type CuotaTarjeta = { nombre: string; n: number; de: number; Monto: number; quedan: number; resta: number; /** Cuando se paga la ultima */ termina: Date };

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

/** La ultima cuota registrada de cada compra, que dice cuales faltan. `periodo`: numero de mes o de estado de cuenta. */
function planesDeCuotas(compras: { Descripcion?: string | null; Monto: number; periodo: number }[]) {
  const planes = new Map<string, { nombre: string; n: number; de: number; periodo: number; Monto: number }>();
  for (const m of compras) {
    const cuota = leerCuota(m.Descripcion ?? "");
    if (!cuota || m.Monto < 0) continue;
    const [n, de] = cuota.split("/").map(Number);
    const nombre = comercio(m.Descripcion ?? "");
    const clave = `${nombre}|${de}|${Math.round(m.Monto)}`;
    if ((planes.get(clave)?.periodo ?? 0) < m.periodo) planes.set(clave, { nombre, n, de, periodo: m.periodo, Monto: m.Monto });
  }
  return planes;
}

/**
 * Lo gastado con la tarjeta en un mes ("2026-11", del 1 al ultimo dia), separado en compras y cuotas.
 * En el mes en curso suma las cuotas que tocan y aun no se registran (`porCargar`); al registrar la real, la suya deja de contarse.
 */
export function gastoDelMes(tarjetaId: number, movimientos: Movimiento[], mes: string, ahora: Date) {
  const numero = (f: Date) => f.getFullYear() * 12 + f.getMonth();
  const [anio, m] = mes.split("-").map(Number);
  const elegido = anio * 12 + m - 1;
  const gastos = movimientos.filter((x) => x.TarjetaId === tarjetaId && x.categoria?.Tipo === "G" && !esPagoTarjeta(x.Descripcion)).map((x) => ({ ...x, periodo: numero(parseDate(x.Fecha)) }));
  const delMes = gastos.filter((x) => x.periodo === elegido);
  const linea = (nombre: string, n: number, de: number, Monto: number) => ({ nombre, n, de, Monto, quedan: de - n, resta: centimos(Monto * (de - n)) });
  const registradas = [...planesDeCuotas(delMes).values()].map((c) => linea(c.nombre, c.n, c.de, c.Monto));
  const faltan = elegido !== numero(ahora) ? [] : [...planesDeCuotas(gastos).values()].filter((c) => c.periodo < elegido && c.n + elegido - c.periodo <= c.de)
    .map((c) => linea(c.nombre, c.n + elegido - c.periodo, c.de, c.Monto));
  const suma = (lista: { Monto: number }[]) => centimos(lista.reduce((t, x) => t + x.Monto, 0));
  const [registrado, porCargar, enCuotas] = [suma(delMes), suma(faltan), suma(registradas)];
  return { total: centimos(registrado + porCargar), compras: centimos(registrado - enCuotas), cuotas: [...registradas, ...faltan], porCargar };
}

/**
 * El proximo pago y, si ese periodo ya cerro, lo que se va juntando para el siguiente.
 * null si no es de credito o le faltan los dias de corte y de pago.
 */
export function porPagar(tarjeta: Tarjeta, movimientos: Movimiento[], ahora: Date): { proximo: PeriodoPago; siguiente: PeriodoPago | null; cuotas: CuotaTarjeta[]; /** Lo que se debe despues del proximo pago: en el mes que sigue y, en cuotas, mas adelante */ luego: { siguiente: number; despues: number } } | null {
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

  const planes = planesDeCuotas(compras);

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
  const enCuotas = [...planes.values()].reduce((s, c) => s + c.Monto * Math.max(0, c.de - c.n - Math.max(0, actual + 1 - c.periodo)), 0);
  return { proximo: armar(actual), siguiente: cerrado ? armar(abierto) : null, cuotas, luego: { siguiente: armar(actual + 1).total, despues: centimos(enCuotas) } };
}

/**
 * Lo consumido de la linea hoy: lo utilizado al cierre segun el estado de cuenta, menos lo pagado y mas lo comprado desde entonces.
 * `indicado`: lo que la persona anoto que pago en ese vencimiento. null si ya cerro otro periodo y falta su estado.
 */
export function consumidoSegunEstado(tarjeta: Tarjeta, movimientos: Movimiento[], estado: LineaEstado, indicado: (vence: Date) => number | undefined, ahora: Date): number | null {
  const { DiaCorte: corte, DiaPago: pago } = tarjeta;
  if (!corte || !pago) return null;
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const cierre = parseDate(estado.hasta);
  const masDias = (n: number) => new Date(cierre.getFullYear(), cierre.getMonth(), cierre.getDate() + n);
  if (cierre > hoy || hoy > proximoDia(corte, masDias(10))) return null;
  const nuevos = movimientos.filter((m) => m.TarjetaId === tarjeta.Id && m.categoria?.Tipo === "G" && toDateInputValue(parseDate(m.Fecha)) > estado.hasta);
  let compras = 0;
  let pagado = 0;
  for (const m of nuevos) {
    if (esPagoTarjeta(m.Descripcion)) { pagado += m.Monto; continue; }
    const [n, de] = (leerCuota(m.Descripcion ?? "") ?? "1/1").split("/").map(Number);
    if (n === 1) compras += m.Monto * de; // una compra en cuotas ocupa la linea completa; las siguientes ya estaban
  }
  const vence = proximoDia(pago, masDias(1));
  const anotado = indicado(vence);
  if (anotado != null) {
    const descontados = [...estado.pagos, estado.pagos.reduce((s, v) => s + v, 0)];
    pagado = descontados.some((v) => Math.abs(v - anotado) < 0.015) ? 0 : anotado;
  } else if (!pagado && hoy > vence) {
    if (estado.total == null) return null;
    pagado = estado.total; // ya vencio: se da por pagado, como en el resto de la app
  }
  return Math.max(0, centimos(estado.utilizada - pagado + compras));
}
