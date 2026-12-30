import { describe, expect, it } from "vitest";
import { formatHora, leerHora, billeteraDelConsumo, calcularAvisos, coincidencias, conBilleteras, importadosDe, importarSchema, recibidosRegistrados, transaccionSchema, leerEstado, lineasDeTabla, saldoBilletera, tarjetaSchema, type Linea } from "./index.js";

const mov = (Monto: number, TarjetaId: number | null, Tipo = "G", Fecha = "2026-12-10") => ({ Monto, TarjetaId, Fecha, Descripcion: "x", categoria: { Tipo } });

describe("billeteras", () => {
  it("el saldo es lo puesto menos lo gastado con ella", () => {
    const movimientos = [mov(10.1, 2), mov(20.2, 2), mov(99, 1), mov(500, 2, "I")];
    expect(saldoBilletera({ Id: 2, Fondos: 100 }, movimientos)).toEqual({ gastado: 30.3, saldo: 69.7 });
    expect(saldoBilletera({ Id: 2, Fondos: null }, movimientos).saldo).toBeNull();
    expect(saldoBilletera({ Id: 2, Fondos: 10 }, movimientos).saldo).toBe(-20.3);
  });

  it("lo pagado con una billetera vinculada cuenta para su tarjeta, una sola vez", () => {
    const tarjetas = [{ Id: 1 }, { Id: 2, VinculadaId: 1 }, { Id: 3, VinculadaId: null }];
    const vistos = conBilleteras(1, tarjetas, [mov(10, 1), mov(20, 2), mov(30, 3), mov(40, null)]);
    expect(vistos.map((m) => m.TarjetaId)).toEqual([1, 1, 3, null]);
  });

  it("el aviso de pago incluye lo pagado con la billetera vinculada", () => {
    const base = { Alias: "A", DiaCorte: null, DiaPago: null, Ultimos4: null };
    const tarjetas = [{ ...base, Id: 1, Banco: "Interbank", Tipo: "C", Ultimos4: "0937", DiaCorte: 15, DiaPago: 30 }, { ...base, Id: 2, Banco: "Plin", Tipo: "B", VinculadaId: 1 }];
    const avisos = calcularAvisos({ tarjetas, transacciones: [mov(10, 1), mov(20, 2)] }, new Date(2026, 11, 29));
    expect(avisos.find((a) => a.tipo === "pago")?.detalle).toContain("30.00");
  });

  it("no pide digitos, y no admite dos origenes del dinero", () => {
    const yape = { Banco: "Yape", Alias: "YAPE", Tipo: "B", Moneda: "PEN" };
    expect(tarjetaSchema.safeParse(yape).success).toBe(true);
    expect(tarjetaSchema.safeParse({ ...yape, Fondos: 0 }).success).toBe(true);
    expect(tarjetaSchema.safeParse({ ...yape, Fondos: 5, VinculadaId: 1 }).success).toBe(false);
    expect(tarjetaSchema.safeParse({ ...yape, Tipo: "D" }).success).toBe(false);
  });
});

