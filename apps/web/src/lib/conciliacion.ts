/* Pagos de tarjeta y Wardadito, leidos de los estados de cuenta (en este navegador) y de los avisos del banco por correo (en la base). */
import { useMemo } from "react";
import { cierresConLinea, clavePago, conBilleteras, esPagoTarjeta, pagosDeCuentas, pagosDeTarjeta, parseDate, porPagar, unirAnotados, unirCorreos, type MovimientoInterno, type PeriodoPago, type PagoHecho } from "@cf/shared";
import { nombreTarjeta } from "@/lib/bancos";
import { useBuzon, useTarjetas, useTransacciones } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import type { Categoria } from "@/lib/types";
import { useUI } from "@/lib/ui-store";

const TIPOS = { S: "saca", G: "guarda", T: "tarjeta" } as const;

/** Por tarjeta de debito. Los primeros de cada lista son los guardados en el navegador, en el mismo orden. */
export function useInternos(): Record<number, MovimientoInterno[]> {
  const guardados = useUI((s) => s.internos);
  const { Movimientos: correos, Pagos: anotados } = useBuzon().data ?? {};
  const { data: tarjetas } = useTarjetas();
  return useMemo(() => {
    const conCorreos = correos?.length && tarjetas ? unirCorreos(guardados, correos.flatMap(({ Tipo, Cuenta, ...c }) => (Tipo !== "C" && Cuenta ? [{ ...c, Cuenta, tipo: TIPOS[Tipo] }] : [])), tarjetas) : guardados;
    return unirAnotados(conCorreos, anotados ?? []);
  }, [guardados, correos, anotados, tarjetas]);
}

/** Los pagos que salieron de las cuentas, con la tarjeta que recibio cada uno (null si no se pudo reconocer). */
export function usePagosDeCuentas() {
  const internos = useInternos();
  const estados = useUI((s) => s.estadosTarjeta);
  return useMemo(() => pagosDeCuentas(internos, estados), [internos, estados]);
}

export function usePagosDeTarjeta(id: number): PagoHecho[] {
  const deCuentas = usePagosDeCuentas();
  const estados = useUI((s) => s.estadosTarjeta);
  return useMemo(() => pagosDeTarjeta(id, deCuentas, estados), [id, deCuentas, estados]);
}

/** Primer dia en que un pago cuenta para ese vencimiento: el siguiente al anterior. El total del banco ya descuenta lo pagado antes de su cierre. */
export const inicioPagos = ({ delBanco, cierre, vence }: PeriodoPago) => (delBanco ? new Date(cierre.getFullYear(), cierre.getMonth(), cierre.getDate() + 1) : new Date(vence.getFullYear(), vence.getMonth() - 1, vence.getDate() + 1));

/** Los cierres de cada tarjeta con su linea, como los necesita porPagar. */
export function useCierres() {
  const estados = useUI((s) => s.estadosTarjeta);
  const lineas = useUI((s) => s.lineaEstado);
  return useMemo(() => Object.fromEntries([...new Set([...Object.keys(estados), ...Object.keys(lineas)])].map(Number)
    .map((id) => [id, { cierres: cierresConLinea(estados[id], lineas[id]) }])), [estados, lineas]);
}

/** Lo pagado por vencimiento ("3:2027-01-12"): lo anotado, los avisos del banco y los estados de cuenta. */
export function usePagosHechos(): Record<string, number> {
  const anotados = useUI((s) => s.pagosTarjeta);
  const estados = useUI((s) => s.estadosTarjeta);
  const cierres = useCierres();
  const deCuentas = usePagosDeCuentas();
  const { data: tarjetas } = useTarjetas();
  const { data: movimientos } = useTransacciones();
  return useMemo(() => {
    const leidos: Record<string, number> = {};
    for (const t of tarjetas ?? []) {
      const p = porPagar({ ...t, DiaCorte: t.DiaCorte ?? null, DiaPago: t.DiaPago ?? null }, conBilleteras(t.Id, tarjetas ?? [], movimientos ?? []), new Date(), cierres[t.Id]?.cierres)?.proximo;
      if (!p) continue;
      const desde = inicioPagos(p);
      const suma = pagosDeTarjeta(t.Id, deCuentas, estados).reduce((s, x) => { const f = parseDate(x.Fecha); return s + (f >= desde && f <= p.vence ? x.Monto : 0); }, 0);
      if (suma) leidos[clavePago(t.Id, p.vence)] = Math.round(Math.max(suma, p.pagado) * 100) / 100;
    }
    // Antes lo anotado se guardaba solo en este navegador: vale mientras no haya mas que eso
    for (const [clave, monto] of Object.entries(anotados)) leidos[clave] = Math.max(leidos[clave] ?? 0, monto);
    return leidos;
  }, [anotados, estados, cierres, deCuentas, tarjetas, movimientos]);
}

