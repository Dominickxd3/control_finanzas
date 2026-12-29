import { describe, expect, it } from "vitest";
import { billeteraDelConsumo, calcularAvisos, conBilleteras, leerEstado, lineasDeTabla, saldoBilletera, tarjetaSchema, type Linea } from "./index.js";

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
      ["2026-12-10", "PAGASTE BODEGA ROSA PAN", 25.5, "compra"], ["2026-12-11", "TE PAGO ANA RUIZ", 10, "abono"], ["2026-12-12", "PAGASTE TAXI LUIS", 1008, "compra"],
    ]);
  });

  it("lee un Excel con cargos, abonos y saldo, o sin titulos", () => {
    expect(leer(lineasDeTabla([["Fecha", "Descripción", "Cargo", "Abono", "Saldo"], ["10/12/2026", "WONG", 30, null, 970], ["11/12/2026", "ANA", null, 50, 1020]]))).toEqual([
      ["2026-12-10", "WONG", 30, "compra"], ["2026-12-11", "ANA", 50, "abono"],
    ]);
    expect(leer(lineasDeTabla([["WONG", "10/12/2026", 30]]))).toEqual([["2026-12-10", "WONG", 30, "compra"]]);
  });

  it("reconoce la billetera que nombra el banco: gasto o recarga", () => {
    const b = (Id: number, Banco: string, extra = {}) => ({ Id, Banco, Tipo: "B", ...extra });
    const tarjetas = [b(2, "Yape", { VinculadaId: 1 }), b(3, "Bim", { Fondos: 50 }), b(4, "Plin", { VinculadaId: 9 }), { Id: 1, Banco: "BCP", Tipo: "D" }];
    const de = (s: string) => { const r = billeteraDelConsumo(s, tarjetas, 1); return r && [r.billetera.Id, r.uso]; };
    expect(["YAPE JUAN PEREZ", "Yapeo a Ana", "RECARGA BIM", "BIMBO PANADERIA", "PLIN ANA", "BCP CAJERO"].map(de)).toEqual([[2, "gasto"], [2, "gasto"], [3, "recarga"], null, null, null]);
  });
});
