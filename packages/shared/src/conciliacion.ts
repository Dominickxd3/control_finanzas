/* Relaciona lo que sale de la cuenta (Wardadito, pagos de tarjeta) con lo que se debia en cada tarjeta. Nada de esto es un gasto. */
import type { Consumo, LineaEstado } from "./documentos.js";
import { parseDate, toDateInputValue } from "./formato.js";
import { esPagoTarjeta } from "./neto.js";
import { clavePago, conBilleteras, porPagar, type CierreLeido, type PeriodoPago } from "./pagos.js";

type Pago = { Fecha: string; Monto: number };
/** Movimiento de la cuenta que no es un gasto. `tarjetaId`: la que indico la persona, si no se pudo reconocer */
export type MovimientoInterno = Pago & { tipo: "tarjeta" | "guarda" | "saca"; Hora?: string | null; tarjetaId?: number; /** Lo confirmo un correo del banco o lo anoto la persona: ya se sabe que tarjeta se pago */ porCorreo?: boolean };
/** Lo que dicen los estados de cuenta de una tarjeta: cuanto habia que pagar en cada cierre y los pagos que llegaron */
export type EstadosTarjeta = { cierres: Cierre[]; pagos: Pago[] };
type Cierre = { hasta: string; total: number; /** Linea usada ese dia y los pagos que ese estado ya resto */ utilizada?: number; descontados?: number[] };
/** Como se guarda en la base: un estado puede traer la linea y no el total */
export type EstadosGuardados = { cierres: (Omit<Cierre, "total"> & { total: number | null })[]; pagos: Pago[] };

/** Lo del navegador, listo para la base: la linea va dentro de su cierre. */
export function paraGuardar(estado: EstadosTarjeta | undefined, linea: LineaEstado | undefined): EstadosGuardados {
  const cierres = new Map<string, EstadosGuardados["cierres"][number]>((estado?.cierres ?? []).map((c) => [c.hasta, c]));
  if (linea) cierres.set(linea.hasta, { ...(cierres.get(linea.hasta) ?? { hasta: linea.hasta, total: linea.total }), utilizada: linea.utilizada, descontados: linea.pagos });
  return { cierres: [...cierres.values()].sort((a, b) => a.hasta.localeCompare(b.hasta)), pagos: (estado?.pagos ?? []).map(({ Fecha, Monto }) => ({ Fecha, Monto })) };
}

/** Los cierres con su linea, para porPagar: tambien el ultimo cuando no trae el total. */
export const cierresConLinea = (estado: EstadosTarjeta | undefined, linea: LineaEstado | undefined) => paraGuardar(estado, linea).cierres;

/** Lo de la base, como lo usan las pantallas. La linea que vale es la del ultimo cierre que la trae. */
export function deGuardado({ cierres, pagos }: EstadosGuardados): { estado: EstadosTarjeta; linea: LineaEstado | undefined } {
  const ultimo = [...cierres].sort((a, b) => b.hasta.localeCompare(a.hasta)).find((c) => c.utilizada != null);
  return {
    estado: { cierres: cierres.flatMap((c) => (c.total == null ? [] : [{ ...c, total: c.total }])), pagos },
    linea: ultimo && { hasta: ultimo.hasta, utilizada: ultimo.utilizada!, total: ultimo.total, pagos: ultimo.descontados ?? [] },
  };
}

/** Lo que habia en este navegador antes de guardarse en la base se suma a lo de la base, sin repetir. Si difieren, vale la base. */
export function unirEstados(base: EstadosGuardados, local: EstadosGuardados): EstadosGuardados {
  const cierres = new Map(local.cierres.map((c) => [c.hasta, c]));
  for (const c of base.cierres) cierres.set(c.hasta, { ...cierres.get(c.hasta), ...c, total: c.total ?? cierres.get(c.hasta)?.total ?? null });
  const quedan = [...base.pagos];
  const faltan = local.pagos.filter((p) => {
    const i = quedan.findIndex((q) => q.Fecha === p.Fecha && Math.abs(q.Monto - p.Monto) < 0.005);
    if (i >= 0) quedan.splice(i, 1);
    return i < 0;
  });
  return { cierres: [...cierres.values()].sort((a, b) => a.hasta.localeCompare(b.hasta)), pagos: [...base.pagos, ...faltan].sort((a, b) => a.Fecha.localeCompare(b.Fecha)) };
}
export type PagoHecho = Pago & { /** Cuenta de donde salio, si se conoce */ cuentaId?: number; /** Parte que se saco del Wardadito ese dia o los tres anteriores */ wardadito: number };
type PagoCuenta = MovimientoInterno & { cuentaId: number; indice: number; wardadito: number; destino: number | null };