describe("estado de cuenta de una cuenta o billetera", () => {
  const hoy = new Date(2026, 11, 29);
  const l = (texto: string): Linea => ({ texto, trozos: [{ texto, x: 0, fin: 0 }] });
  const leer = (lineas: Linea[]) => leerEstado(lineas, hoy, true).consumos.map((c) => [c.Fecha, c.Descripcion, c.Monto, c.tipo]);

  it("el menos es dinero que sale; sin signos decide el texto", () => {
    expect(leer(["10/12/2026 YAPE JUAN PEREZ -25.00", "11/12/2026 SUELDO 1,500.00", "12/12/2026 PAGO TARJETA VISA -80.00", "13/12/2026 COMISION MANTENIMIENTO -5.00"].map(l))).toEqual([
      ["2026-12-10", "YAPE JUAN PEREZ", 25, "compra"], ["2026-12-11", "SUELDO", 1500, "abono"], ["2026-12-12", "PAGO TARJETA VISA", 80, "abono"], ["2026-12-13", "COMISION MANTENIMIENTO", 5, "cargo"],
    ]);
    expect(leer(["10/12/2026 PAGO CON YAPE BODEGA 25.00", "11/12/2026 Te pagó Ana 10.00", "12/12/2026 Yapeo recibido de Luis 7.00"].map(l)).map((c) => c[3])).toEqual(["compra", "abono", "abono"]);
  });

  it("lee un Excel por sus titulos: con quien, monto y fecha, sin confundir lo recibido", () => {
    const filas = [
      ["Reporte de movimientos", null], [],
      ["Tipo de Transacción", "Origen", "Destino", "Monto", "Mensaje", "Fecha de operación"],
      ["PAGASTE", "Usuario Demo", "Bodega Rosa", 25.5, "pan", "10/12/2026 14:30:00"],
      ["TE PAGÓ", "Ana Ruiz", "Usuario Demo", 10, null, new Date(Date.UTC(2026, 11, 11, 20))],
      ["PAGASTE", "Usuario Demo", "Taxi Luis", "S/ 1,008.00", "987654321", 46368],
    ];
    expect(leer(lineasDeTabla(filas))).toEqual([
      ["2026-12-10", "BODEGA ROSA PAN", 25.5, "compra"], ["2026-12-11", "TE PAGO ANA RUIZ", 10, "abono"], ["2026-12-12", "TAXI LUIS", 1008, "compra"],
    ]);
  });

  it("en Yape manda el tipo, no el mensaje; y un 1/2 escrito ahi no es una cuota", () => {
    const filas = [
      ["Tipo de Transacción", "Origen", "Destino", "Monto", "Mensaje", "Fecha de operación"],
      ["PAGASTE", "Usuario Demo", "Ana Rui*", 5, "te pago el resto luego", "10/12/2026 14:30:00"],
      ["PAGASTE", "Usuario Demo", "Luis Paz*", 8, "torta 1/2", "09/12/2026 10:00:00"],
      ["TE PAGÓ", "Ana Rui*", "Usuario Demo", 9, "Recibiste un PLIN", "08/12/2026 10:00:00"],
    ];
    expect(leer(lineasDeTabla(filas))).toEqual([
      ["2026-12-10", "ANA RUI TE PAGO EL RESTO LUEGO", 5, "compra"], ["2026-12-09", "LUIS PAZ TORTA 1/2", 8, "compra"], ["2026-12-08", "TE PAGO ANA RUI RECIBISTE UN PLIN", 9, "abono"],
    ]);
  });

  it("lo recibido: reconoce lo ya guardado como ingreso o devolucion, y la devolucion baja lo gastado", () => {
    const { consumos } = leerEstado(["10/12/2026 TE PAGO ANA 10.00", "10/12/2026 TE PAGO LUIS 10.00", "11/12/2026 TE PAGO EVA 7.00", "12/12/2026 PAGASTE SOL 7.00", "20/12/2026 SUELDO 1,500.00"].map(l), hoy, true);
    const m = (Id: number, Descripcion: string, Monto: number, Tipo: string, dia = "10") => ({ Id, Descripcion, Monto, Fecha: `2026-12-${dia}T00:00:00.000Z`, TarjetaId: 2, categoria: { Tipo } });
    const guardados = [m(1, "TE PAGO LUIS", 10, "I"), m(2, "TE PAGO EVA", -7, "G", "11"), m(3, "Boleta diciembre", 1500, "I", "18")];
    expect([...recibidosRegistrados(consumos, guardados)].map(([i, x]) => [i, x.Id]).sort()).toEqual([[1, 1], [2, 2], [4, 3]]);
    expect(importadosDe(consumos, guardados).map((x) => x.Id)).toEqual([1, 2]);
    // El pago de S/ 7.00 no se confunde con la devolucion del mismo monto
    expect(coincidencias(consumos, guardados).size).toBe(0);
    expect(saldoBilletera({ Id: 2, Fondos: 100 }, [m(4, "Pan", 30, "G"), ...guardados])).toEqual({ gastado: 23, saldo: 77 });
    const mov = { CategoriaId: 1, Fecha: "2026-12-10" };
    const acepta = (Monto: number) => importarSchema.safeParse({ TarjetaId: 1, Movimientos: [{ ...mov, Monto }] }).success;
    expect([-7, 7, 0, -0.001].map(acepta)).toEqual([true, true, false, false]);
    expect(transaccionSchema.safeParse({ ...mov, Monto: -7 }).success).toBe(false);
  });

  it("al volver a subirlo, el Yape nuevo es el que no estaba, aunque haya otro igual ese dia", () => {
    const { consumos } = leerEstado(["10/12/2026 PAGASTE NUEVA 1.00", "10/12/2026 PAGASTE ANA 1.00", "10/12/2026 PAGASTE LUIS 1.00"].map(l), hoy, true);
    const ya = (Id: number, Descripcion: string) => ({ Id, Descripcion, Monto: 1, Fecha: "2026-12-10T00:00:00.000Z", categoria: { Tipo: "G" } });
    expect([...coincidencias(consumos, [ya(1, "LUIS"), ya(2, "ANA")])].map(([i, m]) => [i, m.Id])).toEqual([[1, 2], [2, 1]]);
  });

  it("lee un Excel con cargos, abonos y saldo, o sin titulos", () => {
    expect(leer(lineasDeTabla([["Fecha", "Descripción", "Cargo", "Abono", "Saldo"], ["10/12/2026", "WONG", 30, null, 970], ["11/12/2026", "ANA", null, 50, 1020]]))).toEqual([
      ["2026-12-10", "WONG", 30, "compra"], ["2026-12-11", "ANA", 50, "abono"],
    ]);
    expect(leer(lineasDeTabla([["WONG", "10/12/2026", 30]]))).toEqual([["2026-12-10", "WONG", 30, "compra"]]);
    // La hora, como texto, como fecha o como numero de Excel; a las 0:00 solo se puso el dia
    const horas = ["10/12/2026 13:05:09", "10/12/2026 9:07 p. m.", new Date(Date.UTC(2026, 11, 10, 8, 30)), 46366 + 13 / 24, "10/12/2026 00:00:00", "10/12/2026"];
    const conHora = leerEstado(lineasDeTabla([["Fecha", "Descripción", "Monto"], ...horas.map((f) => [f, "WONG", 30])]), new Date(2026, 11, 20), true).consumos;
    expect(conHora.map((c) => [c.Fecha, c.Hora, c.Descripcion])).toEqual(["13:05", "21:07", "08:30", "13:00", undefined, undefined].map((h) => ["2026-12-10", h, "WONG"]));
    expect(["12:05 AM", "12:05 PM", "25:10", "1:20 p. m."].map(leerHora)).toEqual(["00:05", "12:05", undefined, "13:20"]);
    expect(["00:05", "12:05", "13:20"].map(formatHora)).toEqual(["12:05 a. m.", "12:05 p. m.", "1:20 p. m."]);
  });

  it("reconoce la billetera que nombra el banco: gasto o recarga", () => {
    const b = (Id: number, Banco: string, extra = {}) => ({ Id, Banco, Tipo: "B", ...extra });
    const tarjetas = [b(2, "Yape", { VinculadaId: 1 }), b(3, "Bim", { Fondos: 50 }), b(4, "Plin", { VinculadaId: 9 }), { Id: 1, Banco: "BCP", Tipo: "D" }];
    const de = (s: string) => { const r = billeteraDelConsumo(s, tarjetas, 1); return r && [r.billetera.Id, r.uso]; };
    expect(["YAPE JUAN PEREZ", "Yapeo a Ana", "RECARGA BIM", "BIMBO PANADERIA", "PLIN ANA", "BCP CAJERO"].map(de)).toEqual([[2, "gasto"], [2, "gasto"], [3, "recarga"], null, null, null]);
  });
});
