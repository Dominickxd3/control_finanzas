import { describe, expect, it } from "vitest";
import { consumoTarjeta, metaParcialSchema, sueldoNeto, tarjetaSchema, transaccionSchema } from "./index.js";

const tarjeta = { Banco: "Banco", Alias: "Diaria", Tipo: "C", Ultimos4: "1234", Moneda: "PEN" };

describe("neto y tarjetas", () => {
  it("resta los descuentos sin errores de decimales", () => {
    expect(sueldoNeto(1700, [{ Nombre: "AFP", Monto: 221.1 }, { Nombre: "Prestamo", Monto: 0.2 }])).toBe(1478.7);
  });
  it("suma solo los gastos de esa tarjeta entre cortes", () => {
    const g = (Fecha: string, Monto: number, TarjetaId: number | null = 1, Tipo = "G") => ({ Fecha: `${Fecha}T00:00:00.000Z`, Monto, TarjetaId, categoria: { Tipo } });
    const lista = [g("2026-12-10", 1), g("2026-12-11", 20), g("2026-12-28", 300), g("2027-01-11", 4000), g("2026-12-20", 7, 2), g("2026-12-20", 9, null), g("2026-12-20", 5, 1, "I")];
    const el = (DiaCorte: number | null, hoy: Date) => consumoTarjeta({ Id: 1, DiaCorte }, lista, hoy).total;
    expect(el(10, new Date(2026, 11, 28))).toBe(320);
    expect(el(10, new Date(2026, 11, 10))).toBe(1); // el dia del corte aun es el periodo anterior
    expect(el(null, new Date(2026, 11, 28))).toBe(321);
    expect(consumoTarjeta({ Id: 1, DiaCorte: 31 }, [], new Date(2027, 2, 5)).desde).toEqual(new Date(2027, 2, 1)); // corte 28 feb
    expect(consumoTarjeta({ Id: 1, DiaCorte: 10 }, lista, new Date(2027, 0, 20)).anterior).toEqual({ total: 320, desde: new Date(2026, 11, 11), hasta: new Date(2027, 0, 10) });
    expect(consumoTarjeta({ Id: 1, DiaCorte: 31 }, [], new Date(2027, 2, 5)).anterior).toMatchObject({ desde: new Date(2027, 1, 1), hasta: new Date(2027, 1, 28) });
    expect(consumoTarjeta({ Id: 1, DiaCorte: null }, lista, new Date(2027, 0, 20)).anterior.total).toBe(321);
  });
});

describe("esquemas", () => {
  it("descarta campos no declarados, como un numero completo o UsuarioId", () => {
    const r = tarjetaSchema.parse({ ...tarjeta, Numero: "4111111111111111", CVV: "123", UsuarioId: 9 });
    expect(Object.keys(r).sort()).toEqual(["Alias", "Banco", "Moneda", "Tipo", "Ultimos4"]);
  });
  it("solo acepta 4 digitos", () => {
    expect(tarjetaSchema.safeParse({ ...tarjeta, Ultimos4: "12345" }).success).toBe(false);
  });
  it("la marca es opcional y solo admite las conocidas", () => {
    expect(tarjetaSchema.safeParse(tarjeta).success).toBe(true);
    expect(tarjetaSchema.parse({ ...tarjeta, Marca: "VISA" }).Marca).toBe("VISA");
    expect(tarjetaSchema.safeParse({ ...tarjeta, Marca: "OTRA" }).success).toBe(false);
  });
  it("rechaza montos no positivos o con 3 decimales", () => {
    const base = { CategoriaId: 1, Fecha: "2026-12-28" };
    for (const Monto of [0, -5, 1.234]) expect(transaccionSchema.safeParse({ ...base, Monto }).success).toBe(false);
    expect(transaccionSchema.safeParse({ ...base, Monto: 19.99 }).success).toBe(true);
  });
  it("permite limpiar la fecha limite", () => {
    expect(metaParcialSchema.parse({ FechaLimite: "" })).toEqual({ FechaLimite: "" });
  });
});