const centimos = (v: number) => Math.round(v * 100) / 100;
const suma = (l: Pago[]) => centimos(l.reduce((s, p) => s + p.Monto, 0));
const DIAS = 3;
const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Pagos de tarjeta y movimientos del Wardadito de un estado de ahorros */
export const internosDe = (consumos: Consumo[]): MovimientoInterno[] => consumos.flatMap((c): MovimientoInterno[] => {
  if (!c.interno || c.Moneda !== "PEN") return [];
  const { Fecha, Monto } = c;
  if (c.interno === "tarjeta") return [{ Fecha, Monto, tipo: "tarjeta" }];
  return /^WARDA\b/.test(c.Descripcion) ? [{ Fecha, Monto, tipo: c.sale ? "guarda" : "saca" }] : [];
});

/** Volver a subir un archivo reemplaza lo de sus fechas, sin duplicar ni perder la tarjeta que indico la persona. */
export function reemplazarFechas<P extends Pago & { tipo?: string; tarjetaId?: number }>(previos: P[], nuevos: P[], desde: string, hasta: string): P[] {
  const dentro = previos.filter((p) => p.Fecha >= desde && p.Fecha <= hasta);
  const conTarjeta = nuevos.map((n) => {
    const i = dentro.findIndex((p) => p.Fecha === n.Fecha && p.Monto === n.Monto && p.tipo === n.tipo);
    const [p] = i < 0 ? [] : dentro.splice(i, 1);
    return p?.tarjetaId ? { ...n, tarjetaId: p.tarjetaId } : n;
  });
  return [...previos.filter((p) => p.Fecha < desde || p.Fecha > hasta), ...conTarjeta].sort((a, b) => a.Fecha.localeCompare(b.Fecha));
}

/**
 * De que tarjeta es cada pago que salio de las cuentas: la que recibio ese monto en esas fechas segun su estado, o la que indico la persona.
 * Si dos tarjetas recibieron lo mismo, no se adivina: `destino` queda en null.
 */
export function pagosDeCuentas(internos: Record<number, MovimientoInterno[]>, estados: Record<number, { pagos: Pago[] }>): PagoCuenta[] {
  const libres = Object.entries(estados).flatMap(([id, e]) => e.pagos.map((p) => ({ ...p, id: Number(id), usado: false })));
  return Object.entries(internos).flatMap(([cuenta, lista]) => {
    const sacado = lista.filter((m) => m.tipo === "saca").map((m) => ({ ...m, queda: m.Monto }));
    return lista.map((m, indice) => ({ ...m, indice })).filter((m) => m.tipo === "tarjeta").sort((a, b) => a.Fecha.localeCompare(b.Fecha)).map((m) => {
      let wardadito = 0;
      for (const s of sacado) {
        const d = dias(s.Fecha, m.Fecha);
        if (d < 0 || d > DIAS) continue;
        const parte = Math.min(s.queda, m.Monto - wardadito);
        s.queda -= parte;
        wardadito += parte;
      }
      const iguales = libres.filter((p) => !p.usado && Math.abs(p.Monto - m.Monto) < 0.005 && Math.abs(dias(m.Fecha, p.Fecha)) <= DIAS)
        .sort((a, b) => Math.abs(dias(m.Fecha, a.Fecha)) - Math.abs(dias(m.Fecha, b.Fecha)));
      const suya = m.tarjetaId ? iguales.find((p) => p.id === m.tarjetaId) : new Set(iguales.map((p) => p.id)).size === 1 ? iguales[0] : undefined;
      if (suya) suya.usado = true;
      return { ...m, cuentaId: Number(cuenta), wardadito: centimos(wardadito), destino: m.tarjetaId ?? suya?.id ?? null };
    });
  });
}

/** Un pago que la persona anoto con «Ya pagué» */
export type PagoAnotado = Pago & { Id: number; TarjetaId: number; CuentaId: number | null; /** Ya habia uno igual y dijo que este es otro */ Otro?: boolean };

/** El mismo pago dicho dos veces: igual monto, con pocos dias de diferencia */
export const mismoPago = (a: Pago, b: Pago) => Math.abs(a.Monto - b.Monto) < 0.005 && Math.abs(dias(a.Fecha, b.Fecha)) <= DIAS;

