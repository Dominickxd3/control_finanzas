import { boletaSchema, claveMes, conciliarBoleta, pagoFinal, REDONDEO, SIN_IDENTIFICAR, textoIngreso, type BoletaInput, type BoletaLeida, type Descuento, type TipoBoleta } from "@cf/shared";
import { formatMoney, parseDate, toDateInputValue } from "@/lib/format";
import type { Boleta, Transaccion } from "@/lib/types";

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

/** Por que no se puede guardar todavia. null: todo suma lo que dice la boleta */
export function porRevisar(ingresos: number, descuentos: Descuento[], netoLeido?: number | null): string | null {
  const sin = descuentos.find((d) => d.Nombre === SIN_IDENTIFICAR);
  if (sin) return `Hay ${formatMoney(sin.Monto)} que no se pudo identificar. Escriba qué es según su boleta.`;
  const neto = pagoFinal(ingresos, descuentos);
  if (netoLeido == null || Math.abs(netoLeido - neto) <= REDONDEO + 0.001) return null;
  return `Su boleta dice ${formatMoney(netoLeido)} y aquí suma ${formatMoney(neto)}. Revise si falta o sobra algún monto.`;
}

/** Hoy o, si ya paso, el dia en que se suele pagar: fin de mes, y hasta el 15 los adelantos, la gratificacion y la CTS. */
function fechaPago(mes: string, hasta15: boolean): string {
  const [a, m] = mes.split("-").map(Number);
  const fin = hasta15 ? new Date(a, m - 1, 15) : new Date(a, m, 0);
  return toDateInputValue(fin < new Date() ? fin : new Date());
}

/** Un pago de la boleta frente a sus ingresos. `registrar` y `fecha` son lo que se propone */
export type Deposito = { nombre: string; monto: number; registrar: boolean; fecha: string; /** Ya lo registro esta boleta */ propio?: Transaccion; /** Otros ingresos que parecen ser este mismo pago */ otros: Transaccion[] };

/**
 * Los pagos de la boleta (cada adelanto y, al final, el resto) buscados entre sus ingresos.
 * Solo se propone registrar los del mes en curso que no aparezcan, para no contarlos dos veces.
 */
export function depositos(b: { Tipo?: TipoBoleta; Mes: string; Ingresos: number; Descuentos: Descuento[] }, movimientos: Transaccion[] | undefined, enlazado: number | null): Deposito[] {
  const tipo = tipoDe(b);
  const hay = movimientos ?? [];
  const ahora = b.Mes === claveMes(new Date()) && !!movimientos;
  const c = tipo === "M" && b.Mes ? conciliarBoleta(b, hay, enlazado) : null;
  const propio = hay.find((t) => t.Id === enlazado);
  const mismoMes = (c?.otros ?? hay).filter((t) => t.Id !== enlazado && t.categoria?.Tipo === "I" && t.categoria.Nombre === TIPOS[tipo].categoria && claveMes(parseDate(t.Fecha)) === b.Mes);
  const otros = c?.final.coinciden.length ? c.final.coinciden : mismoMes;
  return [
    ...(c?.adelantos ?? []).map((a): Deposito => {
      const suyo = a.coinciden.find((t) => t.Descripcion === textoIngreso(a.Nombre, b.Mes));
      return { nombre: a.Nombre, monto: a.Monto, registrar: !!suyo || (ahora && !a.coinciden.length), fecha: suyo ? toDateInputValue(suyo.Fecha) : fechaPago(b.Mes, true), propio: suyo, otros: suyo ? [] : a.coinciden };
    }),
    // La CTS queda en su cuenta CTS: solo se suma a lo disponible si la persona lo decide
    { nombre: "Pago final", monto: pagoFinal(b.Ingresos, b.Descuentos), registrar: !!enlazado || (tipo !== "C" && ahora && !otros.length), fecha: propio ? toDateInputValue(propio.Fecha) : b.Mes ? fechaPago(b.Mes, tipo !== "M") : "", propio, otros },
  ];
}

/** Lo que se guarda: la boleta con la fecha de los pagos que se registran como ingreso */
export function paraGuardar(b: { Tipo: TipoBoleta; Mes: string; Ingresos: number; Descuentos: Descuento[] }, pagos: Deposito[]) {
  const final = pagos.at(-1);
  return {
    ...(b.Tipo === "M" ? {} : { Tipo: b.Tipo }), Mes: b.Mes, Ingresos: b.Ingresos,
    Descuentos: b.Descuentos.map((d) => {
      const pago = d.Adelanto && pagos.find((p) => p !== final && p.nombre === d.Nombre);
      return pago && pago.registrar ? { ...d, Fecha: pago.fecha } : d;
    }),
    ...(final?.registrar ? { FechaIngreso: final.fecha } : {}),
  };
}

export type Subida = { boleta: BoletaLeida; estado: "nueva" | "reemplaza" | "igual" | "revisar"; motivo?: string; datos?: BoletaInput };
/** Varias boletas a la vez: las repetidas se juntan y solo se guardan las que cuadran. */
export function clasificar(leidas: BoletaLeida[], guardadas: Boleta[], movimientos: Transaccion[] | undefined): Subida[] {
  const unicas = [...new Map(leidas.map((b) => [JSON.stringify(b), b])).values()].sort((a, b) => (b.Mes ?? "").localeCompare(a.Mes ?? ""));
  return unicas.map((boleta): Subida => {
    const { Tipo, Mes, Ingresos, Descuentos, Neto } = boleta;
    if (!Mes || Ingresos === null || Neto === null) return { boleta, estado: "revisar", motivo: !Mes ? "No se reconoció el mes" : "No se reconocieron todos los montos" };
    if (unicas.some((o) => o !== boleta && o.Tipo === Tipo && o.Mes === Mes)) return { boleta, estado: "revisar", motivo: "Subió dos distintas de este mes" };
    const falta = porRevisar(Ingresos, Descuentos, Neto);
    if (falta) return { boleta, estado: "revisar", motivo: falta };
    const ya = guardadas.find((g) => tipoDe(g) === Tipo && g.Mes === Mes);
    const plana = (l: Descuento[]) => l.map((d) => `${d.Nombre}|${d.Monto}|${!!d.Adelanto}`).sort().join();
    if (ya && ya.Ingresos === Ingresos && plana(ya.Descuentos) === plana(Descuentos)) return { boleta, estado: "igual" };
    const r = boletaSchema.safeParse(paraGuardar({ Tipo, Mes, Ingresos, Descuentos }, depositos({ Tipo, Mes, Ingresos, Descuentos }, movimientos, ya?.TransaccionId ?? null)));
    return r.success ? { boleta, estado: ya ? "reemplaza" : "nueva", datos: r.data } : { boleta, estado: "revisar", motivo: r.error.issues[0]?.message };
  });
}
