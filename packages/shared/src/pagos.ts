/* Cuanto hay que pagar por cada tarjeta de credito y hasta cuando, segun los gastos registrados. */
import { proximoDia } from "./avisos.js";
import { comercio, leerCuota, type LineaEstado } from "./documentos.js";
import { parseDate, toDateInputValue } from "./formato.js";
import { esPagoTarjeta } from "./neto.js";

type Tarjeta = { Id: number; Tipo: string; DiaCorte: number | null; DiaPago: number | null };
type Movimiento = { Id?: number; Descripcion?: string | null; Monto: number; Fecha: string | Date; Hora?: string | null; TarjetaId?: number | null; categoria?: { Tipo: string } | null };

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
  /** consumos + cuotas o, si se subio su estado de cuenta, lo que dice el banco */
  total: number;
  /** El total es el del banco: ya trae descontado lo pagado antes del cierre */
  delBanco: boolean;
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

type Plan = { nombre: string; n: number; de: number; periodo: number; Monto: number; /** Si se adelanto: lo que valia la cuota */ antes?: number };

/** La ultima cuota registrada de cada compra, que dice cuales faltan. `periodo`: numero de mes o de estado de cuenta. */
function planesDeCuotas(compras: { Descripcion?: string | null; Monto: number; periodo: number }[]) {
  const planes = new Map<string, Plan>();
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
 * `adelantadas`: las de porPagar, para que su cuota sea la misma en todas partes.
 */
export function gastoDelMes(tarjetaId: number, movimientos: Movimiento[], mes: string, ahora: Date, adelantadas: Plan[] = []) {
  const numero = (f: Date) => f.getFullYear() * 12 + f.getMonth();
  const [anio, m] = mes.split("-").map(Number);
  const elegido = anio * 12 + m - 1;
  const gastos = movimientos.filter((x) => x.TarjetaId === tarjetaId && x.categoria?.Tipo === "G" && !esPagoTarjeta(x.Descripcion)).map((x) => ({ ...x, periodo: numero(parseDate(x.Fecha)) }));
  const delMes = gastos.filter((x) => x.periodo === elegido);
  const linea = (nombre: string, n: number, de: number, Monto: number) => ({ nombre, n, de, Monto, quedan: de - n, resta: centimos(Monto * (de - n)) });
  const registradas = [...planesDeCuotas(delMes).values()].map((c) => linea(c.nombre, c.n, c.de, c.Monto));
  const faltan = elegido !== numero(ahora) ? [] : [...planesDeCuotas(gastos).values()]
    .map((c) => [...adelantadas].reverse().find((a) => a.nombre === c.nombre && a.de === c.de && a.antes === c.Monto && a.periodo >= c.periodo) ?? c)
    .filter((c) => c.periodo < elegido && c.n + elegido - c.periodo <= c.de)
    .map((c) => linea(c.nombre, c.n + elegido - c.periodo, c.de, c.Monto));
  const suma = (lista: { Monto: number }[]) => centimos(lista.reduce((t, x) => t + x.Monto, 0));
  const [registrado, porCargar, enCuotas] = [suma(delMes), suma(faltan), suma(registradas)];
  return { total: centimos(registrado + porCargar), compras: centimos(registrado - enCuotas), cuotas: [...registradas, ...faltan], porCargar };
}

/** Cierres leidos de los estados de cuenta: el dia y el total del banco. Algunos no traen el total y si la linea usada, con los pagos que ya restaron */
export type CierreLeido = { hasta: string; total: number | null; utilizada?: number; descontados?: number[] };
/** Lo comprado en los ultimos dias antes del cierre puede cobrarse en el estado siguiente */
const DIAS_TARDE = 5;
/** Lo que el propio banco carga al cerrar: siempre esta en su estado */
const CARGO_BANCO = /DESGRAVAMEN|\bCOMISION|\bINTERES(?:ES)?\b|MEMBRESIA/i;

/** Pagado por encima de lo que tocaba. `a`: la compra en cuotas a la que fue, si solo una debia tanto */
export type Adelanto = { Monto: number; a?: { nombre: string; de: number; Monto: number } };

/**
 * Como quedan las cuotas al adelantar: lo pagado cubre las que alcance y el resto se reparte en las demas.
 * Hasta 5 % de una cuota es solo la diferencia de intereses, no una cuota mas.
 */
function adelantarCuotas(quedan: number, Monto: number, adelanto: number): { quedan: number; Monto: number } {
  const resta = centimos(Monto * quedan - adelanto);
  if (resta < 1) return { quedan: 0, Monto };
  const faltan = Math.min(quedan, Math.max(1, Math.ceil(resta / Monto - 0.05)));
  return { quedan: faltan, Monto: centimos(resta / faltan) };
}

/**
 * El proximo pago y, si ese periodo ya cerro, lo que se va juntando para el siguiente.
 * El banco no siempre cierra el mismo dia: con el estado subido mandan su cierre y su total.
 * `hecho`: lo pagado en ese vencimiento, para adelantar las cuotas con lo que sobre. Cuando el banco cobra la cuota siguiente, manda lo suyo.
 * null si no es de credito o le faltan los dias de corte y de pago.
 */
export function porPagar<M extends Movimiento>(tarjeta: Tarjeta, movimientos: M[], ahora: Date, cierres: CierreLeido[] = [], hecho?: (vence: Date) => number | undefined): { proximo: PeriodoPago; siguiente: PeriodoPago | null; cuotas: CuotaTarjeta[]; /** Lo que se debe despues del proximo pago: en el mes que sigue y, en cuotas, mas adelante */ luego: { siguiente: number; despues: number }; /** Comprado antes del ultimo cierre y no cobrado en su estado */ tarde: number; /** Las compras de `siguiente`: las que el banco no llego a cobrar (vacio si no se sabe cuales) y las hechas despues del cierre */ detalle: { tarde: M[]; nuevas: M[] }; /** Lo que sobro al pagar este periodo */ adelanto: Adelanto; /** Las compras cuyo contador avanzo por lo adelantado */ adelantadas: Plan[] } | null {
  const { DiaCorte: corte, DiaPago: pago } = tarjeta;
  if (tarjeta.Tipo !== "C" || !corte || !pago) return null;
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());

  // Cada periodo se identifica por el mes en que cierra: anio * 12 + mes
  const archivo = (p: number) => cierres.find((c) => c.hasta.startsWith(`${Math.floor(p / 12)}-${String((p % 12) + 1).padStart(2, "0")}`));
  const leido = (p: number) => {
    const c = archivo(p);
    return c?.total == null ? undefined : { hasta: c.hasta, total: c.total };
  };
  const cierre = (p: number) => {
    const suyo = archivo(p);
    if (suyo) return parseDate(suyo.hasta);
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

  const sumar = (lista: typeof compras) => centimos(lista.reduce((s, m) => s + m.Monto, 0));
  const registrado = (p: number) => sumar(compras.filter((m) => m.periodo === p));
  const reciente = (x: (typeof compras)[number], y: (typeof compras)[number]) => {
    const orden = (m: typeof x) => `${toDateInputValue(m.fecha)} ${m.Hora ?? ""}`;
    return orden(y).localeCompare(orden(x)) || (y.Id ?? 0) - (x.Id ?? 0); // el mismo dia, lo ultimo en registrarse es lo que no traia el estado
  };
  /** Las compras del final de ese periodo, de la ultima a la primera: pudieron quedar para el estado siguiente */
  const finales = (p: number) => {
    const fin = cierre(p);
    const desde = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() - DIAS_TARDE);
    return compras.filter((m) => m.periodo === p && m.fecha >= desde && !CARGO_BANCO.test(m.Descripcion ?? "") && !(Number(leerCuota(m.Descripcion ?? "")?.split("/")[0]) > 1))
      .sort(reciente);
  };
  /** Cuanto suman las ultimas 0, 1, 2... de ellas */
  const ultimas = (p: number): number[] => finales(p).reduce((sumas, m) => [...sumas, centimos(sumas.at(-1)! + m.Monto)], [0]);
  /**
   * Lo registrado en ese periodo que el banco no llego a cobrar en su estado: pasa al siguiente.
   * Se busca que cuadre al centimo, contando lo que ese estado cobro del anterior. Cada mes se calcula por su cuenta: un descuadre antiguo no se arrastra.
   */
  const tarde = (p: number): number => {
    const suyo = leido(p);
    const posibles = ultimas(p);
    if (!suyo) {
      // Sin el total, la linea usada al cerrar: lo registrado menos lo ya pagado. Solo vale si cuadra al centimo
      const { utilizada, descontados = [] } = archivo(p) ?? {};
      if (utilizada == null) return 0;
      const sobra = centimos(registrado(p) + tarde(p - 1) - utilizada);
      const pagados = [0, ...descontados, centimos(descontados.reduce((s, v) => s + v, 0))];
      return posibles.find((v) => pagados.some((pagado) => Math.abs(sobra - pagado - v) < 0.005)) ?? 0;
    }
    const sobra = centimos(registrado(p) - suyo.total);
    for (const anterior of leido(p - 1) ? ultimas(p - 1) : [0]) {
      const exacto = posibles.find((v) => Math.abs(v - sobra - anterior) < 0.005);
      if (exacto !== undefined) return exacto;
    }
    return sobra > 0 && sobra <= posibles.at(-1)! ? sobra : 0;
  };

  const armar = (p: number): PeriodoPago => {
    const banco = leido(p);
    const consumos = banco ? banco.total : centimos(registrado(p) + tarde(p - 1) - tarde(p));
    const cuotas = banco ? [] : [...planes.values()].filter((c) => c.periodo < p && c.n + p - c.periodo <= c.de)
      .map((c) => ({ nombre: c.nombre, cuota: `${c.n + p - c.periodo}/${c.de}`, Monto: c.Monto }));
    const venceAntes = banco ? cierre(p) : vence(p - 1);
    return {
      desde: despues(cierre(p - 1)), cierre: cierre(p), vence: vence(p), abierto: cierre(p) >= hoy, consumos, cuotas, delBanco: !!banco,
      total: centimos(consumos + cuotas.reduce((s, c) => s + c.Monto, 0)),
      pagado: centimos(propios.reduce((s, m) => s + (m.esPago && m.fecha > venceAntes && m.fecha <= vence(p) ? m.Monto : 0), 0)),
    };
  };
  const abierto = periodo(hoy);
  const cerrado = vence(abierto - 1) >= hoy;
  const actual = cerrado ? abierto - 1 : abierto;

  const adelantadas: Plan[] = [];
  /** Lo que sobro del pago de ese periodo baja la compra en cuotas a la que fue. */
  const adelantar = (p: number, { vence: dia, total, pagado }: PeriodoPago): Adelanto => {
    const suyo = hecho?.(dia);
    const Monto = hecho ? centimos((suyo ?? pagado) - total) : 0;
    if (Monto < 1 || [...planes.values()].some((c) => c.periodo > p && c.n > 1)) return { Monto: 0 }; // ya llego la cuota siguiente: trae el adelanto
    const quedan = (c: { n: number; de: number; periodo: number }) => c.de - c.n - (p - c.periodo);
    const deben = [...planes.entries()].filter(([, c]) => c.periodo <= p && quedan(c) > 0);
    const posibles = deben.filter(([, c]) => centimos(c.Monto * quedan(c)) >= Monto);
    if (posibles.length === 1) {
      const [clave, c] = posibles[0];
      const nuevo = adelantarCuotas(quedan(c), c.Monto, Monto);
      const plan = { ...c, n: c.de - nuevo.quedan, periodo: p, Monto: nuevo.Monto, antes: c.antes ?? c.Monto };
      planes.set(clave, plan);
      adelantadas.push(plan);
      return { Monto, a: plan };
    }
    return { Monto: Math.min(Monto, centimos(deben.reduce((s, [, c]) => s + c.Monto * quedan(c), 0))) };
  };
  adelantar(actual - 1, armar(actual - 1));
  const proximo = armar(actual);
  const adelanto = adelantar(actual, proximo);
  const cuotas = [...planes.values()].map((c) => {
    const n = c.n + Math.max(0, actual - c.periodo);
    const quedan = c.de - n;
    return { nombre: c.nombre, n, de: c.de, Monto: c.Monto, quedan, resta: centimos(c.Monto * quedan), termina: vence(c.periodo + c.de - c.n) };
  }).filter((c) => c.quedan >= 0).sort((a, b) => a.termina.getTime() - b.termina.getTime());
  const enCuotas = [...planes.values()].reduce((s, c) => s + c.Monto * Math.max(0, c.de - c.n - Math.max(0, actual + 1 - c.periodo)), 0);
  const pendiente = tarde(abierto - 1);
  const detalle = {
    tarde: finales(abierto - 1).slice(0, Math.max(0, ultimas(abierto - 1).findIndex((v) => Math.abs(v - pendiente) < 0.005))),
    nuevas: compras.filter((m) => m.periodo === abierto).sort(reciente),
  };
  return { proximo, adelanto, adelantadas, detalle, siguiente: cerrado ? armar(abierto) : null, cuotas, luego: { siguiente: armar(actual + 1).total, despues: centimos(enCuotas) }, tarde: pendiente };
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