/** Suma los pagos anotados a mano. El que ademas llego por correo o en un estado de cuenta es el mismo: se queda uno. */
export function unirAnotados(internos: Record<number, MovimientoInterno[]>, anotados: PagoAnotado[]): Record<number, MovimientoInterno[]> {
  if (!anotados.length) return internos;
  const unidos: Record<number, MovimientoInterno[]> = Object.fromEntries(Object.entries(internos).map(([id, l]) => [id, [...l]]));
  const usados = new Set<MovimientoInterno>();
  const esEl = (a: PagoAnotado) => (m: MovimientoInterno) => !usados.has(m) && m.tipo === "tarjeta" && Math.abs(m.Monto - a.Monto) < 0.005 && (m.tarjetaId ?? a.TarjetaId) === a.TarjetaId && Math.abs(dias(m.Fecha, a.Fecha)) <= DIAS;
  for (const a of [...anotados].sort((x, y) => Number(!!x.Otro) - Number(!!y.Otro))) {
    const cuenta = a.CuentaId ?? 0;
    // Dijo que es otro: no es el que ya habia, aunque se parezca
    const igual = (m: MovimientoInterno) => m.tipo === "tarjeta" && m.tarjetaId === a.TarjetaId && mismoPago(m, a);
    if (a.Otro && ![...usados].some(igual)) { const previo = Object.values(unidos).flat().find(igual); if (previo) usados.add(previo); }
    // Primero en la cuenta que dijo; luego en cualquiera
    const donde = [cuenta, ...Object.keys(unidos).map(Number)].find((id) => unidos[id]?.some(esEl(a)));
    const i = donde == null ? -1 : unidos[donde].findIndex(esEl(a));
    const final: MovimientoInterno = { ...(i < 0 ? { Fecha: a.Fecha, Monto: a.Monto, tipo: "tarjeta" as const } : unidos[donde!][i]), tarjetaId: a.TarjetaId, porCorreo: true };
    usados.add(final);
    if (i >= 0 && (donde || !cuenta)) unidos[donde!][i] = final;
    else {
      if (i >= 0) unidos[donde!].splice(i, 1); // el correo no decia de que cuenta salio
      (unidos[cuenta] ??= []).push(final);
    }
  }
  return unidos;
}

/** Primer dia en que un pago cuenta para ese vencimiento: el siguiente al anterior. El total del banco ya descuenta lo pagado antes de su cierre. */
export const inicioPagos = ({ delBanco, cierre, vence }: PeriodoPago) => (delBanco ? new Date(cierre.getFullYear(), cierre.getMonth(), cierre.getDate() + 1) : new Date(vence.getFullYear(), vence.getMonth() - 1, vence.getDate() + 1));

type TarjetaPago = { Id: number; Tipo: string; DiaCorte?: number | null; DiaPago?: number | null; VinculadaId?: number | null };
/**
 * Lo pagado por vencimiento ("3:2027-01-12"): lo anotado, los avisos del banco y los estados de cuenta, sin contar dos veces el mismo.
 * Lo usan la web y los avisos por correo: lo ya pagado no avisa en ninguno.
 */
export function pagosPorVencimiento(tarjetas: TarjetaPago[], movimientos: Movimiento[], internos: Record<number, MovimientoInterno[]>, estados: Record<number, { pagos: Pago[] }>, cierres: Record<number, { cierres: CierreLeido[] }>, ahora: Date): Record<string, number> {
  const hechos: Record<string, number> = {};
  const deCuentas = pagosDeCuentas(internos, estados);
  for (const t of tarjetas) {
    const suyos = conBilleteras(t.Id, tarjetas, movimientos);
    const pago = (en: Date) => porPagar({ ...t, DiaCorte: t.DiaCorte ?? null, DiaPago: t.DiaPago ?? null }, suyos, en, cierres[t.Id]?.cierres)?.proximo;
    const actual = pago(ahora);
    if (!actual) continue;
    // Tambien el pago anterior: lo que adelanto entonces sigue bajando sus cuotas
    for (const p of [actual, pago(new Date(actual.vence.getFullYear(), actual.vence.getMonth() - 1, 1))]) {
      if (!p) continue;
      // Sin gastos ni estado de cuenta no se sabe cuanto debe: lo pagado antes del cierre no prueba que ya pago este
      const desde = inicioPagos(p.total ? p : { ...p, delBanco: true });
      const total = pagosDeTarjeta(t.Id, deCuentas, estados).reduce((s, x) => { const f = parseDate(x.Fecha); return s + (f >= desde && f <= p.vence ? x.Monto : 0); }, 0);
      if (total) hechos[clavePago(t.Id, p.vence)] = centimos(Math.max(total, p.pagado));
    }
  }
  return hechos;
}

