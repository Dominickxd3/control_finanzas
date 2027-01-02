/* Calculos del mes en curso y avisos. Los usan la web (Notificaciones) y la API (correos): un solo criterio. */
import { formatDate, formatMoney, parseDate } from "./formato.js";
import { clavePago, conBilleteras, porPagar, type CierreLeido } from "./pagos.js";

type Transaccion = { Monto: number; Fecha: string | Date; Descripcion?: string | null; TarjetaId?: number | null; categoria?: { Tipo: string } | null };
type PlanMensual = { Ingreso: number | null; Gasto: number | null };
type Tarjeta = { Id: number; Banco: string; Alias: string; Tipo: string; Ultimos4: string | null; DiaCorte?: number | null; DiaPago: number | null; VinculadaId?: number | null };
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
  tipo: "gasto" | "pago" | "ingreso" | "plan" | "meta" | "logro" | "acceso" | "video";
  tono: "mal" | "alerta" | "bien" | "neutro";
  titulo: string;
  detalle: string;
  a: string;
};

type Datos = { transacciones?: Transaccion[]; metas?: MetaAhorro[]; tarjetas?: Tarjeta[]; plan?: PlanMensual;
  /** Lo que la persona indico que ya pago, por clavePago */
  pagos?: Record<string, number>;
  /** Lo leido de los estados de cuenta, por tarjeta */
  estados?: Record<number, { cierres: CierreLeido[] }>;
};
const DIA = 86_400_000;

/** Avisos vigentes, primero los urgentes. Lo que aun no cargo o fallo se omite. */
export function calcularAvisos({ transacciones, metas = [], tarjetas = [], plan, pagos = {}, estados = {} }: Datos, ahora: Date): Aviso[] {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const mes = `${hoy.getFullYear()}-${hoy.getMonth() + 1}`;
  const dias = (f: Date) => Math.round((f.getTime() - hoy.getTime()) / DIA);
  const avisos: Aviso[] = [];

  if (plan && !plan.Ingreso)
    avisos.push({ id: `plan-${mes}`, tipo: "plan", tono: "neutro", titulo: "Fije su plan del mes", detalle: "Cuánto recibe y cuánto quiere gastar.", a: "/perfil" });

  const limite = limiteGasto(plan);
  if (transacciones && limite) {
    const { ingresos, gastos } = resumenMes(transacciones, hoy);
    const pct = Math.floor((gastos / limite) * 100);
    if (gastos > limite)
      avisos.push({ id: `gasto-pasado-${mes}`, tipo: "gasto", tono: "mal", titulo: "Superó su límite del mes", detalle: `${formatMoney(gastos - limite)} de más.`, a: "/transacciones" });
    else if (pct >= 80)
      avisos.push({ id: `gasto-80-${mes}`, tipo: "gasto", tono: "alerta", titulo: `Ya usó el ${pct} % de su límite`, detalle: `Le quedan ${formatMoney(limite - gastos)}.`, a: "/transacciones" });
    if (ingresos === 0 && hoy.getDate() >= 5)
      avisos.push({ id: `sin-ingreso-${mes}`, tipo: "ingreso", tono: "neutro", titulo: "Aún no registra ingresos este mes", detalle: "Agréguelos en Transacciones.", a: "/transacciones" });
  }

  // Cuatro avisos por pago, para no insistir: resumen 7 dias antes, 3 dias antes, 1 dia antes y el mismo dia. Lo ya pagado no avisa.
  const vencen = tarjetas.flatMap((t) => {
    if (t.Tipo !== "C" || !t.DiaPago) return [];
    const p = transacciones && porPagar({ ...t, DiaCorte: t.DiaCorte ?? null }, conBilleteras(t.Id, tarjetas, transacciones), hoy, estados[t.Id]?.cierres, (v) => pagos[clavePago(t.Id, v)])?.proximo;
    const fecha = p ? p.vence : proximoDia(t.DiaPago, hoy);
    const indicado = pagos[clavePago(t.Id, fecha)];
    const falta = p ? Math.max(0, Math.round((p.total - (indicado ?? p.pagado)) * 100) / 100) : 0;
    if (!falta && (indicado != null || (p && (p.total > 0 || p.delBanco)))) return [];
    return [{ t, fecha, faltan: dias(fecha), falta, nombre: `${t.Banco} •• ${t.Ultimos4}` }];
  }).sort((a, b) => a.faltan - b.faltan);
  for (const { t, fecha, faltan, falta, nombre } of vencen) {
    if (faltan > 3) continue;
    const cuando = faltan === 0 ? "hoy" : faltan === 1 ? "mañana" : `en ${faltan} días`;
    avisos.push({
      id: `pago-${t.Id}-${fecha.getFullYear()}-${fecha.getMonth() + 1}-${faltan > 1 ? 3 : faltan}`, tipo: "pago", tono: faltan <= 1 ? "mal" : "alerta", titulo: `Su tarjeta vence ${cuando}`,
      detalle: [nombre, falta && formatMoney(falta), formatDate(fecha)].filter(Boolean).join(" · "), a: `/tarjetas?tarjeta=${t.Id}`,
    });
  }
  const primero = vencen.find((v) => v.faltan > 3 && v.faltan <= 7);
  if (primero) {
    const lista = vencen.filter((v) => v.faltan > 3 && v.faltan <= 31);
    const total = lista.reduce((s, v) => s + v.falta, 0);
    avisos.push({
      id: `pagos-proximos-${clavePago(0, primero.fecha).slice(2)}`, tipo: "pago", tono: "neutro", titulo: total ? `Próximos pagos: ${formatMoney(total)}` : "Próximos pagos de sus tarjetas",
      detalle: lista.map((v) => [v.nombre, v.falta && formatMoney(v.falta), formatDate(v.fecha)].filter(Boolean).join(" · ")).join("\n"), a: `/tarjetas?tarjeta=${primero.t.Id}`,
    });
  }

  for (const m of metas) {
    if (m.Progreso >= 100) {
      avisos.push({ id: `meta-cumplida-${m.Id}`, tipo: "logro", tono: "bien", titulo: "¡Meta cumplida!", detalle: `${m.Nombre} · ${formatMoney(m.MontoActual)}`, a: "/ahorros" });
    } else if (m.FechaLimite) {
      const faltan = dias(parseDate(m.FechaLimite));
      if (faltan > 15) continue;
      const resta = `${m.Nombre} · faltan ${formatMoney(m.MontoObjetivo - m.MontoActual)} · ${formatDate(m.FechaLimite)}`;
      avisos.push(faltan < 0
        ? { id: `meta-vencida-${m.Id}-${m.FechaLimite}`, tipo: "meta", tono: "mal", titulo: "Pasó la fecha de una meta", detalle: resta, a: "/ahorros" }
        : { id: `meta-cerca-${m.Id}-${m.FechaLimite}`, tipo: "meta", tono: "alerta", titulo: "Una meta está por vencer", detalle: resta, a: "/ahorros" });
    }
  }

  const orden = { mal: 0, alerta: 1, neutro: 2, bien: 3 };
  return avisos.sort((a, b) => orden[a.tono] - orden[b.tono]);
}
