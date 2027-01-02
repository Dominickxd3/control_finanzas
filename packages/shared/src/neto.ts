/* Sueldo neto y consumo por tarjeta. Los usan la web y la API. */
import { proximoDia } from "./avisos.js";
import { parseDate } from "./formato.js";

export type Descuento = { Nombre: string; Monto: number; /** Ya lo recibio antes (anticipo, vacaciones pagadas): la boleta lo resta, pero es parte de su ingreso */ Adelanto?: true };

const centimos = (v: number) => Math.round(v * 100) / 100;

/** Solo lo que pierde de verdad; los adelantos no cuentan */
export const totalDescuentos = (descuentos: Descuento[] = []) => centimos(descuentos.reduce((s, d) => s + (d.Adelanto ? 0 : d.Monto), 0));
export const totalAdelantos = (descuentos: Descuento[] = []) => centimos(descuentos.reduce((s, d) => s + (d.Adelanto ? d.Monto : 0), 0));

/** Lo que queda del sueldo despues de los descuentos: todo lo que recibe en el mes, adelantos incluidos. */
export const sueldoNeto = (sueldo: number, descuentos: Descuento[] = []) => centimos(sueldo - totalDescuentos(descuentos));

/** Lo que se deposita con la boleta: el neto menos lo ya adelantado */
export const pagoFinal = (ingresos: number, descuentos: Descuento[] = []) => centimos(sueldoNeto(ingresos, descuentos) - totalAdelantos(descuentos));

/** "2026-12" en hora local */
export const claveMes = (f: Date) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`;

/** "PAGO DE TARJETA", "PAGO RECIBIDO GRACIAS"...: paga la deuda, no es una compra. "Pago de luz" si es un gasto comun. */
export const esPagoTarjeta = (descripcion?: string | null) =>
  /\bPAGO (?:(?:DE |CON |A )?(?:SU |LA |TU )?TARJETA|RECIBIDO|AUTOMATICO|EFECTUADO|DIRIG(?:IDO|\b)|BANCA (?:MOVIL|INTERNET|POR INTERNET)|DEUDA PENDIENTE TC)|\bPAG\.(?:DIR\.)?T\.PROP\.|\bSU PAGO\b|^(?:PAGO|PAG) (?:BIFNET|(?:APP |BANCA )?(?:SCOTIABANK|INTERBANK|BBVA|BANBIF|FALABELLA|RIPLEY)(?: APP)?)\b|^PAGO\b.*GRACIAS/.test((descripcion ?? "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase());

/** Le devolvieron algo que usted pago: se guarda como un gasto con monto negativo, y asi se resta solo de todos los totales. */
export const esDevolucion = (t: { Monto: number; categoria?: { Tipo: string } | null }) => t.categoria?.Tipo === "G" && t.Monto < 0;
/** Dinero que entra: un ingreso o una devolucion */
export const entra = (t: { Monto: number; categoria?: { Tipo: string } | null }) => t.categoria?.Tipo === "I" || esDevolucion(t);

type Movimiento = { Descripcion?: string | null; Monto: number; Fecha: string | Date; TarjetaId?: number | null; categoria?: { Tipo: string } | null };

/**
 * Gastos pagados con la tarjeta en el periodo abierto: desde el dia siguiente al ultimo
 * corte hasta el proximo corte. Sin dia de corte (o en debito), el mes en curso.
 * Los pagos de la tarjeta no cuentan como consumo. `anterior` es el periodo que ya cerro, justo antes.
 */
export function consumoTarjeta(tarjeta: { Id: number; DiaCorte: number | null }, movimientos: Movimiento[], ahora: Date) {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  let desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  let desdeAnterior = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  let hasta = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
  if (tarjeta.DiaCorte) {
    hasta = proximoDia(tarjeta.DiaCorte, hoy);
    const corte = tarjeta.DiaCorte;
    const [anio, mes] = [hasta.getFullYear(), hasta.getMonth()];
    /** Dia siguiente al corte de hace n meses; si el mes no tiene ese dia, corta el ultimo */
    const trasCorte = (n: number) => new Date(anio, mes - n, Math.min(corte, new Date(anio, mes - n + 1, 0).getDate()) + 1);
    desde = trasCorte(1);
    desdeAnterior = trasCorte(2);
  }
  let total = 0;
  let anterior = 0;
  for (const m of movimientos) {
    if (m.TarjetaId !== tarjeta.Id || m.categoria?.Tipo !== "G" || esPagoTarjeta(m.Descripcion)) continue;
    const f = parseDate(m.Fecha);
    const dia = new Date(f.getFullYear(), f.getMonth(), f.getDate());
    if (dia >= desde && dia <= hasta) total += m.Monto;
    else if (dia >= desdeAnterior && dia < desde) anterior += m.Monto;
  }
  return { total: centimos(total), desde, anterior: { total: centimos(anterior), desde: desdeAnterior, hasta: new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() - 1) } };
}