/** De que cuenta salio un pago que recibio esa tarjeta: el mismo monto, con pocos dias de diferencia. */
export const salidaDelPago = (pago: Pago, tarjetaId: number, deCuentas: PagoCuenta[]): PagoCuenta | undefined =>
  deCuentas.filter((p) => (p.destino ?? tarjetaId) === tarjetaId && Math.abs(p.Monto - pago.Monto) < 0.005 && Math.abs(dias(p.Fecha, pago.Fecha)) <= DIAS)
    .sort((a, b) => Math.abs(dias(a.Fecha, pago.Fecha)) - Math.abs(dias(b.Fecha, pago.Fecha)))[0];

/** Todos los pagos conocidos de una tarjeta, una sola vez aunque salgan en su estado y en el de la cuenta. */
export function pagosDeTarjeta(tarjetaId: number, deCuentas: PagoCuenta[], estados: Record<number, { pagos: Pago[] }>): PagoHecho[] {
  const suyos = deCuentas.filter((p) => p.destino === tarjetaId);
  const enEstado = (estados[tarjetaId]?.pagos ?? []).map((p): PagoHecho => {
    const i = suyos.findIndex((s) => Math.abs(s.Monto - p.Monto) < 0.005 && Math.abs(dias(s.Fecha, p.Fecha)) <= DIAS);
    const [s] = i < 0 ? [] : suyos.splice(i, 1);
    return { ...p, cuentaId: s?.cuentaId, wardadito: s?.wardadito ?? 0 };
  });
  return [...enEstado, ...suyos.map(({ Fecha, Monto, cuentaId, wardadito }) => ({ Fecha, Monto, cuentaId, wardadito }))].sort((a, b) => a.Fecha.localeCompare(b.Fecha));
}

type Tarjeta = { Id: number; DiaCorte?: number | null };
type Movimiento = { Descripcion?: string | null; Monto: number; Fecha: string | Date; TarjetaId?: number | null; categoria?: { Tipo: string } | null };

/**
 * Lo que se debia al cerrar ese mes ("2026-08") y con que pagos se cubrio, desde ese cierre hasta el siguiente.
 * null si aun no cierra o no se conoce el dia de corte.
 */
export function deudaDelMes(t: Tarjeta, mes: string, estado: EstadosTarjeta | undefined, pagos: PagoHecho[], movimientos: Movimiento[], ahora: Date) {
  const [a, m] = mes.split("-").map(Number);
  const cierreDe = (d: number) => {
    const clave = toDateInputValue(new Date(a, m - 1 + d, 1)).slice(0, 7);
    const leido = estado?.cierres.find((c) => c.hasta.startsWith(clave));
    const dia = t.DiaCorte && Math.min(t.DiaCorte, new Date(a, m + d, 0).getDate());
    return leido ?? (dia ? { hasta: `${clave}-${String(dia).padStart(2, "0")}`, total: null } : null);
  };
  const [previo, cierre, siguiente] = [cierreDe(-1), cierreDe(0), cierreDe(1)];
  if (!previo || !cierre || !siguiente || cierre.hasta >= toDateInputValue(ahora)) return null;
  const registrado = () => centimos(movimientos.reduce((s, x) => {
    const f = toDateInputValue(parseDate(x.Fecha));
    return s + (x.TarjetaId === t.Id && x.categoria?.Tipo === "G" && !esPagoTarjeta(x.Descripcion) && f > previo.hasta && f <= cierre.hasta ? x.Monto : 0);
  }, 0));
  const suyos = pagos.filter((p) => p.Fecha > cierre.hasta && p.Fecha <= siguiente.hasta);
  const debia = cierre.total ?? registrado();
  const falta = centimos(debia - suma(suyos));
  return { hasta: cierre.hasta, debia, /** Pago mas de lo registrado: faltan compras, no es que pagara de mas */ incompleto: cierre.total == null && falta < 0, /** El monto es el del banco, no la suma de lo registrado */ delBanco: cierre.total != null, pagos: suyos, pagado: suma(suyos), falta };
}
