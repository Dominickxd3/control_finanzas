import { describe, expect, it } from "vitest";
import { porPagar } from "./pagos.js";

const g = (Fecha: string, Monto: number, Descripcion = "WONG", TarjetaId = 1) => ({ Fecha: `${Fecha}T00:00:00.000Z`, Monto, Descripcion, TarjetaId, categoria: { Tipo: "G" } });
const tarjeta = { Id: 1, Tipo: "C", DiaCorte: 25, DiaPago: 12 };
const hoy = new Date(2026, 11, 29);

describe("por pagar", () => {
  it("cobra el periodo cerrado en su fecha y junta lo nuevo para el siguiente", () => {
    const r = porPagar(tarjeta, [g("2026-11-25", 1), g("2026-11-26", 20), g("2026-12-25", 300), g("2026-12-26", 4000), g("2026-12-10", 7, "WONG", 2)], hoy)!;
    expect(r.proximo).toMatchObject({ total: 320, abierto: false, desde: new Date(2026, 10, 26), cierre: new Date(2026, 11, 25), vence: new Date(2027, 0, 12) });
    expect(r.siguiente).toMatchObject({ total: 4000, abierto: true, vence: new Date(2027, 1, 12) });
  });
  it("pasado el vencimiento, el proximo es el periodo abierto", () => {
    expect(porPagar(tarjeta, [], new Date(2027, 0, 12))!.proximo.vence).toEqual(new Date(2027, 0, 12)); // el mismo dia aun se paga
    const r = porPagar(tarjeta, [g("2026-12-28", 50)], new Date(2027, 0, 13))!;
    expect(r).toMatchObject({ proximo: { total: 50, abierto: true, vence: new Date(2027, 1, 12) }, siguiente: null });
  });
  it("descuenta solo los pagos hechos despues del vencimiento anterior", () => {
    const lista = [g("2026-12-10", 191), g("2026-12-12", 150.40, "PAGO DE TARJETA"), g("2026-12-22", 90.8, "PAGO DE TARJETA")];
    const r = porPagar(tarjeta, lista, hoy)!;
    expect(r.proximo).toMatchObject({ total: 191, pagado: 90.8 });
    expect(r.siguiente!.pagado).toBe(0);
  });
  it("preve las cuotas que siguen y no las repite si ya se importaron", () => {
    const bcp = { ...tarjeta, DiaPago: 22 };
    const nov = [g("2026-11-13", 80.50, "MP*PRODUCTOS 05/12"), g("2026-11-20", 200.10, "MERCADO P 05/06"), g("2026-11-20", 9, "PARQUE 24/7")];
    const r = porPagar(bcp, nov, hoy)!;
    expect(r.proximo).toMatchObject({ consumos: 0, total: 280.60, vence: new Date(2027, 0, 22) });
    expect(r.proximo.cuotas.map((c) => c.cuota)).toEqual(["6/12", "6/6"]);
    expect(r.cuotas).toMatchObject([{ n: 6, de: 6, quedan: 0, resta: 0, termina: new Date(2027, 0, 22) }, { n: 6, de: 12, quedan: 6, resta: 483, termina: new Date(2027, 6, 22) }]);
    expect(porPagar(bcp, nov, new Date(2027, 1, 1))!.cuotas).toMatchObject([{ n: 7, de: 12 }]); // la terminada ya no sale
    expect(r.siguiente!.total).toBe(80.50); // la de 6 ya termino
    const dic = porPagar(bcp, [...nov, g("2026-12-13", 80.50, "MP*PRODUCTOS 06/12")], hoy)!;
    expect(dic.proximo).toMatchObject({ consumos: 80.50, total: 280.60 });
  });
  it("no calcula sin fechas ni en debito, y respeta los meses cortos", () => {
    expect(porPagar({ ...tarjeta, DiaPago: null }, [], hoy)).toBeNull();
    expect(porPagar({ ...tarjeta, Tipo: "D" }, [], hoy)).toBeNull();
    const r = porPagar({ ...tarjeta, DiaCorte: 31, DiaPago: 20 }, [g("2027-02-28", 5), g("2027-03-01", 60)], new Date(2027, 2, 5))!;
    expect(r).toMatchObject({ proximo: { total: 5, cierre: new Date(2027, 1, 28), vence: new Date(2027, 2, 20) }, siguiente: { total: 60 } });
  });
});
