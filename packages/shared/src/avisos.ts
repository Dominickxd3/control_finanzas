/* Calculos del mes en curso y avisos. Los usan la web (Notificaciones) y la API (correos): un solo criterio. */
import { formatDate, formatMoney, parseDate } from "./formato.js";

type Transaccion = { Monto: number; Fecha: string | Date; categoria?: { Tipo: string } | null };
type PlanMensual = { Ingreso: number | null; Gasto: number | null };
type Tarjeta = { Id: number; Banco: string; Alias: string; Tipo: string; Ultimos4: string; DiaPago: number | null };
type MetaAhorro = { Id: number; Nombre: string; MontoObjetivo: number; MontoActual: number; Progreso: number; FechaLimite: string | null };

/** Proxima vez que cae ese dia del mes (o el ultimo dia, en meses cortos). */
export function proximoDia(dia: number, hoy = new Date()): Date {
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const enMes = (m: number) => {
    const ultimo = new Date(hoy.getFullYear(), m + 1, 0).getDate();
    return new Date(hoy.getFullYear(), m, Math.min(dia, ultimo));
  };
  return enMes(hoy.getMonth()) >= inicio ? enMes(hoy.getMonth()) : enMes(hoy.getMonth() + 1);
}

export function resumenMes(transacciones: Transaccion[], hoy: Date) {
  let ingresos = 0;
  let gastos = 0;
  for (const t of transacciones) {
    const f = parseDate(t.Fecha);
    if (f.getMonth() !== hoy.getMonth() || f.getFullYear() !== hoy.getFullYear()) continue;
    if (t.categoria?.Tipo === "I") ingresos += t.Monto;
    else gastos += t.Monto;
  }
  const diasRestantes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate() - hoy.getDate() + 1;
  return { ingresos, gastos, diasRestantes };
}

/** Lo maximo a gastar; si no lo fijo, su ingreso. */
export const limiteGasto = (plan?: PlanMensual | null) => plan?.Gasto ?? plan?.Ingreso ?? null;

export type Aviso = {
  /** Estable mientras dure el motivo: permite recordar cuales ya se leyeron. */
  id: string;
  tipo: "gasto" | "pago" | "ingreso" | "plan" | "meta" | "logro" | "acceso";
  tono: "mal" | "alerta" | "bien" | "neutro";
  titulo: string;
  detalle: string;
  a: string;
};

type Datos = { transacciones?: Transaccion[]; metas?: MetaAhorro[]; tarjetas?: Tarjeta[]; plan?: PlanMensual };
const DIA = 86_400_000;

/** Avisos vigentes, primero los urgentes. Lo que aun no cargo o fallo se omite. */
export function calcularAvisos({ transacciones, metas = [], tarjetas = [], plan }: Datos, ahora: Date): Aviso[] {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const mes = `${hoy.getFullYear()}-${hoy.getMonth() + 1}`;
  const dias = (f: Date) => Math.round((f.getTime() - hoy.getTime()) / DIA);
  const avisos: Aviso[] = [];

  if (plan && !plan.Ingreso)
    avisos.push({ id: `plan-${mes}`, tipo: "plan", tono: "neutro", titulo: "Fije su plan del mes", detalle: "Indique cuánto recibe y cuánto quiere gastar.", a: "/perfil" });

  const limite = limiteGasto(plan);
  if (transacciones && limite) {
    const { ingresos, gastos } = resumenMes(transacciones, hoy);
    const pct = Math.floor((gastos / limite) * 100);
    if (gastos > limite)
      avisos.push({ id: `gasto-pasado-${mes}`, tipo: "gasto", tono: "mal", titulo: "Superó su límite del mes", detalle: `Gastó ${formatMoney(gastos)} de ${formatMoney(limite)}: ${formatMoney(gastos - limite)} de más.`, a: "/transacciones" });
    else if (pct >= 80)
      avisos.push({ id: `gasto-80-${mes}`, tipo: "gasto", tono: "alerta", titulo: `Ya usó el ${pct} % de su límite`, detalle: `Le quedan ${formatMoney(limite - gastos)} para este mes.`, a: "/transacciones" });
    if (ingresos === 0 && hoy.getDate() >= 5)
      avisos.push({ id: `sin-ingreso-${mes}`, tipo: "ingreso", tono: "neutro", titulo: "Aún no registra ingresos este mes", detalle: "Si ya recibió su sueldo, agréguelo en Transacciones.", a: "/transacciones" });
  }

  for (const t of tarjetas) {
    if (t.Tipo !== "C" || !t.DiaPago) continue;
    const fecha = proximoDia(t.DiaPago, hoy);
    const faltan = dias(fecha);
    if (faltan > 5) continue;
    const cuando = faltan === 0 ? "hoy" : faltan === 1 ? "mañana" : `en ${faltan} días`;
    avisos.push({ id: `pago-${t.Id}-${fecha.getFullYear()}-${fecha.getMonth() + 1}`, tipo: "pago", tono: faltan <= 1 ? "mal" : "alerta", titulo: `Su tarjeta vence ${cuando}`, detalle: `${t.Banco} · ${t.Alias} (•••• ${t.Ultimos4}). Pago: ${formatDate(fecha)}.`, a: "/tarjetas" });
  }

  for (const m of metas) {
    if (m.Progreso >= 100) {
      avisos.push({ id: `meta-cumplida-${m.Id}`, tipo: "logro", tono: "bien", titulo: "¡Meta cumplida!", detalle: `${m.Nombre}: ahorró ${formatMoney(m.MontoActual)}.`, a: "/ahorros" });
    } else if (m.FechaLimite) {
      const faltan = dias(parseDate(m.FechaLimite));
      if (faltan > 15) continue;
      const resta = `Faltan ${formatMoney(m.MontoObjetivo - m.MontoActual)} para "${m.Nombre}".`;
      avisos.push(faltan < 0
        ? { id: `meta-vencida-${m.Id}-${m.FechaLimite}`, tipo: "meta", tono: "mal", titulo: "Pasó la fecha de una meta", detalle: `${resta} Era el ${formatDate(m.FechaLimite)}.`, a: "/ahorros" }
        : { id: `meta-cerca-${m.Id}-${m.FechaLimite}`, tipo: "meta", tono: "alerta", titulo: "Una meta está por vencer", detalle: `${resta} Fecha límite: ${formatDate(m.FechaLimite)}.`, a: "/ahorros" });
    }
  }

  const orden = { mal: 0, alerta: 1, neutro: 2, bien: 3 };
  return avisos.sort((a, b) => orden[a.tono] - orden[b.tono]);
}
