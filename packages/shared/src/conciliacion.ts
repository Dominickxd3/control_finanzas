/* Relaciona lo que sale de la cuenta (Wardadito, pagos de tarjeta) con lo que se debia en cada tarjeta. Nada de esto es un gasto. */
import type { Consumo } from "./documentos.js";
import { parseDate, toDateInputValue } from "./formato.js";
import { esPagoTarjeta } from "./neto.js";

type Pago = { Fecha: string; Monto: number };
/** Movimiento de la cuenta que no es un gasto. `tarjetaId`: la que indico la persona, si no se pudo reconocer */
export type MovimientoInterno = Pago & { tipo: "tarjeta" | "guarda" | "saca"; Hora?: string | null; tarjetaId?: number; /** Lo confirmo un correo del banco */ porCorreo?: boolean };
/** Lo que dicen los estados de cuenta de una tarjeta: cuanto habia que pagar en cada cierre y los pagos que llegaron */
export type EstadosTarjeta = { cierres: { hasta: string; total: number }[]; pagos: Pago[] };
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
export function pagosDeCuentas(internos: Record<number, MovimientoInterno[]>, estados: Record<number, EstadosTarjeta>): PagoCuenta[] {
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

/** Todos los pagos conocidos de una tarjeta, una sola vez aunque salgan en su estado y en el de la cuenta. */
export function pagosDeTarjeta(tarjetaId: number, deCuentas: PagoCuenta[], estados: Record<number, EstadosTarjeta>): PagoHecho[] {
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
  return { hasta: cierre.hasta, debia, /** El monto es el del banco, no la suma de lo registrado */ delBanco: cierre.total != null, pagos: suyos, pagado: suma(suyos), falta: centimos(debia - suma(suyos)) };
}