/** Lo que mueve la cuenta sin ser un gasto, con el mismo aspecto que una categoria */
export const INTERNOS = {
  tarjeta: { titulo: "Pago de tarjeta", categoria: { Id: 0, Nombre: "Tarjeta de crédito", Tipo: "G", Icono: null, Color: "#64748B" } },
  saca: { titulo: "Sacó del Wardadito", categoria: { Id: 0, Nombre: "Ahorro", Tipo: "G", Icono: null, Color: "#0EA5E9" } },
  guarda: { titulo: "Guardó en el Wardadito", categoria: { Id: 0, Nombre: "Ahorro", Tipo: "G", Icono: null, Color: "#0EA5E9" } },
  propio: { titulo: "Envío a su cuenta", categoria: { Id: 0, Nombre: "A su nombre", Tipo: "G", Icono: null, Color: "#64748B" } },
} satisfies Record<string, { titulo: string; categoria: Categoria }>;

/** Pagos de tarjeta y Wardadito de todas las cuentas, listos para mostrar. `cuentaId` es 0 si no se sabe de cual son. */
export function useMovimientosInternos() {
  const internos = useInternos();
  const pagos = usePagosDeCuentas();
  const estados = useUI((s) => s.estadosTarjeta);
  const { data: tarjetas } = useTarjetas();
  const { data: movimientos } = useTransacciones();
  return useMemo(() => [...Object.entries(internos).flatMap(([cuenta, lista]) => lista.map((m, indice) => {
    const cuentaId = Number(cuenta);
    const pago = m.tipo === "tarjeta" ? pagos.find((p) => p.cuentaId === cuentaId && p.indice === indice) : undefined;
    const destino = tarjetas?.find((c) => c.Tipo === "C" && c.Id === pago?.destino);
    const { titulo, categoria } = INTERNOS[m.tipo];
    return {
      clave: `interno-${cuentaId}-${indice}`, cuentaId, indice, tipo: m.tipo, fecha: m.Fecha, hora: m.Hora, monto: m.Monto, categoria, tarjetaId: m.tarjetaId,
      titulo: destino ? `Pagó ${nombreTarjeta(destino)}` : titulo,
      detalle: pago && pago.wardadito > 0 ? `${formatMoney(pago.wardadito)} de su Wardadito` : categoria.Nombre,
      /** No se sabe a que tarjeta fue: la persona la elige */
      porElegir: !!pago && !m.porCorreo && (!destino || !!m.tarjetaId),
    };
  })),
  // Los que solo dice el estado de la tarjeta: aun no se sabe de que cuenta salieron. Uno anotado a mano ya esta en la lista
  ...(tarjetas ?? []).filter((t) => t.Tipo === "C").flatMap((t) => pagosDeTarjeta(t.Id, pagos, estados)
    .filter((p) => p.cuentaId === undefined && !movimientos?.some((m) => esPagoTarjeta(m.Descripcion) && Math.abs(m.Monto - p.Monto) < 0.005 && Math.abs(Date.parse(m.Fecha.slice(0, 10)) - Date.parse(p.Fecha)) <= 3 * 86_400_000))
    .map((p, indice) => ({
      clave: `pago-${t.Id}-${indice}`, cuentaId: 0, indice, tipo: "tarjeta" as const, fecha: p.Fecha, hora: undefined, monto: p.Monto, categoria: INTERNOS.tarjeta.categoria, tarjetaId: t.Id,
      titulo: `Pagó ${nombreTarjeta(t)}`, detalle: INTERNOS.tarjeta.categoria.Nombre, porElegir: false,
    }))),
  ], [internos, pagos, estados, tarjetas, movimientos]);
}
